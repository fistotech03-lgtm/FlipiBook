const {
  isSuperAdminStaff,
  requireModule,
  requireSuperAdmin
} = require('../../../../shared/middlewares/adminAccess');

module.exports = {
  isSuperAdminStaff,
  requireDesignerAccess: requireModule('Designer', 'Template Management'),
  requireReviewerAccess: requireModule('Template Management'),
  requireSuperAdminAccess: requireSuperAdmin
};
