const express = require('express');
const {
  getAdminUsers,
  createAdminUser,
  updateAdminUser,
  updateAdminUserPassword,
  deleteAdminUser
} = require('../controllers/adminUserController');

const router = express.Router();

// Admin staff management routes
router.get('/', getAdminUsers);
router.post('/', createAdminUser);
router.put('/:id', updateAdminUser);
router.patch('/:id/password', updateAdminUserPassword);
router.delete('/:id', deleteAdminUser);

module.exports = router;
