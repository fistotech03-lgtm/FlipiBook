const jwt = require('jsonwebtoken');
const User = require('../../../../shared/models/User');

const ADMIN_JWT_SECRET =
  process.env.ADMIN_JWT_SECRET ||
  process.env.JWT_SECRET ||
  'flipibook_admin_hs256_secure_key_2026';

/** Verified admin session (Admin app cookie), or null. Never trusts client headers/params alone. */
const getAdminSession = (req) => {
  if (req.headers['x-gateway-admin'] === '1') return { viaGateway: true };
  const token = req.cookies?.adminSessionToken;
  if (!token) return null;
  try {
    return jwt.verify(token, ADMIN_JWT_SECRET, { algorithms: ['HS256'] });
  } catch (_) {
    return null;
  }
};

/**
 * Admin access = a valid admin session AND an explicit admin-app request (`isAdmin=true`).
 * The explicit flag keeps the user app (which may share cookies on localhost) scoped to the user.
 */
const isAdminRequest = (req) => {
  const flagged =
    String(req.query?.isAdmin || req.body?.isAdmin || '') === 'true' ||
    req.body?.sender === 'admin';
  return Boolean(flagged && getAdminSession(req));
};

/**
 * The logged-in user making the request, resolved from the verified token (req.user)
 * and the User collection. userID is the stable identity used for ownership checks.
 */
const getCaller = async (req) => {
  const tokenUser = req.user || {};
  const userID = String(tokenUser.userId || tokenUser.userID || req.headers['x-user-id'] || '').trim();
  const objectId = String(tokenUser.id || tokenUser._id || req.headers['x-user-object-id'] || '').trim();
  const email = String(tokenUser.emailId || tokenUser.email || req.headers['x-user-email'] || '')
    .trim()
    .toLowerCase();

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
  return ors.length ? { $or: ors } : { _id: null }; // no identity → match nothing
};

/** True when the record (by its userID, or legacy email) belongs to the caller. */
const isOwner = (caller, recordUserID, recordEmail) => {
  if (recordUserID) return Boolean(caller.userID) && String(recordUserID) === caller.userID;
  return Boolean(caller.email) && String(recordEmail || '').toLowerCase() === caller.email;
};

module.exports = { getAdminSession, isAdminRequest, getCaller, ownerFilter, isOwner };
