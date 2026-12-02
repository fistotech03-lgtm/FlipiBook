const express = require('express');
const {
  listUsers,
  getUserDetails,
  updateUserRole,
  updateUserStatus,
  deleteUser,
  updateUserSubscription,
  refundUserTransaction
} = require('../controllers/UserController');

const router = express.Router();

router.get('/', listUsers);
router.get('/:id', getUserDetails);
router.patch('/:id/role', updateUserRole);
router.patch('/:id/status', updateUserStatus);
router.patch('/:id/subscription', updateUserSubscription);
router.post('/:id/transactions/:txId/refund', refundUserTransaction);
router.delete('/:id', deleteUser);

module.exports = router;
