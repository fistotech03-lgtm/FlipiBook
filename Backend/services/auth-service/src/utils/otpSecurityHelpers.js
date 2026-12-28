const crypto = require("crypto");
const SignupOtp = require("../models/signupOtp");
const { OAuth2Client } = require("google-auth-library");
const googleClient = new OAuth2Client();
const User = require("../../../../shared/models/User");
const { sendOtpEmail, sendSignupOtpEmail } = require("./emailService");

const hashToken = (token) => {
  if (!token) return null;
  return crypto.createHash("sha256").update(String(token)).digest("hex");
};

/**
 * Securely store refresh token hash in DB with 7-day TTL index
 */

const hashOtp = (otp) => {
  if (!otp) return "";
  return crypto.createHash("sha256").update(String(otp).trim()).digest("hex");
};

// Invalidate only the challenge that failed delivery. A concurrent resend may already have replaced it.
async function deliverSignupCode(emailId, otp, name, expiresAt) {
  try {
    await sendSignupOtpEmail(emailId, otp, name);
  } catch (error) {
    await SignupOtp.updateOne(
      { emailId, otp: hashOtp(otp), expiresAt },
      { $set: { expiresAt: new Date(0) } }
    );
    throw error;
  }
}

async function issuePasswordCode(user, purpose) {
  const otp = crypto.randomInt(100000, 1000000).toString();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  const code = hashOtp(otp);
  user.otp = { code, expiresAt };
  await user.save();
  try {
    await sendOtpEmail(user.emailId, otp, purpose);
  } catch (error) {
    await User.updateOne(
      { _id: user._id, "otp.code": code, "otp.expiresAt": expiresAt },
      { $unset: { otp: "" } }
    );
    throw error;
  }
}

/**
 * Constant-time string comparison to prevent timing attacks
 */
const safeCompare = (a, b) => {
  if (!a || !b || typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

// Verify both Google sign-in flows against this application's registered client ID.
const verifyGoogleIdentity = async ({ accessToken, credential }, client = googleClient) => {
  const audience = process.env.GOOGLE_CLIENT_ID?.trim() || process.env.VITE_GOOGLE_CLIENT_ID?.trim();
  if (!audience) {
    throw Object.assign(new Error("Missing Google client ID"), { code: "GOOGLE_CLIENT_NOT_CONFIGURED" });
  }
  const unavailable = () => Object.assign(new Error("Google verification unavailable"), {
    code: "GOOGLE_VERIFICATION_UNAVAILABLE"
  });
  try {
    let data;
    if (credential) {
      const ticket = await client.verifyIdToken({ idToken: credential, audience });
      data = ticket.getPayload();
      if (data?.aud !== audience) return null;
    } else if (accessToken) {
      const info = await client.getTokenInfo(accessToken);
      if ((info.azp || info.issued_to || info.aud || info.audience) !== audience ||
          !(info.expiry_date > Date.now())) return null;
      const response = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: "Bearer " + accessToken }, signal: AbortSignal.timeout(6000)
      });
      if (response.status === 429 || response.status >= 500) throw unavailable();
      if (!response.ok) return null;
      data = await response.json();
      if (info.sub && data.sub !== info.sub) return null;
    }
    if (!data?.sub || !data.email || ![true, "true"].includes(data.email_verified)) return null;
    return { email: data.email, name: data.name || "", picture: data.picture || "", sub: data.sub };
  } catch (error) {
    const status = error?.response?.status;
    if (error?.code === "GOOGLE_VERIFICATION_UNAVAILABLE" || status === 429 || status >= 500 ||
        (accessToken && !credential && !status)) {
      // Provider errors may contain request headers. Never log or forward the original error.
      throw unavailable();
    }
    return null;
  }
};

module.exports = {
  hashToken,
  hashOtp,
  deliverSignupCode,
  issuePasswordCode,
  safeCompare,
  verifyGoogleIdentity,
};
