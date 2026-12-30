const { createServiceAuthMiddleware } = require('../../../../shared/middlewares/createServiceAuthMiddleware');
const { getAdminSession } = require('../utils/requestIdentity');

const { authenticateUser, optionalAuth } = createServiceAuthMiddleware({
  serviceName: 'Communication Service',
  unauthMessage: 'Authentication required. Please sign in to access user services.',
  allowAdminSession: true,
  getAdminSessionFn: getAdminSession
});

module.exports = {
  authenticateUser,
  optionalAuth
};
