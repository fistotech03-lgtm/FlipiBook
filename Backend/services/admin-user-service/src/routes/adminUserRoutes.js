const express = require('express');
const {
  getAdminUsers,
  createAdminUser,
  updateAdminUser,
  updateAdminUserPassword,
  deleteAdminUser
} = require('../controllers/adminUserController');
const { requireModule, requireSuperAdmin } = require('../../../../shared/middlewares/adminAccess');

const router = express.Router();

// Admin staff management routes. Updates also allow staff to edit their own name, which the
// controller enforces.
router.get('/', requireModule('Management - User', 'Management - Role Access'), getAdminUsers);
router.post('/', requireSuperAdmin, createAdminUser);
router.put('/:id', updateAdminUser);
router.patch('/:id/password', requireSuperAdmin, updateAdminUserPassword);
router.delete('/:id', requireSuperAdmin, deleteAdminUser);

module.exports = router;
