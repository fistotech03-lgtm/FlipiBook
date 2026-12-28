const mongoose = require('mongoose');
const CustomPlanRequest = require('../models/customPlanRequest');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * POST /api/payment/custom-plan-requests
 * Saves a custom plan inquiry submitted from the Pricing page modal.
 */
exports.submitCustomPlanRequest = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    const designCategory = String(body.designCategory || '').trim();
    const fullName = String(body.fullName || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const contactNumber = String(body.contactNumber || '').trim();
    const company = String(body.company || '').trim();
    const preferredPlan = String(body.preferredPlan || '').trim();
    const notes = String(body.notes || '').trim();
    const agreed = body.agreed === true;
    const customizations = Array.isArray(body.customizations)
      ? body.customizations
          .map((item) => String(item || '').trim())
          .filter(Boolean)
          .slice(0, 20)
      : [];

    if (!designCategory) {
      return res.status(400).json({ success: false, message: 'Please select a design category.' });
    }
    if (!fullName || fullName.length < 2) {
      return res.status(400).json({ success: false, message: 'Please enter your full name.' });
    }
    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    }
    const digitCount = contactNumber.replace(/\D/g, '').length;
    if (!contactNumber || digitCount < 7 || digitCount > 15) {
      return res.status(400).json({ success: false, message: 'Please enter a valid contact number.' });
    }
    if (!preferredPlan) {
      return res.status(400).json({ success: false, message: 'Please select a preferred base plan.' });
    }
    if (customizations.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please select at least one feature you would like to customize.'
      });
    }
    if (!agreed) {
      return res.status(400).json({
        success: false,
        message: 'Please agree to be contacted regarding your custom plan request.'
      });
    }

    const authUser = req.user || null;
    const rawObjId = authUser?.id || authUser?._id || null;
    const userObjectID =
      rawObjId && mongoose.Types.ObjectId.isValid(String(rawObjId))
        ? new mongoose.Types.ObjectId(String(rawObjId))
        : undefined;

    const doc = await CustomPlanRequest.create({
      ...(userObjectID ? { userObjectID } : {}),
      userID: authUser?.userID ? String(authUser.userID) : '',
      accountEmail: authUser?.emailId ? String(authUser.emailId).toLowerCase() : '',
      designCategory,
      fullName,
      email,
      contactNumber,
      company,
      preferredPlan,
      customizations,
      notes,
      agreed: true,
      clientIp: String(req.headers['x-client-ip'] || req.headers['x-real-ip'] || req.ip || '').slice(0, 64),
      userAgent: String(req.headers['user-agent'] || '').slice(0, 500)
    });

    return res.status(201).json({
      success: true,
      message: 'Custom plan request submitted successfully.',
      request: {
        requestId: doc.requestId,
        status: doc.status,
        preferredPlan: doc.preferredPlan,
        createdAt: doc.createdAt
      }
    });
  } catch (err) {
    console.error('[CustomPlanController] submitCustomPlanRequest error:', err);
    return res.status(500).json({
      success: false,
      message: 'Unable to submit your custom plan request right now. Please try again.'
    });
  }
};

/**
 * GET /api/payment/custom-plan-requests/my
 * Lists custom plan requests submitted by the authenticated user.
 */
exports.getMyCustomPlanRequests = async (req, res) => {
  try {
    const authUser = req.user || {};
    const conditions = [];
    if (authUser.id && mongoose.Types.ObjectId.isValid(String(authUser.id))) {
      conditions.push({ userObjectID: new mongoose.Types.ObjectId(String(authUser.id)) });
    }
    if (authUser.userID) {
      conditions.push({ userID: String(authUser.userID) });
    }
    if (authUser.emailId) {
      const cleanEmail = String(authUser.emailId).trim().toLowerCase();
      conditions.push({ accountEmail: cleanEmail });
      conditions.push({ email: cleanEmail });
    }

    if (conditions.length === 0) {
      return res.json({ success: true, requests: [] });
    }

    const requests = await CustomPlanRequest.find({ $or: conditions })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return res.json({ success: true, requests });
  } catch (err) {
    console.error('[CustomPlanController] getMyCustomPlanRequests error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to load your custom plan requests.'
    });
  }
};

/**
 * GET /api/payment/custom-plan-requests/admin/all
 * Admin listing of all custom plan requests.
 */
exports.getAdminCustomPlanRequests = async (req, res) => {
  try {
    const limit = Math.min(Math.max(Number(req.query?.limit) || 50, 1), 200);
    const status = req.query?.status ? String(req.query.status).trim() : null;
    const filter = status ? { status } : {};

    const requests = await CustomPlanRequest.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    const pendingCount = await CustomPlanRequest.countDocuments({ status: 'pending' });

    return res.json({ success: true, requests, pendingCount });
  } catch (err) {
    console.error('[CustomPlanController] getAdminCustomPlanRequests error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to load custom plan requests.'
    });
  }
};

const VALID_ADMIN_STATUSES = new Set(['pending', 'reviewed', 'contacted', 'closed']);

/**
 * PATCH /api/payment/custom-plan-requests/admin/:requestId
 * Admin updates request status or internal notes.
 */
exports.updateAdminCustomPlanRequest = async (req, res) => {
  try {
    const requestId = String(req.params?.requestId || '').trim();
    if (!requestId) {
      return res.status(400).json({ success: false, message: 'Request ID is required.' });
    }

    const updates = {};
    if (req.body?.status !== undefined) {
      const nextStatus = String(req.body.status).trim().toLowerCase();
      if (!VALID_ADMIN_STATUSES.has(nextStatus)) {
        return res.status(400).json({ success: false, message: 'Invalid status value.' });
      }
      updates.status = nextStatus;
    }

    if (req.body?.adminNotes !== undefined) {
      updates.adminNotes = String(req.body.adminNotes || '').trim().slice(0, 2000);
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ success: false, message: 'No valid fields to update.' });
    }

    updates.reviewedBy = String(req.admin?.userId || req.admin?.emailId || 'Admin');
    updates.reviewedAt = new Date();

    const updated = await CustomPlanRequest.findOneAndUpdate(
      { requestId },
      { $set: updates },
      { new: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Custom plan request not found.' });
    }

    const pendingCount = await CustomPlanRequest.countDocuments({ status: 'pending' });
    return res.json({ success: true, request: updated, pendingCount });
  } catch (err) {
    console.error('[CustomPlanController] updateAdminCustomPlanRequest error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to update custom plan request.'
    });
  }
};
