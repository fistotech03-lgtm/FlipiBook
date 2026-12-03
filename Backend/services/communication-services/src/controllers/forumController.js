const ForumPost = require('../../../../shared/models/ForumPost');
const { FORUM_MODULES } = require('../constants/forumConstants');
const { notifyForumReply } = require('../utils/forumNotificationHelper');
const crypto = require('crypto');
const nanoid = (n = 8) => crypto.randomBytes(Math.ceil(n/2)).toString('hex').slice(0, n);
const mongoose = require('mongoose');

let User = require('../../../../shared/models/User');

const enrichForumPostsWithPictures = async (posts = []) => {
  if (!Array.isArray(posts) || posts.length === 0) return posts;
  const emailSet = new Set();
  posts.forEach((p) => {
    if (p?.author?.email) emailSet.add(String(p.author.email).trim().toLowerCase());
    if (Array.isArray(p?.messages)) {
      p.messages.forEach((m) => {
        if (m?.author?.email) emailSet.add(String(m.author.email).trim().toLowerCase());
      });
    }
    if (Array.isArray(p?.comments)) {
      p.comments.forEach((c) => {
        if (c?.author?.email) emailSet.add(String(c.author.email).trim().toLowerCase());
      });
    }
  });

  const emails = Array.from(emailSet).filter(Boolean);
  if (emails.length === 0) return posts;

  try {
    const users = await User.find({
      $or: [{ emailId: { $in: emails } }, { email: { $in: emails } }]
    }).select('email emailId picture').lean();

    const picMap = new Map();
    users.forEach((u) => {
      if (!u?.picture) return;
      if (u.emailId) picMap.set(String(u.emailId).trim().toLowerCase(), u.picture);
      if (u.email) picMap.set(String(u.email).trim().toLowerCase(), u.picture);
    });

    return posts.map((p) => {
      const aEmail = p?.author?.email ? String(p.author.email).trim().toLowerCase() : '';
      const aPic = p?.author?.picture || (aEmail ? picMap.get(aEmail) : null) || null;
      return {
        ...p,
        author: p.author ? { ...p.author, picture: aPic } : p.author,
        messages: Array.isArray(p.messages)
          ? p.messages.map((m) => {
              const mEmail = m?.author?.email ? String(m.author.email).trim().toLowerCase() : '';
              const mPic = m?.author?.picture || (mEmail ? picMap.get(mEmail) : null) || null;
              return m?.author ? { ...m, author: { ...m.author, picture: mPic } } : m;
            })
          : p.messages,
        comments: Array.isArray(p.comments)
          ? p.comments.map((c) => {
              const cEmail = c?.author?.email ? String(c.author.email).trim().toLowerCase() : '';
              const cPic = c?.author?.picture || (cEmail ? picMap.get(cEmail) : null) || null;
              return c?.author ? { ...c, author: { ...c.author, picture: cPic } } : c;
            })
          : p.comments
      };
    });
  } catch (err) {
    console.warn('[ForumController] Failed to enrich author pictures:', err.message);
    return posts;
  }
};

// Helper to check if given email is an admin
const isUserAdmin = async (email) => {
  if (!email) return false;
  try {
    const cleanEmail = email.trim().toLowerCase();
    const user = await User.findOne({ $or: [{ emailId: cleanEmail }, { email: cleanEmail }] });
    return user && (user.role === 'admin' || user.isAdmin === true);
  } catch (err) {
    console.error('[isUserAdmin Error]:', err);
    return false;
  }
};

