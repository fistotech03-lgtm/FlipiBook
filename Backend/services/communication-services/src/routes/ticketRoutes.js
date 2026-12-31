// Backend/services/user-service/src/routes/ticketRoutes.js
const express = require('express');
const { authenticateUser } = require('../middlewares/authMiddleware');
const { requireModule } = require('../../../../shared/middlewares/adminAccess');
const { isAdminAppRequest } = require('../utils/requestIdentity');
const {
  getTickets,
  getTicketById,
  createTicket,
  updateTicketStatus,
  addTicketMessage,
  cancelTicket
} = require('../controllers/ticketController');

const router = express.Router();
const requireTicketStaff = requireModule('Support Tickets');

// Require authentication for all support ticket routes
router.use(authenticateUser);

// Admin app requests also need the module; passing this check sets req.admin
router.use((req, res, next) => (isAdminAppRequest(req) ? requireTicketStaff(req, res, next) : next()));

// GET all tickets with filtering / pagination
router.get('/', getTickets);

// POST create a new support ticket
router.post('/', createTicket);

// GET ticket by ID
router.get('/:id', getTicketById);

// PATCH update status ('open' or 'closed')
router.patch('/:id/status', updateTicketStatus);

// POST post a reply/message to conversation thread
router.post('/:id/messages', addTicketMessage);

// DELETE withdraw/cancel ticket (before admin replies)
router.delete('/:id', cancelTicket);

module.exports = router;
