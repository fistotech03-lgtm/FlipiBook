const Notification = require('../../../../shared/models/Notification');
const Profile = require('../../../../shared/models/Profile');
const { emitToUser } = require('../socket/socketManager');

const resolveUserEmail = (req) => {
  const raw = req.user?.emailId || req.user?.email || '';
  return String(raw).trim().toLowerCase();
};

/**
 * GET /api/notifications
 * Fetch notifications and unread count for the logged-in user.
 */
exports.getNotifications = async (req, res) => {
  try {
    const recipientEmail = resolveUserEmail(req);
    if (!recipientEmail) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required'
      });
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);

    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ recipientEmail })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
      Notification.countDocuments({ recipientEmail, isRead: false })
    ]);

    return res.status(200).json({
      success: true,
      notifications,
      unreadCount
    });
  } catch (error) {
    console.error('[Notification Controller] getNotifications error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch notifications'
    });
  }
};

/**
 * PATCH /api/notifications/:id/read
 * Mark a single notification as read.
 */
exports.markAsRead = async (req, res) => {
  try {
    const recipientEmail = resolveUserEmail(req);
    const { id } = req.params;
    if (!recipientEmail) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    if (!id) {
      return res.status(400).json({ success: false, message: 'Missing notification id' });
    }

    await Notification.updateOne(
      { _id: id, recipientEmail },
      { $set: { isRead: true } }
    );

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('[Notification Controller] markAsRead error:', error);
    return res.status(500).json({ success: false, message: 'Failed to mark notification as read' });
  }
};

/**
 * PATCH /api/notifications/read-all
 * Mark all notifications for the user as read.
 */
exports.markAllAsRead = async (req, res) => {
  try {
    const recipientEmail = resolveUserEmail(req);
    if (!recipientEmail) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    await Notification.updateMany(
      { recipientEmail, isRead: false },
      { $set: { isRead: true } }
    );

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('[Notification Controller] markAllAsRead error:', error);
    return res.status(500).json({ success: false, message: 'Failed to mark all notifications as read' });
  }
};

/**
 * POST /api/notifications/internal/book-published
 * Triggered when a creator publishes a flipbook. Notifies all followers of that creator.
 */
exports.createBookPublishedNotifications = async (req, res) => {
  try {
    const { creatorEmail, creatorName, creatorPicture, bookId, bookTitle, bookUrl } = req.body || {};
    const normalizedCreator = String(creatorEmail || '').trim().toLowerCase();
    if (!normalizedCreator) {
      return res.status(400).json({ success: false, message: 'Missing creatorEmail' });
    }

    const creatorProfile = await Profile.findOne({ emailId: normalizedCreator })
      .select('followers name displayName picture')
      .lean();

    const followers = Array.isArray(creatorProfile?.followers)
      ? creatorProfile.followers
          .map((e) => String(e || '').trim().toLowerCase())
          .filter((e) => e && e !== normalizedCreator)
      : [];

    if (followers.length === 0) {
      return res.status(200).json({ success: true, count: 0 });
    }

    const uniqueFollowers = Array.from(new Set(followers));
    const displayName =
      creatorName ||
      creatorProfile?.displayName ||
      creatorProfile?.name ||
      normalizedCreator.split('@')[0];
    const avatar = creatorPicture || creatorProfile?.picture || null;
    const cleanTitle = String(bookTitle || 'a new flipbook').trim();

    const docs = uniqueFollowers.map((recipientEmail) => ({
      recipientEmail,
      actorEmail: normalizedCreator,
      actorName: displayName,
      actorPicture: avatar,
      type: 'book_published',
      title: `${displayName} published a new flipbook`,
      detail: `"${cleanTitle}"`,
      bookId: String(bookId || ''),
      bookTitle: cleanTitle,
      bookUrl: String(bookUrl || ''),
      isRead: false
    }));

    const inserted = await Notification.insertMany(docs, { ordered: false });
    for (const doc of inserted) {
      emitToUser(doc.recipientEmail, 'notification:new', doc);
    }

    return res.status(200).json({ success: true, count: inserted.length });
  } catch (error) {
    console.error('[Notification Controller] createBookPublishedNotifications error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create publish notifications' });
  }
};

/**
 * POST /api/notifications/internal/new-follower
 * Triggered when a user follows a creator. Notifies the target creator.
 */