// Helper to notify admin users (non-blocking) when a post is created or author replies
const notifyAdminsOnForumActivity = async ({ actorEmail, actorName, postId, postTitle, messagePreview }) => {
  try {
    const admins = await User.find({ $or: [{ role: 'admin' }, { isAdmin: true }] })
      .select('emailId email')
      .limit(10)
      .lean();
    const adminEmails = Array.from(
      new Set(
        admins
          .map((a) => String(a.emailId || a.email || '').trim().toLowerCase())
          .filter((e) => e && e !== String(actorEmail || '').trim().toLowerCase())
      )
    );
    for (const recipientEmail of adminEmails) {
      notifyForumReply({
        recipientEmail,
        actorEmail,
        actorName,
        postId,
        postTitle,
        messagePreview,
        senderRole: 'author'
      });
    }
  } catch (err) {
    console.warn('[notifyAdminsOnForumActivity Error]:', err.message);
  }
};

/**
 * 1. Get all forum posts with filtering, search & sorting
 * Query params:
 *   - area: 'all' | 'modules' | 'my_posts'
 *   - moduleId: e.g. 'my-flipbooks'
 *   - status: 'all' | 'unanswered' | 'answered' | 'under_review' | etc.
 *   - postType: 'all' | 'question' | 'suggestion'
 *   - search: string
 *   - sort: 'newest' | 'updated' | 'popular'
 *   - userEmail: string (optional, for my_posts or tracking interactions)
 */
const getForumPosts = async (req, res) => {
  try {
    const {
      area = 'all',
      moduleId,
      status = 'all',
      postType = 'all',
      search = '',
      sort = 'newest',
      userEmail = ''
    } = req.query;

    const resolvedUserEmail = (userEmail || req.headers['x-user-email'] || '').trim();
    const cleanEmail = resolvedUserEmail.toLowerCase();
    const escapeRegex = (val) => val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const emailRegex = cleanEmail ? new RegExp(`^${escapeRegex(cleanEmail)}$`, 'i') : null;

    const filter = {};

    // Filter by module if area === 'modules' or moduleId specified
    if (moduleId && moduleId !== 'all') {
      filter.moduleId = moduleId;
    }

    // Filter by user's own posts if area === 'my_posts' or status === 'my_posts'
    if (area === 'my_posts' || status === 'my_posts') {
      if (emailRegex) {
        filter['author.email'] = emailRegex;
      } else {
        filter._id = null;
      }
    }

    // Filter by saved/bookmarked posts if area === 'favourites' or area === 'saved'
    if (area === 'favourites' || area === 'saved') {
      if (emailRegex) {
        filter.savedBy = emailRegex;
      } else {
        filter._id = null;
      }
    }

    // Filter by Status
    if (status && status !== 'all' && status !== 'my_posts') {
      if (status === 'unanswered') {
        filter.status = { $in: ['awaiting_admin', 'under_review'] };
      } else if (status === 'answered') {
        filter.status = { $in: ['answered', 'implemented'] };
      } else {
        filter.status = status;
      }
    }

    // Filter by post type
    if (postType && postType !== 'all') {
      filter.postType = postType;
    }

    // Filter by search keyword
    if (search && search.trim()) {
      const q = search.trim();
      filter.$or = [
        { title: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } },
        { moduleName: { $regex: q, $options: 'i' } },
        { 'author.name': { $regex: q, $options: 'i' } }
      ];
    }

    // Sorting
    let sortOptions = { isPinned: -1 };
    if (sort === 'updated') {
      sortOptions.updatedAt = -1;
    } else if (sort === 'popular') {
      // Sort by sameQuestion count / views
      sortOptions.viewsCount = -1;
      sortOptions.createdAt = -1;
    } else {
      // Default newest
      sortOptions.createdAt = -1;
    }

    const rawPosts = await ForumPost.find(filter)
      .sort(sortOptions)
      .lean();
    const posts = await enrichForumPostsWithPictures(rawPosts);

    // Module stats for summary cards & sidebar badges
    const allMeta = await ForumPost.find(
      {},
      'moduleId status author.email savedBy messages comments adminReply authorFollowUps'
    ).lean();
    const totalCount = allMeta.length;
    const unansweredCount = allMeta.filter(
      (p) => p.status === 'awaiting_admin' || p.status === 'under_review'
    ).length;

    let repliesCount = 0;
    const contributorEmails = new Set();
    allMeta.forEach((p) => {
      if (p.author?.email) {
        contributorEmails.add(String(p.author.email).trim().toLowerCase());
      }
      if (Array.isArray(p.messages) && p.messages.length > 0) {
        repliesCount += p.messages.length;
        p.messages.forEach((m) => {
          if (m.author?.email) contributorEmails.add(String(m.author.email).trim().toLowerCase());
        });
      } else {
        if (p.adminReply && p.adminReply.content) {
          repliesCount += 1;
          if (p.adminReply.author?.email) contributorEmails.add(String(p.adminReply.author.email).trim().toLowerCase());
        }
        if (Array.isArray(p.comments)) {
          repliesCount += p.comments.length;
          p.comments.forEach((c) => {
            if (c.author?.email) contributorEmails.add(String(c.author.email).trim().toLowerCase());
          });
        }
        if (Array.isArray(p.authorFollowUps)) {
          p.authorFollowUps.forEach((fu) => {
            repliesCount += 1;
            if (fu.author?.email) contributorEmails.add(String(fu.author.email).trim().toLowerCase());
            if (fu.adminReply && fu.adminReply.content) {
              repliesCount += 1;
              if (fu.adminReply.author?.email) contributorEmails.add(String(fu.adminReply.author.email).trim().toLowerCase());
            }
          });
        }
      }
    });

    let membersCount = 0;
    try {
      membersCount = await User.countDocuments({});
    } catch (_) {
      membersCount = contributorEmails.size;
    }

    const counts = {
      all: totalCount,
      myPostsCount: cleanEmail
        ? allMeta.filter((p) => (p.author?.email || '').trim().toLowerCase() === cleanEmail).length
        : 0,
      savedCount: cleanEmail
        ? allMeta.filter(
            (p) =>
              Array.isArray(p.savedBy) &&
              p.savedBy.some((e) => (e || '').trim().toLowerCase() === cleanEmail)
          ).length
        : 0
    };
    FORUM_MODULES.forEach((m) => {
      counts[m.id] = allMeta.filter((p) => p.moduleId === m.id).length;
    });

    res.json({
      success: true,
      count: posts.length,
      stats: {
        total: totalCount,
        unanswered: unansweredCount,
        membersCount,
        discussionsCount: totalCount,
        repliesCount,
        contributorsCount: contributorEmails.size
      },
      counts,
      posts
    });
  } catch (error) {
    console.error('[ForumController - getForumPosts] Error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch forum posts', error: error.message });
  }
};

