const { createServiceAuthMiddleware } = require('../../../../shared/middlewares/createServiceAuthMiddleware');

const { authenticateUser, optionalAuth } = createServiceAuthMiddleware({
  serviceName: 'Customized Editor',
  unauthMessage: 'Authentication required. Please sign in to access Customized Editor.'
});

module.exports = {
  authenticateUser,
  optionalAuth
};
