const { createServiceAuthMiddleware } = require('../../../../shared/middlewares/createServiceAuthMiddleware');
const { resolveAuthUser } = require('../utils/userHelper');

const { parseAuthToken, authenticateUser, optionalAuth } = createServiceAuthMiddleware({
  serviceName: 'MyFlipibook',
  unauthMessage: 'Authentication required. Please sign in to access MyFlipibook.',
  resolveUser: resolveAuthUser
});

module.exports = {
  parseAuthToken,
  authenticateUser,
  optionalAuth
};