/**
 * 2. Get a single post by ID (and increment view count)
 */
const getPostById = async (req, res) => {
  try {
    const { id } = req.params;
    const isPoll = req.query.poll === '1' || req.query.poll === 'true';
    const viewerEmail = String(req.headers['x-user-email'] || req.query.userEmail || '').trim().toLowerCase();

    let post = null;
    if (isPoll) {
      post = await ForumPost.findOne({ id });
    } else if (viewerEmail) {
      post = await ForumPost.findOneAndUpdate(
        { id, viewedBy: { $ne: viewerEmail } },
        { $inc: { viewsCount: 1 }, $addToSet: { viewedBy: viewerEmail } },
        { new: true }
      );
      if (!post) {
        post = await ForumPost.findOne({ id });
      }
    } else {
      post = await ForumPost.findOneAndUpdate(
        { id },
        { $inc: { viewsCount: 1 } },
        { new: true }
      );
    }

    if (!post) {
      return res.status(404).json({ success: false, message: 'Discussion post not found' });
    }

    const postObj = typeof post.toObject === 'function' ? post.toObject() : post;
    const [enrichedPost] = await enrichForumPostsWithPictures([postObj]);

    res.json({ success: true, post: enrichedPost });
  } catch (error) {
    console.error('[ForumController - getPostById] Error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch post', error: error.message });
  }
};

