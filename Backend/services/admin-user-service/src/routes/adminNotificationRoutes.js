const express = require('express');
const {
  requireStaff,
  listNotifications,
  markNotificationsRead
} = require('../controllers/adminNotificationController');

const router = express.Router();

router.use(requireStaff);
router.get('/', listNotifications);
router.post('/read', markNotificationsRead);

module.exports = router;
