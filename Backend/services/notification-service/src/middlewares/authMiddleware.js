const { createServiceAuthMiddleware, extractAccessToken } = require('../../../../shared/middlewares/createServiceAuthMiddleware');
const { verifyAccessToken, attachTrustedGatewayIdentity } = require('../../../../shared/utils/jwtContract');

const { authenticateUser } = createServiceAuthMiddleware({
  serviceName: 'Notification Service',
  unauthMessage: 'Authentication required'
});

const extractDecodedUser = (req) => {
  if (attachTrustedGatewayIdentity(req)) {
    return req.user;
  }
  const token = extractAccessToken(req);
  const decoded = verifyAccessToken(token);
  if (decoded && (decoded.userId || decoded.id || decoded.emailId || decoded.sub)) {
    return decoded;
  }
  return null;
};

module.exports = {
  requireAuth: authenticateUser,
  extractDecodedUser
};