/**
 * 3. Create a new Forum discussion / suggestion
 */
const createForumPost = async (req, res) => {
  try {
    const {
      moduleId,
      moduleName,
      postType = 'question',
      title,
      description,
      author
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Title is required' });
    }
    if (!description || !description.trim()) {
      return res.status(400).json({ success: false, message: 'Description is required' });
    }
    if (!moduleId) {
      return res.status(400).json({ success: false, message: 'Module ID is required' });
    }

    const resolvedModule = FORUM_MODULES.find(m => m.id === moduleId);
    const resolvedModuleName = moduleName || resolvedModule?.name || 'General';

    const authorData = {
      name: author?.name || author?.email?.split('@')[0] || 'Community Member',
      email: author?.email || req.user?.email || 'anonymous@flipibook.com',
      initials: author?.initials || (author?.name ? author.name.slice(0, 2).toUpperCase() : 'U'),
      avatarColor: author?.avatarColor || author?.avatarBgColor || '#ec5137',
      role: author?.role || 'User',
      isAdmin: Boolean(author?.isAdmin)
    };

    const initialStatus = postType === 'suggestion' ? 'under_review' : 'awaiting_admin';

    const newPost = new ForumPost({
      moduleId,
      moduleName: resolvedModuleName,
      postType,
      status: initialStatus,
      title: title.trim(),
      description: description.trim(),
      author: authorData,
      sameQuestionUsers: authorData.email ? [authorData.email] : [],
      followedBy: authorData.email ? [authorData.email] : []
    });

    const savedPost = await newPost.save();

    notifyAdminsOnForumActivity({
      actorEmail: authorData.email,
      actorName: authorData.name,
      postId: savedPost.id,
      postTitle: savedPost.title,
      messagePreview: savedPost.description
    });

    res.status(201).json({
      success: true,
      message: postType === 'suggestion' 
        ? 'Suggestion submitted for review!' 
        : 'Question posted! Awaiting official reply.',
      post: savedPost
    });
  } catch (error) {
    console.error('[ForumController - createForumPost] Error:', error);
    res.status(500).json({ success: false, message: 'Failed to create post', error: error.message });
  }
};

/**
 * 4. Toggle "I have this question too" / Upvote
 */
const toggleSameQuestion = async (req, res) => {
  try {
    const { id } = req.params;
    const userEmail = (
      req.body.userEmail || 
      req.body.user?.email || 
      req.body.email || 
      (typeof req.body.user === 'string' ? req.body.user : null) ||
      req.headers['x-user-email']
    );

    if (!userEmail) {
      return res.status(400).json({ success: false, message: 'User email is required to vote' });
    }

    const post = await ForumPost.findOne({ id });
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    const existingUsers = post.sameQuestionUsers || [];
    const hasVoted = existingUsers.includes(userEmail);

    let updatedUsers;
    if (hasVoted) {
      updatedUsers = existingUsers.filter(e => e !== userEmail);
    } else {
      updatedUsers = [...existingUsers, userEmail];
    }

    post.sameQuestionUsers = updatedUsers;
    await post.save();

    res.json({
      success: true,
      voted: !hasVoted,
      count: post.sameQuestionUsers.length,
      sameQuestionUsers: post.sameQuestionUsers,
      message: !hasVoted ? 'Marked: "I have this question too!"' : 'Removed your vote'
    });
  } catch (error) {
    console.error('[ForumController - toggleSameQuestion] Error:', error);
    res.status(500).json({ success: false, message: 'Failed to toggle vote', error: error.message });
  }
};

/**
 * 4b. Toggle Save / Bookmark Discussion
 */
