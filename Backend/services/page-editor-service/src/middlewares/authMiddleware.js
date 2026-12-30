const { createServiceAuthMiddleware } = require('../../../../shared/middlewares/createServiceAuthMiddleware');

const { authenticateUser, optionalAuth } = createServiceAuthMiddleware({
  serviceName: 'Page Editor',
  unauthMessage: 'Authentication required. Please sign in to edit pages.'
});

module.exports = {
  authenticateUser,
  optionalAuth
};
