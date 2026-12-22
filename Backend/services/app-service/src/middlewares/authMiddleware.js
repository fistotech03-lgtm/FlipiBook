const { createServiceAuthMiddleware } = require('../../../../shared/middlewares/createServiceAuthMiddleware');

const { authenticateUser, optionalAuth } = createServiceAuthMiddleware({
  serviceName: 'App Service',
  unauthMessage: 'Authentication required. Please sign in to access user services.'
});

const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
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