const toggleSavePost = async (req, res) => {
  try {
    const { id } = req.params;
    const rawUserEmail = (
      req.body.userEmail ||
      req.body.user?.email ||
      req.body.user?.emailId ||
      req.body.email ||
      (typeof req.body.user === 'string' ? req.body.user : null) ||
      req.headers['x-user-email']
    );

    const cleanEmail = (rawUserEmail || '').trim().toLowerCase();
    if (!cleanEmail) {
      return res.status(400).json({ success: false, message: 'User email is required to save discussion' });
    }

    const post = await ForumPost.findOne({ id });
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    const existingSaved = Array.isArray(post.savedBy) ? post.savedBy : [];
    const hasSaved = existingSaved.some((e) => (e || '').trim().toLowerCase() === cleanEmail);

    if (hasSaved) {
      post.savedBy = existingSaved.filter((e) => (e || '').trim().toLowerCase() !== cleanEmail);
    } else {
      post.savedBy = [...existingSaved, cleanEmail];
    }

    await post.save();

    res.json({
      success: true,
      saved: !hasSaved,
      savedBy: post.savedBy,
      post,
      message: !hasSaved ? 'Discussion saved!' : 'Removed from saved discussions'
    });
  } catch (error) {
    console.error('[ForumController - toggleSavePost] Error:', error);
    res.status(500).json({ success: false, message: 'Failed to toggle save', error: error.message });
  }
};

/**
 * 5. Add Community User Comment
 */
const addUserComment = async (req, res) => {
  try {
    const { id } = req.params;
    const { content, author } = req.body;

    if (!content || !String(content).trim()) {
      return res.status(400).json({ success: false, message: 'Reply content cannot be empty' });
    }

    const callerEmail = String(req.user?.emailId || req.user?.email || '').trim().toLowerCase();
    if (!callerEmail) {
      return res.status(401).json({ success: false, message: 'Authentication required to reply' });
    }

    const post = await ForumPost.findOne({ id });
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    if (post.isLocked) {
      return res.status(403).json({ success: false, message: 'This discussion is locked' });
    }

    const postAuthorEmail = String(post.author?.email || '').trim().toLowerCase();
    const isOwner = Boolean(postAuthorEmail && callerEmail === postAuthorEmail);
    const callerIsAdmin = await isUserAdmin(callerEmail);

    if (!isOwner && !callerIsAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Only the post author or an admin can reply to this post.'
      });
    }

    const senderRole = callerIsAdmin ? 'admin' : 'author';
    const displayName = author?.name || (callerIsAdmin ? 'Flipibook Support' : post.author?.name) || 'User';
    const authorData = {
      name: displayName,
      email: callerEmail,
      initials: author?.initials || displayName.slice(0, 2).toUpperCase(),
      avatarColor: callerIsAdmin ? '#2563eb' : (author?.avatarColor || post.author?.avatarColor || '#ec5137'),
      role: callerIsAdmin ? 'Official Reply' : 'Author',
      isAdmin: callerIsAdmin
    };

    const trimmedContent = String(content).trim();
    const newMessage = {
      id: `msg-${nanoid(8)}`,
      senderRole,
      author: authorData,
      content: trimmedContent,
      createdAt: new Date()
    };

    post.messages = Array.isArray(post.messages) ? post.messages : [];
    post.messages.push(newMessage);
    post.status = callerIsAdmin ? 'answered' : 'awaiting_admin';
    await post.save();

    if (callerIsAdmin && postAuthorEmail) {
      notifyForumReply({
        recipientEmail: postAuthorEmail,
        actorEmail: callerEmail,
        actorName: displayName,
        postId: post.id,
        postTitle: post.title,
        messagePreview: trimmedContent,
        senderRole: 'admin'
      });
    } else if (!callerIsAdmin) {
      notifyAdminsOnForumActivity({
        actorEmail: callerEmail,
        actorName: displayName,
        postId: post.id,
        postTitle: post.title,
        messagePreview: trimmedContent
      });
    }

    res.status(201).json({
      success: true,
      message: 'Reply added successfully',
      comment: newMessage,
      messages: post.messages,
      comments: post.comments,
      post
    });
  } catch (error) {
    console.error('[ForumController - addUserComment] Error:', error);
    res.status(500).json({ success: false, message: 'Failed to add reply', error: error.message });
  }
};

