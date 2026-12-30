const express = require('express');
const { verifyAdmin } = require('../middlewares/adminAuthMiddleware');
const { requireModule, requireSuperAdmin } = require('../../../../shared/middlewares/adminAccess');
const adminDashboardRoutes = require('./adminDashboardRoutes');
const UserRoutes = require('./UserRoutes');
const adminBookRoutes = require('./adminBookRoutes');
const adminForumRoutes = require('./adminForumRoutes');
const editor3dRoutes = require('../3d_editor/routes');
const adminRoleManagementRoutes = require('./adminRoleManagementRoutes');
const adminUserRoutes = require('./adminUserRoutes');
const adminAuthRoutes = require('./adminAuthRoutes');
const adminDesignerRoutes = require('./adminDesignerRoutes');
const adminNotificationRoutes = require('./adminNotificationRoutes');
const { getAudit } = require('../controllers/adminAuditController');

const router = express.Router();

// Public Admin Auth Sub-module (login / logout)
router.use('/auth', adminAuthRoutes);

// Enforce admin privileges across all protected admin routes below
router.use(verifyAdmin);

// Sub-modules (designer, staff and role routes apply their own per-route checks)
router.use('/dashboard', requireModule('Dashboard'), adminDashboardRoutes);
router.use('/users', requireModule('User Management'), UserRoutes);
router.use('/flipbooks', requireModule('User Management'), adminBookRoutes);
router.use('/forum', requireModule('Forum & Feedback'), adminForumRoutes);
router.use('/3d-editor', requireModule('3D Editor Assets'), editor3dRoutes);
router.use('/designer', adminDesignerRoutes);
router.use('/notifications', adminNotificationRoutes);
router.get('/audit', requireSuperAdmin, getAudit);
router.use('/management-users', adminUserRoutes);
router.use('/', adminRoleManagementRoutes);

module.exports = router;
