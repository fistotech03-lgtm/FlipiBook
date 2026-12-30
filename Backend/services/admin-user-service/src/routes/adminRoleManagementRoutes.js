const express = require('express');
const {
  getRoles,
  createRole,
  updateRole,
  deleteRole,
  updateRolePermissions
} = require('../controllers/adminRoleManagementController');
const { requireModule, requireSuperAdmin } = require('../../../../shared/middlewares/adminAccess');

const router = express.Router();

// Role endpoints
router.get('/roles', requireModule('Management - Role Access', 'Management - User'), getRoles);
router.post('/roles', requireSuperAdmin, createRole);
router.put('/roles/permissions', requireSuperAdmin, updateRolePermissions);
router.put('/roles/:id', requireSuperAdmin, updateRole);
router.delete('/roles/:id', requireSuperAdmin, deleteRole);

module.exports = router;
