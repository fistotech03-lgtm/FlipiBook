const { createServiceAuthMiddleware } = require('../../../../shared/middlewares/createServiceAuthMiddleware');

const { authenticateUser, optionalAuth } = createServiceAuthMiddleware({
  serviceName: '3D Editor',
  unauthMessage: 'Authentication required. Please sign in to access 3D Editor.'
});

module.exports = {
  authenticateUser,
  optionalAuth
};
