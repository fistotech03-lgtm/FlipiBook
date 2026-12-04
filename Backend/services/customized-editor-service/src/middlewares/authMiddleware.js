const { verifyToken } = require('../utils/jwtHelper');

const attachGatewayHeadersToUser = (req) => {
  if (req.headers['x-gateway-authenticated'] !== '1') return false;
  const xUserId = req.headers['x-user-id'];
  const xObjectId = req.headers['x-user-object-id'];
  const xEmail = req.headers['x-user-email'];
  if (!xUserId && !xObjectId && !xEmail) return false;

  req.user = {
    ...(req.user || {}),
    userID: (xUserId && !/^[0-9a-fA-F]{24}$/.test(xUserId)) ? xUserId : req.user?.userID,
    userId: req.user?.userId || xUserId || xObjectId,
    id: req.user?.id || xObjectId,
    _id: req.user?._id || xObjectId,
    emailId: req.user?.emailId || xEmail
  };
  return true;
};

/**
 * Middleware to authenticate requests via HttpOnly cookie, Bearer token, or trusted Gateway headers
 * (Identical to myflipibook-service)
 */
const authenticateUser = async (req, res, next) => {
  const token =
    req.cookies?.token ||
    (req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.split(' ')[1]
      : null);
  const refreshToken = req.cookies?.refreshToken;

  let decoded = verifyToken(token);

  // If access token is expired or missing, check refresh token
  if ((!decoded || (!decoded.userId && !decoded.id && !decoded.emailId)) && refreshToken) {
    decoded = verifyToken(refreshToken);
  }

  if (decoded && (decoded.userId || decoded.id || decoded.emailId)) {
    req.user = decoded;
    attachGatewayHeadersToUser(req);
    return next();
  }

  if (attachGatewayHeadersToUser(req)) {
    return next();
  }

  return res.status(401).json({
    success: false,
    message: 'Authentication required. Please sign in to access Customized Editor.'
  });
};

/**
 * Optional authentication: attaches req.user if valid token or Gateway identity is present, otherwise proceeds
 */
const optionalAuth = async (req, res, next) => {
  const token =
    req.cookies?.token ||
    (req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.split(' ')[1]
      : null);
  const refreshToken = req.cookies?.refreshToken;

  let decoded = verifyToken(token);
  if ((!decoded || (!decoded.userId && !decoded.id && !decoded.emailId)) && refreshToken) {
    decoded = verifyToken(refreshToken);
  }

  if (decoded && (decoded.userId || decoded.id || decoded.emailId)) {
    req.user = decoded;
  }
  attachGatewayHeadersToUser(req);
  next();
};

module.exports = {
  authenticateUser,
  optionalAuth
};
