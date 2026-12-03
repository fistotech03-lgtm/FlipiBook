const express = require('express');
const { requireAuth } = require('../middlewares/authMiddleware');
const notificationController = require('../controllers/notificationController');

const router = express.Router();

// Internal service-to-service event triggers
router.post('/internal/book-published', notificationController.createBookPublishedNotifications);
router.post('/internal/new-follower', notificationController.createNewFollowerNotification);
router.post('/internal/book-review', notificationController.createBookReviewNotification);
router.post('/internal/lead-submitted', notificationController.createLeadSubmittedNotification);
router.post('/internal/forum-reply', notificationController.createForumReplyNotification);
router.post('/internal/ticket-reply', notificationController.createTicketReplyNotification);

// User-facing notification endpoints (authenticated via JWT cookie/header)
router.get('/', requireAuth, notificationController.getNotifications);
router.patch('/read-all', requireAuth, notificationController.markAllAsRead);
router.patch('/:id/read', requireAuth, notificationController.markAsRead);

module.exports = router;
