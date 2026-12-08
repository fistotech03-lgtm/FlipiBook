// Backend/services/user-service/src/controllers/ticketController.js
const SupportTicket = require('../../../../shared/models/SupportTicket');
const mongoose = require('mongoose');
const {
  resolveUserFolder,
  processTicketAttachments,
  deleteTicketAttachments
} = require('../utils/ticketStorageHelper');

const User = require('../../../../shared/models/User');
const { buildAvatarResolver } = require('../../../../shared/utils/profileAvatar');

const enrichTicketsWithPictures = async (tickets = []) => {
  if (!Array.isArray(tickets) || tickets.length === 0) return tickets;
  const emails = [];
  tickets.forEach((t) => {
    if (t?.requester?.email) emails.push(t.requester.email);
    (Array.isArray(t?.messages) ? t.messages : []).forEach((m) => { if (m?.authorEmail) emails.push(m.authorEmail); });
  });
  if (emails.length === 0) return tickets;

  try {
    // Live profile avatar + non-destructive crop (shared helper)
    const resolveAvatar = await buildAvatarResolver(emails);
    return tickets.map((t) => {
      const reqEmail = t?.requester?.email || '';
      const reqAv = resolveAvatar(reqEmail, t?.userPicture);
      return {
        ...t,
        userPicture: reqAv.picture,
        userPictureCrop: reqAv.pictureCrop,
        userAvatarColor: reqAv.avatarBgColor || '',
        messages: Array.isArray(t.messages)
          ? t.messages.map((m) => {
              const mEmail = m?.authorEmail || reqEmail;
              const av = resolveAvatar(mEmail, m?.authorPicture);
              const useReq = !av.picture;
              return {
                ...m,
                authorPicture: useReq ? reqAv.picture : av.picture,
                authorPictureCrop: useReq ? reqAv.pictureCrop : av.pictureCrop
              };
            })
          : t.messages
      };
    });
  } catch (err) {
    console.warn('[TicketController] Failed to enrich user pictures:', err.message);
    return tickets;
  }
};
const { notifyTicketReply } = require('../utils/ticketNotificationHelper');
const { isAdminRequest, getCaller, ownerFilter, isOwner } = require('../utils/requestIdentity');

const ticketIdQuery = (id) => {
  const isObjectId = mongoose.Types.ObjectId.isValid(id);
  return { $or: [{ id }, ...(isObjectId ? [{ _id: id }] : [])], isDeleted: false };
};

/**
 * Load a ticket the caller may access: admins (verified admin session) see any ticket,
 * users only their own (matched by userID; legacy tickets by email).
 * Sends the error response and returns null when not allowed.
 */
const loadAccessibleTicket = async (req, res) => {
  const ticket = await SupportTicket.findOne(ticketIdQuery(req.params.id));
  if (!ticket) {
    res.status(404).json({ success: false, message: 'Ticket not found' });
    return null;
  }
  const isAdmin = isAdminRequest(req);
  const caller = await getCaller(req);
  if (!isAdmin && !isOwner(caller, ticket.requester?.userID, ticket.requester?.email)) {
    res.status(404).json({ success: false, message: 'Ticket not found' });
    return null;
  }
  // Backfill userID on legacy tickets owned by the caller
  if (!isAdmin && caller.userID && !ticket.requester?.userID) {
    ticket.requester.userID = caller.userID;
    await ticket.save().catch(() => {});
  }
  return { ticket, isAdmin, caller };
};

/**
 * Check if the user is an admin
 */
const isUserAdmin = async (email) => {
  if (!email) return false;
  try {
    const cleanEmail = email.trim().toLowerCase();
    const user = await User.findOne({ $or: [{ emailId: cleanEmail }, { email: cleanEmail }] });
    return user && (user.role === 'admin' || user.isAdmin === true);
  } catch (err) {
    return false;
  }
};

/**
 * GET /api/tickets
 * Query params:
 *   - status: 'open' | 'closed' | 'all'
 *   - category: moduleId | 'all'
 *   - search: string
 *   - email: requester email (scopes to user's tickets)
 *   - isAdmin: boolean string ('true' | 'false')
 *   - page: number (default 1)
 *   - limit: number (default 8)
 */
