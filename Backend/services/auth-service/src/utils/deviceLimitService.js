const mongoose = require("mongoose");
const RefreshToken = require("../../../../shared/models/RefreshToken");
const LoginLog = require("../models/loginLog");
const { publishSessionRevocation } = require("../services/sessionRotationService");
const { markSessionRevokedInRedis } = require("./redisAuthCache");
const { hashOtp } = require("./otpSecurityHelpers");

const resolveUserMaxDevices = async (user) => {
  try {
    const db = mongoose.connection?.db;
    if (!db || !user) return { maxDevices: 1, planName: "Bronze" };

    const subConds = [];
    if (user._id) subConds.push({ userObjectID: user._id });
    if (user.userID) subConds.push({ userID: user.userID });
    if (user.emailId) subConds.push({ emailId: user.emailId.toLowerCase() });

    const userSubFilter = subConds.length
      ? (subConds.length === 1 ? subConds[0] : { $or: subConds })
      : null;

    // Prefer active/trialing subscription first so cancelled/expired records don't shadow an active plan
    let sub = userSubFilter
      ? await db.collection("usersubscriptions").findOne(
          { $and: [userSubFilter, { status: { $in: ["active", "trialing"] } }] },
          { sort: { updatedAt: -1, createdAt: -1 } }
        )
      : null;

    if (!sub && userSubFilter) {
      sub = await db.collection("usersubscriptions").findOne(
        userSubFilter,
        { sort: { updatedAt: -1, createdAt: -1 } }
      );
    }

    let planDoc = null;
    const candidatePlanId = sub?.planId || user.planId;
    const candidatePlanName = sub?.planName || user.planName || user.plan || user.tier;

    if (candidatePlanId) {
      planDoc = await db.collection("plans").findOne({ planId: candidatePlanId });
    }
    if (!planDoc && candidatePlanName) {
      planDoc = await db.collection("plans").findOne({
        $or: [
          { name: new RegExp(`^${String(candidatePlanName).trim()}$`, "i") },
          { tierKey: new RegExp(`^${String(candidatePlanName).trim()}$`, "i") }
        ]
      });
    }
    if (!planDoc) {
      planDoc = await db.collection("plans").findOne(
        { $or: [{ tierKey: "free" }, { tier: 1 }] },
        { sort: { sortOrder: 1 } }
      );
    }

    const maxDevices = Math.max(1, Number(planDoc?.limits?.maxDevices ?? sub?.limitsSnapshot?.maxDevices ?? 1));
    const planName = planDoc?.name || candidatePlanName || "Bronze";
    return { maxDevices, planName };
  } catch (err) {
    console.warn("[Device Limit] Error resolving maxDevices:", err.message);
    return { maxDevices: 1, planName: "Bronze" };
  }
};

/**
 * Revoke a list of sessionIds across LoginLog, RefreshToken, and Redis
 */
const revokeSessionsEverywhere = async (sessionIds = []) => {
  const cleanIds = sessionIds.filter(Boolean).map(String);
  if (cleanIds.length === 0) return;

  await Promise.all([
    LoginLog.updateMany(
      { sessionId: { $in: cleanIds } },
      { $set: { status: "REVOKED", isRevoked: true, revokedAt: new Date() } }
    ).catch(() => {}),
    RefreshToken.updateMany(
      { sessionId: { $in: cleanIds } },
      { $set: { isRevoked: true, revokedAt: new Date() } }
    ).catch(() => {}),
    ...cleanIds.map((sid) => markSessionRevokedInRedis(sid))
  ]);
};

/**
 * Enforce plan maxDevices limit on login.
 * Returns { allowed: true } or sends HTTP 403/400 response and returns { allowed: false }.
 */
