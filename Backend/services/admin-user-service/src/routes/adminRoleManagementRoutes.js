const express = require('express');
const {
  getRoles,
  createRole,
  updateRolePermissions
} = require('../controllers/adminRoleManagementController');

const router = express.Router();

// Role endpoints
router.get('/roles', getRoles);
router.post('/roles', createRole);
router.put('/roles/permissions', updateRolePermissions);

module.exports = router;
