const express = require('express');
const { authenticateUser, optionalAuth } = require('../middlewares/authMiddleware');
const {
  getForumPosts,
  getPostById,
  createForumPost,
  toggleSameQuestion,
  toggleSavePost,
  addUserComment,
  addAuthorFollowUp,
  addAdminReply,
  addAdminFollowUpReply,
  updatePostStatus,
  deleteForumPost,
  seedInitialForumPosts
} = require('../controllers/forumController');
const { requireModule } = require('../../../../shared/middlewares/adminAccess');
const forumAdminRoutes = require('./forumAdminRoutes');

const router = express.Router();
const requireForumStaff = requireModule('Forum & Feedback');

/**
 * Public & Community Discussion Endpoints
 */
// GET /api/forum - List all discussions with filtering, search & sorting
router.get('/', optionalAuth, getForumPosts);

// POST /api/forum/seed - Seed sample discussions if collection empty
router.post('/seed', authenticateUser, seedInitialForumPosts);

// GET /api/forum/:id - Get full discussion details by ID & increment view count
router.get('/:id', getPostById);

// POST /api/forum - Create a new question or suggestion
router.post('/', authenticateUser, createForumPost);

// POST /api/forum/:id/vote - Toggle "I have this question too"
router.post('/:id/vote', authenticateUser, toggleSameQuestion);

// POST /api/forum/:id/save - Toggle Save / Bookmark discussion
router.post('/:id/save', toggleSavePost);

// POST /api/forum/:id/comments - Add community user comment
router.post('/:id/comments', authenticateUser, addUserComment);

// POST /api/forum/:id/follow-up - Add author follow-up question
router.post('/:id/follow-up', authenticateUser, addAuthorFollowUp);

/**
 * Admin & Official Reply Endpoints (available directly under /api/forum for convenience)
 */
// POST /api/forum/:id/admin-reply - Post official admin reply and update status
router.post('/:id/admin-reply', requireForumStaff, addAdminReply);

// POST /api/forum/:id/follow-up/:followUpId/admin-reply - Reply directly to author follow-up
router.post('/:id/follow-up/:followUpId/admin-reply', requireForumStaff, addAdminFollowUpReply);

// PATCH /api/forum/:id/status - Update post status (e.g. under_review, planned, implemented)
router.patch('/:id/status', requireForumStaff, updatePostStatus);

// DELETE /api/forum/:id - Delete a discussion post
router.delete('/:id', authenticateUser, deleteForumPost);

// Mount Admin sub-router at /admin
router.use('/admin', forumAdminRoutes);

module.exports = router;