/**
 * 6. Author Follow-Up Question
 */
const addAuthorFollowUp = async (req, res) => {
  try {
    const { id } = req.params;
    const { question, author } = req.body;

    if (!question || !String(question).trim()) {
      return res.status(400).json({ success: false, message: 'Follow-up question cannot be empty' });
    }

    const callerEmail = String(req.user?.emailId || req.user?.email || '').trim().toLowerCase();
    if (!callerEmail) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const post = await ForumPost.findOne({ id });
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    if (post.isLocked) {
      return res.status(403).json({ success: false, message: 'This discussion is locked' });
    }

    const postAuthorEmail = String(post.author?.email || '').trim().toLowerCase();
    const isOwner = Boolean(postAuthorEmail && callerEmail === postAuthorEmail);
    const callerIsAdmin = await isUserAdmin(callerEmail);
    if (!isOwner && !callerIsAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Only the post author or an admin can reply to this post.'
      });
    }

    const trimmedQuestion = String(question).trim();
    const displayName = author?.name || post.author?.name || 'Author';
    const authorData = {
      name: displayName,
      email: callerEmail,
      initials: author?.initials || post.author?.initials || displayName.slice(0, 2).toUpperCase(),
      avatarColor: author?.avatarColor || post.author?.avatarColor || '#ec5137',
      role: callerIsAdmin ? 'Official Reply' : 'Author',
      isAdmin: callerIsAdmin
    };

    const now = new Date();
    const newFollowUp = {
      id: `fu-${nanoid(8)}`,
      author: authorData,
      question: trimmedQuestion,
      createdAt: now,
      adminReply: null
    };

    post.authorFollowUps.push(newFollowUp);
    post.messages = Array.isArray(post.messages) ? post.messages : [];
    post.messages.push({
      id: newFollowUp.id,
      senderRole: callerIsAdmin ? 'admin' : 'author',
      author: authorData,
      content: trimmedQuestion,
      createdAt: now
    });
    post.status = callerIsAdmin ? 'answered' : 'awaiting_admin';
    await post.save();

    res.status(201).json({
      success: true,
      message: 'Follow-up question submitted',
      followUp: newFollowUp,
      authorFollowUps: post.authorFollowUps,
      messages: post.messages,
      post
    });
  } catch (error) {
    console.error('[ForumController - addAuthorFollowUp] Error:', error);
    res.status(500).json({ success: false, message: 'Failed to add follow-up', error: error.message });
  }
};

/**
 * 7. Official Admin Reply & Status Change
 */
const addAdminReply = async (req, res) => {
  try {
    const { id } = req.params;
    const { content, status = 'answered', author } = req.body;

    if (!content || !content.trim()) {
      return res.status(400).json({ success: false, message: 'Admin reply content is required' });
    }

    const post = await ForumPost.findOne({ id });
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    // Check admin permissions if email is provided or if not in dev bypass
    const requesterEmail = author?.email || req.headers['x-user-email'];
    if (requesterEmail) {
      const user = await User.findOne({ emailId: requesterEmail.trim().toLowerCase() });
      if (user && user.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Forbidden: Admin access required to post official replies' });
      }
    }

    const adminAuthor = {
      name: author?.name || 'Flipibook Engineering',
      email: requesterEmail || author?.email || 'team@flipibook.com',
      initials: author?.initials || 'FE',
      avatarColor: author?.avatarColor || '#2563eb',
      role: author?.role || 'Official Reply',
      isAdmin: true
    };

    post.adminReply = {
      id: `admin-rep-${nanoid(8)}`,
      author: adminAuthor,
      content: content.trim(),
      createdAt: new Date(),
      updatedAt: new Date()
    };

    post.status = status;
    await post.save();

    res.json({
      success: true,
      message: 'Official reply and status updated',
      adminReply: post.adminReply,
      status: post.status,
      post
    });
  } catch (error) {
    console.error('[ForumController - addAdminReply] Error:', error);
    res.status(500).json({ success: false, message: 'Failed to submit admin reply', error: error.message });
  }
};

