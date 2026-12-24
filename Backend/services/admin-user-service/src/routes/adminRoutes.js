const express = require('express');
const { verifyAdmin } = require('../middlewares/adminAuthMiddleware');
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

const router = express.Router();

// Public Admin Auth Sub-module (login / logout)
router.use('/auth', adminAuthRoutes);

// Enforce admin privileges across all protected admin routes below
router.use(verifyAdmin);

// Sub-modules
router.use('/dashboard', adminDashboardRoutes);
router.use('/users', UserRoutes);
router.use('/flipbooks', adminBookRoutes);
router.use('/forum', adminForumRoutes);
router.use('/3d-editor', editor3dRoutes);
router.use('/designer', adminDesignerRoutes);
router.use('/notifications', adminNotificationRoutes);
router.use('/management-users', adminUserRoutes);
router.use('/', adminRoleManagementRoutes);

module.exports = router;
