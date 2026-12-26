const crypto = require("crypto");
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

/**
 * Check if an IP address is a private, loopback, or internal Docker bridge address
 */

const verifyGoogleIdentity = async ({ accessToken, credential }) => {
  try {
    // 1. Verify via Google OAuth2 access token
    if (accessToken) {
      const gRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (gRes.ok) {
        const data = await gRes.json();
        if (data?.email && (data.email_verified === true || data.email_verified === "true")) {
          return {
            email: data.email,
            name: data.name || "",
            picture: data.picture || "",
            sub: data.sub,
          };
        }
      }
    }

    // 2. Verify via Google ID token (credential)
    if (credential) {
      const gRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
      );
      if (gRes.ok) {
        const data = await gRes.json();
        if (data?.email && (data.email_verified === true || data.email_verified === "true")) {
          return {
            email: data.email,
            name: data.name || "",
            picture: data.picture || "",
            sub: data.sub,
          };
        }
      }
    }

    return null;
  } catch (err) {
    console.error("[Google Verification Error]:", err.message);
    return null;
  }
};


/**
 * Helper to determine if current connection is HTTPS / Secure
 * If the connection is plain HTTP (e.g. preview sslip.io or localhost), cookies must NOT have secure=true
 * otherwise modern browsers will reject and drop the cookie.
 */

module.exports = {
  hashToken,
  hashOtp,
  deliverSignupCode,
  issuePasswordCode,
  safeCompare,
  verifyGoogleIdentity,
};
