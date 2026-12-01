const { verifyToken } = require('../../../app-service/src/utils/jwtHelper');

const extractDecodedUser = (req) => {
  const token =
    req.cookies?.token ||
    req.cookies?.accessToken ||
    (req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.split(' ')[1]
      : null);
  const refreshToken = req.cookies?.refreshToken;

  let decoded = token ? verifyToken(token) : null;
  if ((!decoded || (!decoded.userId && !decoded.id && !decoded.emailId)) && refreshToken) {
    decoded = verifyToken(refreshToken);
  }

  if (decoded && (decoded.userId || decoded.id || decoded.emailId)) {
    return decoded;
  }
  return null;
};

/**
 * Strict authentication: verifies JWT from HttpOnly cookies or Bearer header.
 */
const requireAuth = (req, res, next) => {
  const decoded = extractDecodedUser(req);
  if (!decoded) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  req.user = decoded;
  return next();
};

module.exports = { requireAuth, extractDecodedUser };