const getTickets = async (req, res) => {
  try {
    const {
      status,
      category,
      search,
      email,
      isAdmin,
      page = 1,
      limit = 8
    } = req.query;

    const query = { isDeleted: false };
    const and = [];

    // Identity comes from the verified login; admin only with a verified admin session
    const isAdminUser = isAdminRequest(req);
    const caller = isAdminUser ? null : await getCaller(req);
    const scope = isAdminUser ? {} : ownerFilter(caller, 'requester.userID', 'requester.email');
    if (!isAdminUser) and.push(scope);

    // Status filter: 'open' | 'closed'
    if (status && status !== 'all') {
      query.status = status;
    }

    // Category / Module filter
    if (category && category !== 'all') {
      query.moduleId = category;
    }

    // Search query
    if (search && search.trim()) {
      const q = search.trim();
      and.push({ $or: [
        { id: { $regex: q, $options: 'i' } },
        { subject: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } },
        { 'requester.name': { $regex: q, $options: 'i' } },
        { 'requester.email': { $regex: q, $options: 'i' } }
      ] });
    }
    if (and.length) query.$and = and;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 8));
    const skip = (pageNum - 1) * limitNum;

    // Base filter for count scoping
    const countScope = { isDeleted: false, ...(isAdminUser ? {} : { $and: [scope] }) };

    // Fetch tickets and counts in parallel
    const [rawTickets, totalCount, openCount, closedCount] = await Promise.all([
      SupportTicket.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      SupportTicket.countDocuments(countScope),
      SupportTicket.countDocuments({ ...countScope, status: 'open' }),
      SupportTicket.countDocuments({ ...countScope, status: 'closed' })
    ]);

    const tickets = await enrichTicketsWithPictures(rawTickets);

    res.json({
      success: true,
      data: tickets,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: totalCount,
        totalPages: Math.ceil(totalCount / limitNum) || 1
      },
      counts: {
        total: totalCount,
        open: openCount,
        closed: closedCount
      }
    });
  } catch (error) {
    console.error('[getTickets Error]:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve tickets', error: error.message });
  }
};

/**
 * GET /api/tickets/:id
 */
const getTicketById = async (req, res) => {
  try {
    const access = await loadAccessibleTicket(req, res);
    if (!access) return;
    const { ticket } = access;

    const ticketObj = typeof ticket.toObject === 'function' ? ticket.toObject() : ticket;
    const [enrichedTicket] = await enrichTicketsWithPictures([ticketObj]);

    res.json({ success: true, data: enrichedTicket });
  } catch (error) {
    console.error('[getTicketById Error]:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve ticket', error: error.message });
  }
};

/**
 * POST /api/tickets
 * Create a new support ticket
 */
const createTicket = async (req, res) => {
  try {
    const {
      subject,
      moduleId,
      moduleName,
      department,
      description,
      priority = 'medium',
      requester,
      ccRecipients = [],
      attachments = []
    } = req.body;

    if (!subject || !subject.trim()) {
      return res.status(400).json({ success: false, message: 'Subject is required' });
    }

    if (!description || !description.trim()) {
      return res.status(400).json({ success: false, message: 'Description is required' });
    }

    // Requester is always the logged-in user (identified by userID), never client-supplied
    const caller = await getCaller(req);
    if (!caller.userID && !caller.email) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    const effectiveRequester = {
      name: caller.name || requester?.name || 'Support User',
      email: caller.email,
      userID: caller.userID,
      role: requester?.role || 'User',
      avatarColor: requester?.avatarColor || '#ec5137'
    };

    // 1. Resolve user storage folder (e.g. 'FLIPI0001')
    const userFolder = await resolveUserFolder(
      effectiveRequester.email,
      effectiveRequester.userID
    );

    // 2. Generate unique ticket code
    const ticketCode = `TICK-${Math.floor(1000 + Math.random() * 9000)}`;

    // 3. Process and write attachments into Backend/storage/<userFolder>/tickets/
    const processedAttachments = processTicketAttachments(userFolder, attachments, ticketCode);

    const newTicket = new SupportTicket({
      id: ticketCode,
      subject: subject.trim(),
      moduleId: moduleId || 'others',
      moduleName: moduleName || department || 'General',
      department: department || moduleName || 'Support',
      priority,
      status: 'open',
      requester: effectiveRequester,
      ccRecipients: Array.isArray(ccRecipients) ? ccRecipients : [],
      description: description.trim(),
      attachments: processedAttachments,
      messages: [
        {
          sender: 'user',
          authorName: effectiveRequester.name,
          authorEmail: effectiveRequester.email,
          authorUserID: effectiveRequester.userID,
          content: description.trim(),
          attachments: processedAttachments,
          createdAt: new Date()
        }
      ]
    });

    const savedTicket = await newTicket.save();
    res.status(201).json({ success: true, data: savedTicket, message: 'Ticket raised successfully' });
  } catch (error) {
    console.error('[createTicket Error]:', error);
    res.status(500).json({ success: false, message: 'Failed to raise ticket', error: error.message });
  }
};

/**
 * PATCH /api/tickets/:id/status
 * Update status ('open' or 'closed')
 */
const updateTicketStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status || !['open', 'closed'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be either "open" or "closed"' });
    }

    const access = await loadAccessibleTicket(req, res);
    if (!access) return;
    const { ticket } = access;

    ticket.status = status;
    await ticket.save();

    res.json({ success: true, data: ticket, message: `Ticket status updated to ${status}` });
  } catch (error) {
    console.error('[updateTicketStatus Error]:', error);
    res.status(500).json({ success: false, message: 'Failed to update ticket status', error: error.message });
  }
};

/**
 * POST /api/tickets/:id/messages
 * Add a message/reply to conversation
 */
const addTicketMessage = async (req, res) => {
  try {
    const { id } = req.params;
    const { 
      content, 
      message,
      sender = 'user', 
      senderRole,
      authorName, 
      senderName,
      authorEmail, 
      senderEmail,
      attachments = [] 
    } = req.body;

    const messageContent = (content || message || '').trim();
    if (!messageContent && (!Array.isArray(attachments) || attachments.length === 0)) {
      return res.status(400).json({ success: false, message: 'Message content or attachment is required' });
    }

    const access = await loadAccessibleTicket(req, res);
    if (!access) return;
    const { ticket, isAdmin, caller } = access;

    // Resolve user storage folder for ticket requester
    const userFolder = await resolveUserFolder(
      ticket.requester?.email,
      ticket.requester?.userID || req.headers['x-user-id']
    );

    // Save attachments to Backend/storage/<userFolder>/tickets/
    const processedAttachments = processTicketAttachments(userFolder, attachments, ticket.id);

    // Only a verified admin session may post as admin; users always post as themselves
    const requestedSender = String(senderRole || sender || 'user').toLowerCase();
    const effectiveSender = isAdmin && ['admin', 'agent', 'staff'].includes(requestedSender) ? requestedSender : 'user';
    const isUserSender = effectiveSender === 'user';
    const effectiveAuthorName = isUserSender
      ? (caller.name || ticket.requester?.name)
      : (authorName || senderName || 'Support Admin');
    const effectiveAuthorEmail = isUserSender
      ? (caller.email || ticket.requester?.email)
      : (authorEmail || senderEmail || 'admin@flipibook.com');

    const newMessage = {
      sender: effectiveSender,
      authorName: effectiveAuthorName,
      authorEmail: effectiveAuthorEmail,
      authorUserID: isUserSender ? (caller.userID || ticket.requester?.userID || '') : '',
      content: messageContent,
      attachments: processedAttachments,
      createdAt: new Date()
    };

    ticket.messages.push(newMessage);
    await ticket.save();

    const isAdminSender = ['admin', 'agent', 'staff'].includes(String(effectiveSender).toLowerCase());
    if (isAdminSender && ticket.requester?.email) {
      notifyTicketReply({
        recipientEmail: ticket.requester.email,
        actorEmail: effectiveAuthorEmail,
        actorName: effectiveAuthorName,
        ticketId: ticket.id,
        ticketSubject: ticket.subject,
        messagePreview: messageContent,
        senderRole: 'admin'
      }).catch(() => {});
    }

    res.status(201).json({ success: true, data: ticket, message: 'Reply posted successfully' });
  } catch (error) {
    console.error('[addTicketMessage Error]:', error);
    res.status(500).json({ success: false, message: 'Failed to post message', error: error.message });
  }
};

/**
 * DELETE /api/tickets/:id
 * Delete / Withdraw ticket and remove all attached files from physical storage
 */
const cancelTicket = async (req, res) => {
  try {
    const { id } = req.params;

    const access = await loadAccessibleTicket(req, res);
    if (!access) return;
    const { ticket } = access;

    // 1. Resolve user storage folder and remove all attachment files from disk
    const userFolder = await resolveUserFolder(
      ticket.requester?.email,
      ticket.requester?.userID || req.headers['x-user-id']
    );
    const deletedFiles = deleteTicketAttachments(userFolder, ticket);

    // 2. Mark ticket as deleted and clear attachment references
    ticket.isDeleted = true;
    ticket.attachments = [];
    if (Array.isArray(ticket.messages)) {
      ticket.messages.forEach(m => {
        m.attachments = [];
      });
    }
    await ticket.save();

    res.json({ 
      success: true, 
      message: `Ticket #${ticket.id} and its attachments deleted successfully`,
      deletedAttachmentsCount: deletedFiles.length
    });
  } catch (error) {
    console.error('[cancelTicket Error]:', error);
    res.status(500).json({ success: false, message: 'Failed to delete ticket', error: error.message });
  }
};

module.exports = {
  getTickets,
  getTicketById,
  createTicket,
  updateTicketStatus,
  addTicketMessage,
  cancelTicket
};