exports.createNewFollowerNotification = async (req, res) => {
  try {
    const { followerEmail, followerName, followerPicture, targetEmail } = req.body || {};
    const normalizedFollower = String(followerEmail || '').trim().toLowerCase();
    const normalizedTarget = String(targetEmail || '').trim().toLowerCase();

    if (!normalizedFollower || !normalizedTarget) {
      return res.status(400).json({ success: false, message: 'Missing followerEmail or targetEmail' });
    }
    if (normalizedFollower === normalizedTarget) {
      return res.status(200).json({ success: true, skipped: true });
    }

    let displayName = followerName;
    let avatar = followerPicture || null;

    if (!displayName || !avatar) {
      const followerProfile = await Profile.findOne({ emailId: normalizedFollower })
        .select('name displayName picture')
        .lean();
      if (!displayName) {
        displayName =
          followerProfile?.displayName ||
          followerProfile?.name ||
          normalizedFollower.split('@')[0];
      }
      if (!avatar) {
        avatar = followerProfile?.picture || null;
      }
    }

    const created = await Notification.create({
      recipientEmail: normalizedTarget,
      actorEmail: normalizedFollower,
      actorName: displayName,
      actorPicture: avatar,
      type: 'new_follower',
      title: `${displayName} started following you`,
      detail: '',
      isRead: false
    });

    emitToUser(normalizedTarget, 'notification:new', created);

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('[Notification Controller] createNewFollowerNotification error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create follower notification' });
  }
};

/**
 * POST /api/notifications/internal/book-review
 * Triggered when another user submits a review/rating on a shared flipbook. Notifies the book owner.
 */
exports.createBookReviewNotification = async (req, res) => {
  try {
    const {
      ownerEmail,
      reviewerEmail,
      reviewerName,
      reviewerPicture,
      bookId,
      bookTitle,
      bookUrl,
      ratingValue,
      review
    } = req.body || {};

    const normalizedOwner = String(ownerEmail || '').trim().toLowerCase();
    const normalizedReviewer = String(reviewerEmail || '').trim().toLowerCase();

    if (!normalizedOwner) {
      return res.status(400).json({ success: false, message: 'Missing ownerEmail' });
    }
    if (normalizedReviewer && normalizedReviewer === normalizedOwner) {
      return res.status(200).json({ success: true, skipped: true });
    }

    let displayName = String(reviewerName || '').trim();
    let avatar = reviewerPicture || null;

    if ((!displayName || !avatar) && normalizedReviewer) {
      const reviewerProfile = await Profile.findOne({ emailId: normalizedReviewer })
        .select('name displayName picture')
        .lean();
      if (!displayName) {
        displayName =
          reviewerProfile?.displayName ||
          reviewerProfile?.name ||
          normalizedReviewer.split('@')[0];
      }
      if (!avatar) {
        avatar = reviewerProfile?.picture || null;
      }
    }

    if (!displayName) {
      displayName = normalizedReviewer ? normalizedReviewer.split('@')[0] : 'A reader';
    }

    const cleanTitle = String(bookTitle || 'your flipbook').trim();
    const stars = Number(ratingValue);
    const starLabel = Number.isFinite(stars) && stars > 0 ? ` (${stars}★)` : '';
    const cleanReview = String(review || '').trim();
    const detail = cleanReview.length > 140 ? `${cleanReview.slice(0, 137)}...` : cleanReview;

    const created = await Notification.create({
      recipientEmail: normalizedOwner,
      actorEmail: normalizedReviewer,
      actorName: displayName,
      actorPicture: avatar,
      type: 'book_review',
      title: `${displayName} reviewed "${cleanTitle}"${starLabel}`,
      detail,
      bookId: String(bookId || ''),
      bookTitle: cleanTitle,
      bookUrl: String(bookUrl || ''),
      isRead: false
    });

    emitToUser(normalizedOwner, 'notification:new', created);

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('[Notification Controller] createBookReviewNotification error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create review notification' });
  }
};

/**
 * POST /api/notifications/internal/lead-submitted
 * Triggered when a visitor submits a lead form on a shared flipbook. Notifies the book owner.
 */
exports.createLeadSubmittedNotification = async (req, res) => {
  try {
    const {
      ownerEmail,
      submitterEmail,
      submitterName,
      bookId,
      bookTitle,
      bookUrl
    } = req.body || {};

    const normalizedOwner = String(ownerEmail || '').trim().toLowerCase();
    const normalizedSubmitter = String(submitterEmail || '').trim().toLowerCase();

    if (!normalizedOwner) {
      return res.status(400).json({ success: false, message: 'Missing ownerEmail' });
    }
    if (normalizedSubmitter && normalizedSubmitter === normalizedOwner) {
      return res.status(200).json({ success: true, skipped: true });
    }

    const actorLabel =
      String(submitterName || '').trim() ||
      (normalizedSubmitter ? normalizedSubmitter : 'A visitor');
    const cleanTitle = String(bookTitle || 'your flipbook').trim();

    const created = await Notification.create({
      recipientEmail: normalizedOwner,
      actorEmail: normalizedSubmitter,
      actorName: actorLabel,
      actorPicture: null,
      type: 'lead_submitted',
      title: `New lead submitted on "${cleanTitle}"`,
      detail: `${actorLabel} submitted your lead form`,
      bookId: String(bookId || ''),
      bookTitle: cleanTitle,
      bookUrl: String(bookUrl || ''),
      isRead: false
    });

    emitToUser(normalizedOwner, 'notification:new', created);

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('[Notification Controller] createLeadSubmittedNotification error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create lead notification' });
  }
};

