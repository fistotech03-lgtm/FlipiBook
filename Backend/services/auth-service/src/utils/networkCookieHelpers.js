const crypto = require("crypto");
const { SESSION_MAX_AGE_MS, ACCESS_TOKEN_TTL_SEC } = require("./jwtHelper");
const { useSecureCookies: isSecureConnection } = require("../../../../shared/utils/securityConfig");
const { CSRF_COOKIE_NAME, generateCsrfToken } = require("../../../../shared/middlewares/csrfMiddleware");

const isPrivateOrLoopbackIp = (ip) => {
  if (!ip) return true;
  const clean = ip.replace(/^::ffff:/, "").trim();
  return (
    clean === "127.0.0.1" ||
    clean === "::1" ||
    clean === "localhost" ||
    clean === "unknown" ||
    clean.startsWith("10.") ||
    clean.startsWith("192.168.") ||
    clean.startsWith("fc00:") ||
    clean.startsWith("fe80:") ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(clean)
  );
};

const normalizeIp = (ip) => {
  if (!ip) return "";
  let clean = String(ip).trim();
  if (clean.startsWith("::ffff:")) {
    clean = clean.substring(7);
  }
  if (clean === "::1") {
    clean = "127.0.0.1";
  }
  return clean;
};

const isIPv4 = (ip) => {
  if (!ip || typeof ip !== "string") return false;
  const parts = String(ip).trim().split(".");
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
};

/**
 * Extract client IP address accurately from request across multiple proxy hops.
 * Prioritizes real routable public IPs over internal Docker / loopback IPs.
 */
const getClientIp = (req) => {
  const candidates = [];

  // 1. Explicit client reported IP in header or body
  if (req.headers?.["x-client-ip"]) {
    candidates.push(req.headers["x-client-ip"]);
  }
  if (req.body?.ipAddress) {
    candidates.push(req.body.ipAddress);
  }

  // 2. Cloudflare direct client header
  if (req.headers?.["cf-connecting-ip"]) {
    candidates.push(req.headers["cf-connecting-ip"]);
  }

  // 3. X-Real-IP (set by Nginx / Traefik / Dokploy)
  if (req.headers?.["x-real-ip"]) {
    candidates.push(req.headers["x-real-ip"]);
  }

  // 4. X-Forwarded-For header (can contain a comma-separated list of IPs)
  const xForwardedFor = req.headers?.["x-forwarded-for"];
  if (xForwardedFor) {
    const ips = String(xForwardedFor)
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    candidates.push(...ips);
  }

  // 5. Express / socket remote address
  if (req.ip) candidates.push(req.ip);
  if (req.socket?.remoteAddress) candidates.push(req.socket.remoteAddress);

  // Normalize all candidate IPs
  const normalizedList = candidates
    .map(normalizeIp)
    .filter((ip) => Boolean(ip) && ip !== "unknown");

  // 1. Highest priority: public routable IPv4 address
  const publicIpv4 = normalizedList.find((ip) => isIPv4(ip) && !isPrivateOrLoopbackIp(ip));
  if (publicIpv4) {
    return publicIpv4;
  }

  // 2. Secondary priority: any public routable IP
  const publicIp = normalizedList.find((ip) => !isPrivateOrLoopbackIp(ip));
  if (publicIp) {
    return publicIp;
  }

  // 3. Fallback: private IPv4 (e.g. 192.168.x.x, 10.x.x.x, or 127.0.0.1)
  const privateIpv4 = normalizedList.find((ip) => isIPv4(ip));
  if (privateIpv4) {
    return privateIpv4;
  }

  // 4. Default loopback IPv4
  return "127.0.0.1";
};

/**
 * Helper to reliably extract cookies from req.cookies or raw req.headers.cookie
 */
const getCookie = (req, name) => {
  if (req.cookies?.[name]) return req.cookies[name];
  const raw = req.headers?.cookie;
  if (!raw) return null;
  const match = raw.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
};

const DEVICE_COOKIE_MAX_AGE = 365 * 24 * 60 * 60 * 1000; // 1 year

/**
 * Resolves the authoritative client device ID from the server-managed HttpOnly cookie
 * (never trusting client-editable localStorage/headers when assigning a device ID).
 */
const resolveClientDeviceId = (req, browser = "device") => {
  const cookieDeviceId = String(req?.cookies?.flipibook_device_id || "").trim();
  if (cookieDeviceId && /^dev_[a-z0-9_-]{8,64}$/i.test(cookieDeviceId)) {
    return cookieDeviceId;
  }
  const slug = String(browser || "device").toLowerCase().replace(/[^a-z0-9]/g, "") || "device";
  return `dev_${slug}_${crypto.randomBytes(10).toString("hex")}`;
};