/**
 * 8. Admin Direct Reply to an Author Follow-Up
 */
const addAdminFollowUpReply = async (req, res) => {
  try {
    const { id, followUpId } = req.params;
    const { content, author } = req.body;

    if (!content || !content.trim()) {
      return res.status(400).json({ success: false, message: 'Reply content cannot be empty' });
    }

    const requesterEmail = author?.email || req.headers['x-user-email'];
    if (requesterEmail) {
      const user = await User.findOne({ emailId: requesterEmail.trim().toLowerCase() });
      if (user && user.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Forbidden: Admin access required to reply' });
      }
    }

    const post = await ForumPost.findOne({ id });
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    const followUp = post.authorFollowUps.find(f => f.id === followUpId);
    if (!followUp) {
      return res.status(404).json({ success: false, message: 'Follow-up question not found' });
    }

    const adminAuthor = {
      name: author?.name || 'Flipibook Engineering',
      email: requesterEmail || author?.email || 'team@flipibook.com',
      initials: author?.initials || 'FE',
      avatarColor: author?.avatarColor || '#2563eb',
      role: 'Official Reply',
      isAdmin: true
    };

    followUp.adminReply = {
      id: `admin-fu-rep-${nanoid(8)}`,
      author: adminAuthor,
      content: content.trim(),
      createdAt: new Date()
    };

    await post.save();

    res.json({
      success: true,
      message: 'Admin reply to follow-up added',
      authorFollowUps: post.authorFollowUps
    });
  } catch (error) {
    console.error('[ForumController - addAdminFollowUpReply] Error:', error);
    res.status(500).json({ success: false, message: 'Failed to reply to follow-up', error: error.message });
  }
};

/**
 * 9. Update Post Status (Admin control)
 */
const updatePostStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, userEmail } = req.body;

    const requesterEmail = userEmail || req.headers['x-user-email'];
    if (requesterEmail) {
      const user = await User.findOne({ emailId: requesterEmail.trim().toLowerCase() });
      if (user && user.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Forbidden: Admin access required' });
      }
    }

    const validStatuses = [
      'awaiting_admin',
      'answered',
      'under_review',
      'planned',
      'implemented',
      'declined'
    ];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: `Invalid status: ${status}` });
    }

    const post = await ForumPost.findOneAndUpdate(
      { id },
      { $set: { status } },
      { new: true }
    );

    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    res.json({ success: true, message: 'Post status updated', status: post.status, post });
  } catch (error) {
    console.error('[ForumController - updatePostStatus] Error:', error);
    res.status(500).json({ success: false, message: 'Failed to update status', error: error.message });
  }
};

/**
 * 10. Delete a Forum Post
 */
const deleteForumPost = async (req, res) => {
  try {
    const { id } = req.params;
    const requesterEmail = req.headers['x-user-email'] || req.query.userEmail;

    if (requesterEmail) {
      const user = await User.findOne({ emailId: requesterEmail.trim().toLowerCase() });
      const post = await ForumPost.findOne({ id });
      if (post && user && user.role !== 'admin' && post.author?.email !== requesterEmail.toLowerCase()) {
        return res.status(403).json({ success: false, message: 'Forbidden: Cannot delete other users posts' });
      }
    }

    const deleted = await ForumPost.findOneAndDelete({ id });

    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Post not found or already deleted' });
    }

    res.json({ success: true, message: 'Post deleted successfully', id });
  } catch (error) {
    console.error('[ForumController - deleteForumPost] Error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete post', error: error.message });
  }
};