/**
 * POST /api/notifications/internal/forum-reply
 * Triggered when an Admin or Post Author replies on a Forum discussion.
 */
exports.createForumReplyNotification = async (req, res) => {
  try {
    const {
      recipientEmail,
      actorEmail,
      actorName,
      postId,
      postTitle,
      messagePreview,
      senderRole
    } = req.body || {};

    const normalizedRecipient = String(recipientEmail || '').trim().toLowerCase();
    const normalizedActor = String(actorEmail || '').trim().toLowerCase();
    if (!normalizedRecipient) {
      return res.status(400).json({ success: false, message: 'Missing recipientEmail' });
    }
    if (normalizedRecipient === normalizedActor) {
      return res.status(200).json({ success: true, skipped: true });
    }

    const displayName = String(actorName || '').trim() || (senderRole === 'admin' ? 'FlipiBook Support' : 'Post Author');
    const cleanTitle = String(postTitle || 'your forum post').trim();
    const preview = String(messagePreview || '').trim().slice(0, 140);

    const created = await Notification.create({
      recipientEmail: normalizedRecipient,
      actorEmail: normalizedActor,
      actorName: displayName,
      actorPicture: null,
      type: 'forum_reply',
      title: senderRole === 'admin'
        ? `${displayName} replied to "${cleanTitle}"`
        : `${displayName} followed up on "${cleanTitle}"`,
      detail: preview || 'View the latest reply in the forum thread',
      bookId: String(postId || ''),
      bookTitle: cleanTitle,
      bookUrl: `/forum?post=${encodeURIComponent(String(postId || ''))}`,
      isRead: false
    });

    emitToUser(normalizedRecipient, 'notification:new', created);

    return res.status(200).json({ success: true, notification: created });
  } catch (error) {
    console.error('[Notification Controller] createForumReplyNotification error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create forum reply notification' });
  }
};

/**
 * POST /api/notifications/internal/ticket-reply
 * Triggered when Support Admin replies on a Support Ticket.
 */
exports.createTicketReplyNotification = async (req, res) => {
  try {
    const {
      recipientEmail,
      actorEmail,
      actorName,
      ticketId,
      ticketSubject,
      messagePreview,
      senderRole
    } = req.body || {};

    const normalizedRecipient = String(recipientEmail || '').trim().toLowerCase();
    const normalizedActor = String(actorEmail || '').trim().toLowerCase();
    if (!normalizedRecipient) {
      return res.status(400).json({ success: false, message: 'Missing recipientEmail' });
    }
    if (normalizedRecipient === normalizedActor) {
      return res.status(200).json({ success: true, skipped: true });
    }

    const displayName = String(actorName || '').trim() || (senderRole === 'admin' ? 'FlipiBook Support' : 'Ticket Requester');
    const cleanSubject = String(ticketSubject || `Ticket #${ticketId || ''}`).trim();
    const preview = String(messagePreview || '').trim().slice(0, 140);

    const created = await Notification.create({
      recipientEmail: normalizedRecipient,
      actorEmail: normalizedActor,
      actorName: displayName,
      actorPicture: null,
      type: 'ticket_reply',
      title: senderRole === 'admin'
        ? `${displayName} replied to Ticket #${ticketId || ''}: "${cleanSubject}"`
        : `${displayName} updated Ticket #${ticketId || ''}: "${cleanSubject}"`,
      detail: preview || 'View the latest reply in your support ticket',
      bookId: String(ticketId || ''),
      bookTitle: cleanSubject,
      bookUrl: `/settings/tickets/${encodeURIComponent(String(ticketId || ''))}`,
      isRead: false
    });

    emitToUser(normalizedRecipient, 'notification:new', created);

    return res.status(200).json({ success: true, notification: created });
  } catch (error) {
    console.error('[Notification Controller] createTicketReplyNotification error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create ticket reply notification' });
  }
};