/**
 * Helper to securely attach HttpOnly cookies for Access Token and Refresh Token (7 days),
 * an HttpOnly device identifier cookie, and a non-sensitive cookie indicator for client UI routing
 */
const setAuthCookies = (
  res,
  accessToken,
  refreshToken = null,
  req = null,
  user = null,
  deviceId = null,
  absoluteExpiresAt = null
) => {
  const isSecure = isSecureConnection(req);
  const nowMs = Date.now();
  const remainingSessionMs = absoluteExpiresAt
    ? Math.max(1000, new Date(absoluteExpiresAt).getTime() - nowMs)
    : SESSION_MAX_AGE_MS;
  const accessMaxAgeMs = Math.min(ACCESS_TOKEN_TTL_SEC * 1000, remainingSessionMs);

  const baseCookieOptions = {
    httpOnly: true,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
  };

  // 1. HttpOnly Access Token cookie (15m default, capped at absolute session deadline)
  if (accessToken) {
    res.cookie("token", accessToken, { ...baseCookieOptions, maxAge: accessMaxAgeMs });
  }

  // 2. HttpOnly Refresh Token cookie (scoped strictly to /api/auth so it never travels to other services)
  if (refreshToken) {
    // Retire the previous gateway's root-scoped cookie at the next rotation.
    res.clearCookie?.("refreshToken", baseCookieOptions);
    res.cookie("refreshToken", refreshToken, {
      ...baseCookieOptions,
      path: "/api/auth",
      maxAge: remainingSessionMs,
    });
  }

  // 2b. HttpOnly persistent device identifier cookie
  const effectiveDeviceId = deviceId || req?.cookies?.flipibook_device_id || null;
  if (effectiveDeviceId) {
    res.cookie("flipibook_device_id", effectiveDeviceId, {
      ...baseCookieOptions,
      maxAge: DEVICE_COOKIE_MAX_AGE,
    });
  }

  // 3. Double-submit CSRF cookie (readable by same-origin JS for X-CSRF-Token header)
  const existingCsrf = req?.cookies?.[CSRF_COOKIE_NAME];
  const csrfValue = existingCsrf && /^[a-f0-9]{32,96}$/i.test(existingCsrf)
    ? existingCsrf
    : generateCsrfToken();
  res.cookie(CSRF_COOKIE_NAME, csrfValue, {
    ...baseCookieOptions,
    httpOnly: false,
    maxAge: remainingSessionMs,
  });

  // 4. Non-sensitive client indicator (zero credentials, zero user IDs)
  res.cookie("flipibook_logged_in", "true", {
    ...baseCookieOptions,
    httpOnly: false,
    maxAge: remainingSessionMs,
  });

  // 5. Non-sensitive client user display info for instant UI hydration without localStorage
  if (user) {
    const safeUserData = {
      name: user.name || "",
      picture: user.picture || "",
      pictureCrop: user.pictureCrop ?? null,
    };
    res.cookie("flipibook_user", encodeURIComponent(JSON.stringify(safeUserData)), {
      ...baseCookieOptions,
      httpOnly: false,
      maxAge: remainingSessionMs,
    });
  }
};

const clearAuthCookies = (res, req = null) => {
  const isSecure = isSecureConnection(req);
  const cookieOpts = {
    httpOnly: true,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
  };
  res.clearCookie("token", cookieOpts);
  res.clearCookie("refreshToken", { ...cookieOpts, path: "/api/auth" });
  res.clearCookie("refreshToken", cookieOpts);
  res.clearCookie(CSRF_COOKIE_NAME, { ...cookieOpts, httpOnly: false });
  res.clearCookie("flipibook_logged_in", { ...cookieOpts, httpOnly: false });
  res.clearCookie("flipibook_user", { ...cookieOpts, httpOnly: false });
};

/**
 * Shared helper to issue a brand-new login session (LoginLog + RefreshToken + RS256 tokens + cookies).
 * Preserves MongoDB ObjectId for _id while generating a distinct cryptographically random UUIDv4 sessionId.
 */

module.exports = {
  isPrivateOrLoopbackIp,
  normalizeIp,
  isIPv4,
  getClientIp,
  getCookie,
  isSecureConnection,
  DEVICE_COOKIE_MAX_AGE,
  resolveClientDeviceId,
  setAuthCookies,
  clearAuthCookies,
};
