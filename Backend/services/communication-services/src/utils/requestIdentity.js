const User = require('../../../../shared/models/User');
const { verifyAdminToken } = require('../../../../shared/utils/jwtContract');
const { verifyGatewayIdentityHeaders } = require('../../../../shared/utils/securityConfig');

/**
 * Verified admin session (HMAC-verified gateway admin or Admin app cookie), or null.
 * Never trusts unverified client headers or query params.
 */
const getAdminSession = (req) => {
  const gw = verifyGatewayIdentityHeaders(req.headers);
  if (gw?.isAdminSession) {
    return {
      viaGateway: true,
      userId: gw.userId,
      email: gw.email,
      emailId: gw.email,
      role: gw.role,
      sessionId: gw.sessionId
    };
  }
  const token = req.cookies?.adminSessionToken;
  if (!token) return null;
  return verifyAdminToken(token);
};

/** The admin app marks its requests with `isAdmin=true`; only a verified admin session counts. */
const isAdminAppRequest = (req) => {
  const flagged =
    String(req.query?.isAdmin || req.body?.isAdmin || '') === 'true' ||
    req.body?.sender === 'admin';
  return Boolean(flagged && getAdminSession(req));
};

/**
 * The logged-in user making the request, resolved exclusively from verified token (req.user)
 * or HMAC-signed gateway identity headers and the User collection.
 */
const getCaller = async (req) => {
  const gw = req.gatewayTrusted ? null : verifyGatewayIdentityHeaders(req.headers);
  const tokenUser = req.user || gw || {};
  const userID = String(tokenUser.userId || tokenUser.userID || '').trim();
  const objectId = String(tokenUser.id || tokenUser._id || tokenUser.objectId || '').trim();
  const email = String(tokenUser.emailId || tokenUser.email || '').trim().toLowerCase();

  const conds = [];
  if (userID) conds.push({ userID });
  if (/^[0-9a-fA-F]{24}$/.test(objectId)) conds.push({ _id: objectId });
  if (email) conds.push({ emailId: email });

  let doc = null;
  if (conds.length) {
    doc = await User.findOne({ $or: conds }).select('userID emailId name').lean().catch(() => null);
  }

  return {
    userID: String(doc?.userID || userID || ''),
    email: String(doc?.emailId || email || '').toLowerCase(),
    name: doc?.name || tokenUser.name || ''
  };
};

/**
 * Mongo filter matching records owned by the caller: by userID, falling back to email
 * only for legacy records saved before userID existed.
 */
const ownerFilter = (caller, userIdPath, emailPath) => {
  const ors = [];
  if (caller.userID) ors.push({ [userIdPath]: caller.userID });
  if (caller.email) {
    ors.push({
      [emailPath]: caller.email,
      $or: [{ [userIdPath]: { $exists: false } }, { [userIdPath]: '' }, { [userIdPath]: null }]
    });
  }
  return ors.length ? { $or: ors } : { _id: null };
};

/** True when the record (by its userID, or legacy email) belongs to the caller. */
const isOwner = (caller, recordUserID, recordEmail) => {
  if (recordUserID) return Boolean(caller.userID) && String(recordUserID) === caller.userID;
  return Boolean(caller.email) && String(recordEmail || '').toLowerCase() === caller.email;
};

module.exports = { getAdminSession, isAdminAppRequest, getCaller, ownerFilter, isOwner };