/**
 * 11. Seed initial sample discussions if collection is empty
 */
const seedInitialForumPosts = async (req, res) => {
  try {
    const count = await ForumPost.countDocuments();
    if (count > 0) {
      return res.json({ success: true, message: `Forum already contains ${count} posts. Seed skipped.` });
    }

    const samplePosts = [
      {
        id: 'post-1',
        moduleId: 'my-flipbooks',
        moduleName: 'My Flipbooks',
        postType: 'question',
        status: 'answered',
        title: 'High-res PDF page takes more than 15 seconds to render first flip preview',
        description: 'When uploading a 60-page PDF containing high-resolution vector diagrams (around 45MB), the first-page rendering in the shelf preview takes prolonged time or sometimes shows the shimmer skeleton continuously. Is there an automatic downsampling preset for this case?',
        author: {
          name: 'Elena Rostova',
          initials: 'ER',
          email: 'elena@example.com',
          avatarColor: '#7c3aed',
          role: 'User'
        },
        sameQuestionUsers: ['user1@example.com', 'user2@example.com', 'user3@example.com'],
        followedBy: ['user1@example.com', 'elena@example.com'],
        adminReply: {
          id: 'admin-rep-1',
          author: {
            name: 'Flipibook Engineering',
            email: 'team@flipibook.com',
            initials: 'FE',
            role: 'Official Reply',
            isAdmin: true,
            avatarColor: '#2563eb'
          },
          content: "Currently, there isn't an automatic downsampling preset for preview rendering. You can try uploading the PDF in smaller resolution or we are working on adding this feature in the next release. We'll keep you posted once it's available."
        },
        comments: [
          {
            id: 'c-user-1',
            author: {
              name: 'John Smith',
              initials: 'JS',
              email: 'john@example.com',
              avatarColor: '#2563eb'
            },
            content: 'Facing the same issue with a 42MB file. Looking forward to the update!'
          }
        ]
      },
      {
        id: 'post-2',
        moduleId: '3d-editor',
        moduleName: '3D Editor',
        postType: 'suggestion',
        status: 'under_review',
        title: 'Support for ambient occlusion & normal map strength slider for 3D textures',
        description: 'It would be fantastic to have independent AO intensity and normal depth sliders inside the 3D material drawer so that glTF models look grounded in AR view without requiring Blender texture re-bakes.',
        author: {
          name: 'Marcus Vance',
          initials: 'MV',
          email: 'marcus@example.com',
          avatarColor: '#059669',
          role: 'Creator'
        },
        sameQuestionUsers: ['marcus@example.com', 'david@example.com'],
        followedBy: ['marcus@example.com'],
        comments: []
      },
      {
        id: 'post-3',
        moduleId: 'customised-editor',
        moduleName: 'Customised Editor',
        postType: 'question',
        status: 'awaiting_admin',
        title: 'Lead Form modal does not dismiss automatically after submission on iOS Safari',
        description: 'When viewers complete the lead generation form on an iPad using mobile Safari, the form shows the checkmark animation but remains overlaid on the book unless they tap outside the backdrop. Is there an auto-timeout parameter?',
        author: {
          name: 'Sarah Chen',
          initials: 'SC',
          email: 'sarah@example.com',
          avatarColor: '#ea580c',
          role: 'User'
        },
        sameQuestionUsers: ['sarah@example.com'],
        followedBy: ['sarah@example.com'],
        comments: []
      }
    ];

    await ForumPost.insertMany(samplePosts);
    res.json({ success: true, message: `Successfully seeded ${samplePosts.length} forum discussions!` });
  } catch (error) {
    console.error('[ForumController - seedInitialForumPosts] Error:', error);
    res.status(500).json({ success: false, message: 'Failed to seed posts', error: error.message });
  }
};

module.exports = {
  isUserAdmin,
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
};
