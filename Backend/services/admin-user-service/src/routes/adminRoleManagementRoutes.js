const express = require('express');
const {
  getRoles,
  createRole,
  updateRole,
  deleteRole,
  updateRolePermissions
} = require('../controllers/adminRoleManagementController');

const router = express.Router();

// Role endpoints
router.get('/roles', getRoles);
router.post('/roles', createRole);
router.put('/roles/permissions', updateRolePermissions);
router.put('/roles/:id', updateRole);
router.delete('/roles/:id', deleteRole);

module.exports = router;
