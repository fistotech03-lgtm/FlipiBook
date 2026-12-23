const { createServiceAuthMiddleware } = require('../../../../shared/middlewares/createServiceAuthMiddleware');
const { getAdminSession } = require('../utils/requestIdentity');

const { authenticateUser, optionalAuth } = createServiceAuthMiddleware({
  serviceName: 'Communication Service',
  unauthMessage: 'Authentication required. Please sign in to access user services.',
  allowAdminSession: true,
  getAdminSessionFn: getAdminSession
});

const requireAdmin = (req, res, next) => {
  if (!req.user || (!req.user.isAdminSession && req.user.role !== 'admin')) {
    return res.status(403).json({
      success: false,
      message: 'Access denied: Administrator privileges required.'
    });
  }
  return next();
};

module.exports = {
  authenticateUser,
  optionalAuth,
  requireAdmin
};
