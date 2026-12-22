const { createServiceAuthMiddleware } = require('../../../../shared/middlewares/createServiceAuthMiddleware');

const { authenticateUser, optionalAuth } = createServiceAuthMiddleware({
  serviceName: 'PDF Editor',
  unauthMessage: 'Authentication required. Please sign in to convert PDFs.'
});

module.exports = {
  authenticateUser,
  optionalAuth
};