const enforceDeviceLimitForLogin = async ({ req, res, user, clientDeviceId }) => {
  const { maxDevices, planName } = await resolveUserMaxDevices(user);
  const { replaceSessionId, logoutAllOtp, deviceOtp } = req.body || {};

  const userMatchOr = [
    ...(user.userID ? [{ userId: user.userID }] : []),
    ...(user._id ? [{ userObjectId: user._id }] : []),
    ...(user.emailId ? [{ emailId: user.emailId.toLowerCase() }] : [])
  ];

  // Auto-expire stale ACTIVE sessions older than the 7-day refresh token window
  const staleCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  if (userMatchOr.length > 0) {
    await LoginLog.updateMany(
      {
        status: "ACTIVE",
        isRevoked: { $ne: true },
        $and: [
          { $or: userMatchOr },
          {
            $or: [
              { lastActiveAt: { $lt: staleCutoff } },
              { lastActiveAt: { $exists: false }, loginTime: { $lt: staleCutoff } }
            ]
          }
        ]
      },
      { $set: { status: "EXPIRED" } }
    ).catch(() => {});
  }

  const rawActiveLogs = await LoginLog.find({
    $or: userMatchOr,
    deviceId: { $ne: clientDeviceId },
    status: "ACTIVE",
    isRevoked: { $ne: true }
  })
    .sort({ lastActiveAt: -1, loginTime: -1 })
    .lean();

  // Filter out sessions whose RefreshToken is explicitly revoked or expired
  const now = new Date();
  const sessionIds = rawActiveLogs.map((l) => l.sessionId).filter(Boolean);
  const deadSessionSet = new Set();
  if (sessionIds.length > 0) {
    const tokenDocs = await RefreshToken.find(
      { sessionId: { $in: sessionIds } },
      "sessionId isRevoked expiresAt"
    ).lean();
    for (const t of tokenDocs) {
      if (t.isRevoked || (t.expiresAt && new Date(t.expiresAt) < now)) {
        deadSessionSet.add(String(t.sessionId));
      }
    }
    if (deadSessionSet.size > 0) {
      await LoginLog.updateMany(
        { sessionId: { $in: Array.from(deadSessionSet) }, status: "ACTIVE" },
        { $set: { status: "EXPIRED", isRevoked: true, revokedAt: now } }
      ).catch(() => {});
    }
  }

  const activeLogs = rawActiveLogs.filter((l) => !l.sessionId || !deadSessionSet.has(String(l.sessionId)));

  // Deduplicate by deviceId (keep most recent session per distinct device)
  const deviceMap = new Map();
  for (const log of activeLogs) {
    const key = log.deviceId || log.sessionId;
    if (!deviceMap.has(key)) {
      deviceMap.set(key, log);
    }
  }
  const otherDevices = Array.from(deviceMap.values());

  if (otherDevices.length < maxDevices) {
    return { allowed: true };
  }

  // Require & verify Email OTP for either signing out a single device or logging out all devices
  const submittedOtp = String(logoutAllOtp || deviceOtp || "").trim();
  if (submittedOtp !== "" || replaceSessionId) {
    if (!submittedOtp) {
      res.status(400).json({
        success: false,
        code: "DEVICE_OTP_REQUIRED",
        message: "Email OTP verification is required to sign out an active device."
      });
      return { allowed: false };
    }

    // Consume a matching, unexpired code once, including under concurrent logins.
    const consumed = /^\d{6}$/.test(submittedOtp) && await mongoose.connection.db.collection("users").updateOne(
      { _id: user._id, deviceLogoutOtp: hashOtp(submittedOtp), deviceLogoutOtpExpiry: { $gt: new Date() } },
      { $unset: { deviceLogoutOtp: "", deviceLogoutOtpExpiry: "" } }
    );
    if (consumed?.modifiedCount !== 1) {
      res.status(400).json({
        success: false,
        code: "INVALID_DEVICE_OTP",
        message: "Invalid or expired verification OTP. Please check your email and try again."
      });
      return { allowed: false };
    }

    if (replaceSessionId) {
      const targetLog = activeLogs.find((l) => String(l.sessionId) === String(replaceSessionId));
      if (targetLog) {
        const sameDeviceSessionIds = activeLogs
          .filter((l) => (l.deviceId && targetLog.deviceId ? l.deviceId === targetLog.deviceId : l.sessionId === targetLog.sessionId))
          .map((l) => l.sessionId);

        await revokeSessionsEverywhere(sameDeviceSessionIds);
        const remaining = otherDevices.filter((d) => String(d.sessionId) !== String(replaceSessionId) && d.deviceId !== targetLog.deviceId);
        if (remaining.length < maxDevices) {
          return { allowed: true };
        }
        otherDevices.splice(0, otherDevices.length, ...remaining);
      }
    } else {
      await revokeSessionsEverywhere(activeLogs.map((l) => l.sessionId));
      return { allowed: true };
    }
  }

  res.status(403).json({
    success: false,
    code: "DEVICE_LIMIT_REACHED",
    message: `You have reached your ${planName} plan limit of ${maxDevices} active ${maxDevices === 1 ? "device" : "devices"}. Sign out a device or log out all devices via Email OTP.`,
    emailId: user.emailId,
    planName,
    maxDevices,
    activeDevices: otherDevices.map((d) => ({
      sessionId: d.sessionId,
      deviceId: d.deviceId,
      browser: d.browser || "Browser",
      operatingSystem: d.operatingSystem || "Unknown OS",
      deviceType: d.deviceType || "desktop",
      location: d.location || "Unknown Location",
      lastActiveAt: d.lastActiveAt || d.loginTime
    }))
  });
  return { allowed: false };
};

/**
 * POST /api/auth/device-limit/send-otp
 * Sends a 6-digit email OTP before logging out all active devices
 */

module.exports = {
  resolveUserMaxDevices,
  revokeSessionsEverywhere,
  enforceDeviceLimitForLogin,
};
