const { viewerSettings, editorSettings, publicFields } = require('../../../../shared/utils/viewerSettings');
const { ownedBook } = require('../../../../shared/utils/bookAccess');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { sendEmail } = require('../../../../shared/emailClient');

const CustomizedSettings = require('../../../../shared/models/CustomizedSettings');
const Lead = require('../models/lead');
const UserGallery = require('../../../../shared/models/UserGallery');
const EditorPreset = require('../models/editorPreset');
const Flipbook = require('../../../../shared/models/Flipbook');
const User = require('../../../../shared/models/User');
const UserSubscription = require('../../../../shared/models/UserSubscription');
const Plan = require('../../../../shared/models/Plan');
const backupService = require('../../../../shared/backupService');
const bookInfoController = require('./bookInfoController');
const { sendVisibilityOtp, verifyVisibilityOtp } = require('./visibilityOtpController');

const { getAuthUser, getUserQuery, getUserStorageFolder } = require('../utils/userHelper');
const {
  getStorageRoot,
  getAssetTypeFolder,
  getCustomizedAssetUploadDir,
  toPublicStorageUrl,
  deleteAssetFile
} = require('../utils/storageHelper');
const { getDefaultSettings } = require('../utils/defaultSettings');

const canOwnerRemoveLayoutWatermark = async ({ userObjectID, userID, emailId }) => {
  try {
    const conds = [];
    if (userObjectID && mongoose.Types.ObjectId.isValid(userObjectID)) conds.push({ userObjectID });
    if (userID) conds.push({ userID: String(userID).trim() });
    if (emailId) conds.push({ emailId: String(emailId).trim().toLowerCase() });
    if (conds.length === 0) return false;

    const sub = await UserSubscription.findOne(conds.length === 1 ? conds[0] : { $or: conds })
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean();
    if (!sub) return false;

    const isPaid = sub.billingCycle !== 'free' && sub.billingCycle !== 'lifetime' && Number(sub.tier || 1) > 1;
    const isExpired =
      sub.status === 'expired' ||
      ['canceled', 'past_due'].includes(sub.status) ||
      (isPaid && sub.endDate && new Date(sub.endDate).getTime() <= Date.now());
    if (isExpired) return false;

    const plan = await Plan.findOne({ planId: sub.planId }).lean();
    if (!plan) return false;
    const cvVal = plan.comparisonValues?.removeLayoutWatermark;
    if (cvVal !== undefined && cvVal !== null) {
      if (typeof cvVal === 'object') return cvVal.type === 'check';
      const s = String(cvVal).trim().toLowerCase();
      return Boolean(s && s !== 'none' && s !== '-' && s !== 'false' && s !== '0');
    }
    return Boolean(plan.features?.removeWatermark);
  } catch (_) {
    return false;
  }
};

const VIRTUAL_FOLDERS = new Set([
  'recent book',
  'recent',
  'all books',
  'all flipbooks',
  'favorites',
  'trash',
]);

const resolveFolder = (folderName) => {
  if (Array.isArray(folderName)) {
    const flat = folderName.flat(Infinity);
    const realFolders = flat.filter(
      (f) => f && typeof f === 'string' && !VIRTUAL_FOLDERS.has(String(f).trim().toLowerCase())
    );
    return realFolders.length > 0 ? String(realFolders[0]).trim() : 'default';
  }
  if (typeof folderName === 'string' && folderName.trim()) {
    const clean = folderName.trim();
    if (VIRTUAL_FOLDERS.has(clean.toLowerCase())) return 'default';
    return clean;
  }
  return 'default';
};

/**
 * GET /status
 */
const getStatus = async (req, res) => {
  try {
    const authUser = getAuthUser(req);
    return res.status(200).json({
      success: true,
      service: 'customized-editor-service',
      status: 'active',
      authenticated: !!(authUser.objectId || authUser.emailId),
      user: authUser,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve service status',
      error: error.message
    });
  }
};

/**
 * GET /check-auth
 */
const checkAuth = async (req, res) => {
  try {
    const authUser = getAuthUser(req);
    return res.status(200).json({
      success: true,
      message: 'Authenticated successfully with Customized Editor Service',
      user: authUser
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Auth check failed',
      error: error.message
    });
  }
};

/**
 * GET /settings
 * Retrieve customized settings for a flipbook.
 * Access strictly authorized and accessed by userId.
 */
const getSettings = async (req, res) => {
  try {
    const authUser = getAuthUser(req);
    const userQuery = getUserQuery(req);
    const v_id = req.params?.v_id || req.query?.v_id;

    if (!v_id) {
      return res.status(400).json({ success: false, message: 'Missing v_id parameter' });
    }

    if (!userQuery) {
      return res.status(401).json({ success: false, message: 'User identification required' });
    }

    // 1. Check CustomizedSettings collection primarily by user
    const query = CustomizedSettings.findOne({ ...userQuery, v_id });
    if (req.user && (authUser.objectId || authUser.customUserId)) query.select('+leadForm.leadNotification');
    let settingsDoc = await query;

    // 2. Fallback: check Flipbook document to import or initialize settings
    let flipbookDoc = null;
    if (!settingsDoc) {
      flipbookDoc = await Flipbook.findOne(ownedBook(req, { v_id }));
      if (flipbookDoc) {
        const defaults = getDefaultSettings();
        const initialSettings = {
          ...defaults,
          ...(flipbookDoc.Customized_Settings || {})
        };

        if (!initialSettings.Visibility?.shareId || initialSettings.Visibility?.shareId === flipbookDoc.v_id) {
          if (!initialSettings.Visibility) initialSettings.Visibility = {};
          initialSettings.Visibility.shareId = crypto.randomBytes(8).toString('hex');
        }

        try {
          settingsDoc = await CustomizedSettings.create({
            userID: authUser.customUserId || flipbookDoc.userID || 'default_user',
            userEmail: authUser.emailId || flipbookDoc.userEmail || '',
            v_id: flipbookDoc.v_id,
            flipbookName: flipbookDoc.flipbookName,
            folderName: resolveFolder(flipbookDoc.folderName),
            FlipbookInfo: initialSettings.FlipbookInfo || defaults.FlipbookInfo,
            Branding: initialSettings.Branding || defaults.Branding,
            Background: initialSettings.Background || defaults.Background,
            MenuBar: initialSettings.MenuBar || defaults.MenuBar,
            Layouts: initialSettings.Layouts || defaults.Layouts,
            BookAppearance: initialSettings.BookAppearance || defaults.BookAppearance,
            leadForm: initialSettings.leadForm || defaults.leadForm,
            Visibility: initialSettings.Visibility || defaults.Visibility,
            otherSetup: initialSettings.otherSetup || {}
          });
        } catch (createErr) {
          if (createErr.code === 11000) {
            settingsDoc = await CustomizedSettings.findOne({ v_id: flipbookDoc.v_id });
          } else {
            throw createErr;
          }
        }
      }
    }

    if (!settingsDoc) {
      return res.status(404).json({ success: false, message: 'Customized settings not found for this flipbook' });
    }

    if (settingsDoc && (!settingsDoc.Visibility?.shareId || settingsDoc.Visibility?.shareId === settingsDoc.v_id)) {
      const distinctShareId = crypto.randomBytes(8).toString('hex');
      settingsDoc.Visibility = {
        ...(settingsDoc.Visibility?.toObject ? settingsDoc.Visibility.toObject() : (settingsDoc.Visibility || {})),
        shareId: distinctShareId
      };
      await CustomizedSettings.updateOne({ _id: settingsDoc._id }, { $set: { 'Visibility.shareId': distinctShareId } });
    }

    return res.status(200).json({
      success: true,
      settings: editorSettings(settingsDoc),
      Customized_Settings: editorSettings(settingsDoc)
    });
  } catch (err) {
    console.error('[Customized Editor] Error getting settings:', err);
    return res.status(500).json({ success: false, message: 'Server error retrieving settings', error: err.message });
  }
};

/**
 * GET /public/settings/:v_id
 * Public endpoint for viewers reading the flipbook with customized appearance
 */
const getPublicSettings = async (req, res) => {
  try {
    const v_id = req.params?.v_id || req.query?.v_id;
    const shareId = req.query?.shareId;
    if ((v_id && typeof v_id !== 'string') || (shareId && typeof shareId !== 'string')) {
      return res.status(400).json({ success: false, message: 'Invalid identifier' });
    }

    if (!v_id && !shareId) {
      return res.status(400).json({ success: false, message: 'v_id or shareId required' });
    }

    let settingsDoc = null;
    if (v_id) {
      settingsDoc = await CustomizedSettings.findOne({ v_id });
    }
    if (!settingsDoc && shareId) {
      settingsDoc = await CustomizedSettings.findOne({ 'Visibility.shareId': shareId });
    }

    if (!settingsDoc) {
      return res.status(404).json({ success: false, message: 'Settings not found' });
    }

    const book = await Flipbook.findOne({ v_id: settingsDoc.v_id, isPublished: true }).select('v_id').lean();
    const docObj = viewerSettings(settingsDoc);
    if (!book || String(docObj.Visibility.access).toLowerCase() !== 'public') {
      return res.status(403).json({ success: false, accessMode: docObj.Visibility.access });
    }
    return res.status(200).json({
      success: true,
      settings: docObj,
      Customized_Settings: docObj
    });
  } catch (err) {
    console.error('[Customized Editor] Error getting public settings:', err);
    return res.status(500).json({ success: false, message: 'Error getting public settings', error: err.message });
  }
};

/**
 * POST /update-settings
 * Main endpoint to update customized settings.
 * Stores strictly canonical keys with zero duplicate fields and ONLY userID (no userId).
 */
const updateSettings = async (req, res) => {
  try {
    const authUser = getAuthUser(req);
    const userQuery = getUserQuery(req);
    const {
      v_id,
      bookName,
      flipbookName,
      folderName,
      share,
      Customized_Settings,
      settings,
      width,
      height,
      orientation
    } = req.body;

    if (!v_id && !bookName && !flipbookName) {
      return res.status(400).json({ success: false, message: 'Missing v_id or bookName' });
    }

    // 1. Locate existing flipbook to verify ownership and metadata
    const effectiveBookName = flipbookName || bookName;
    if (!userQuery) {
      return res.status(401).json({ success: false, message: 'Authentication required to update flipbook settings' });
    }
    const flipbook = await Flipbook.findOne(ownedBook(req, v_id ? { v_id } : { flipbookName: effectiveBookName }));
    if (!flipbook) {
      return res.status(403).json({ success: false, message: 'Flipbook not found or you do not have permission to modify it' });
    }

    const resolvedVId = v_id || flipbook.v_id;

    // Preserve verified owner identification from existing flipbook / authenticated user
    const targetUserID = flipbook.userID || authUser.customUserId;
    if (!targetUserID) return res.status(403).json({ success: false, message: 'Owner identification required' });
    const targetEmail = flipbook.userEmail || authUser.emailId || '';

    // 2. Extract and canonicalize incoming settings into the 9 sidebar sections
    const rawCustomized = Customized_Settings || {};
    const rawSettings = settings || {};
    const rawBody = req.body || {};

    const pick = (...candidates) => {
      for (const c of candidates) {
        if (c !== undefined && c !== null) return c;
      }
      return undefined;
    };

    // 1. Background
    const incBackground = pick(
      rawCustomized.Background,
      rawBody.Background,
      rawSettings.Background,
      rawCustomized.background,
      rawBody.background,
      rawSettings.background,
      rawCustomized.backgroundSettings,
      rawBody.backgroundSettings,
      rawSettings.backgroundSettings
    );

    // 2. BookAppearance
    const incBookAppearance = pick(
      rawCustomized.BookAppearance,
      rawBody.BookAppearance,
      rawSettings.BookAppearance,
      rawCustomized.appearance,
      rawBody.appearance,
      rawSettings.appearance,
      rawCustomized.bookAppearanceSettings,
      rawBody.bookAppearanceSettings
    );

    // 3. MenuBar
    const incMenuBar = pick(
      rawCustomized.MenuBar,
      rawBody.MenuBar,
      rawSettings.MenuBar,
      rawCustomized.menuBar,
      rawBody.menuBar,
      rawSettings.menuBar
    );

    // 4. Layouts
    let incLayouts = pick(
      rawCustomized.Layouts,
      rawBody.Layouts,
      rawSettings.Layouts
    );
    const legLayoutStyle = pick(
      rawCustomized.layoutStyle,
      rawBody.layoutStyle,
      rawCustomized.layout,
      rawBody.layout,
      rawSettings.layout
    );
    const legLayoutColors = pick(
      rawCustomized.layoutColors,
      rawBody.layoutColors,
      rawSettings.layoutColors
    );
    if (!incLayouts && (legLayoutStyle !== undefined || legLayoutColors !== undefined)) {
      incLayouts = {};
    }
    if (incLayouts) {
      incLayouts = { ...incLayouts };
      if (legLayoutStyle !== undefined && incLayouts.layoutStyle === undefined) {
        incLayouts.layoutStyle = legLayoutStyle;
      }
      if (legLayoutColors !== undefined && incLayouts.layoutColors === undefined) {
        incLayouts.layoutColors = legLayoutColors;
      }
    }

    // 5. Visibility & Privacy
    let incVisibility = pick(
      rawCustomized.Visibility,
      rawBody.Visibility,
      rawSettings.Visibility,
      rawCustomized.visibility,
      rawBody.visibility,
      rawSettings.visibility,
      rawBody.share,
      rawSettings.share
    );
    if (incVisibility) {
      incVisibility = { ...incVisibility };
      if (incVisibility.type && !incVisibility.access) {
        incVisibility.access = incVisibility.type;
      }
      delete incVisibility.otp;
      if (incVisibility.accessKey) {
        if (typeof incVisibility.accessKey !== 'string') return res.status(400).json({ success: false, message: 'Invalid access key' });
        incVisibility.accessKey = await bcrypt.hash(incVisibility.accessKey.trim(), 10);
      } else delete incVisibility.accessKey;
      if (!incVisibility.password) delete incVisibility.password;
      if (incVisibility.password) {
        const rawPass = incVisibility.password;
        if (typeof rawPass !== 'string') return res.status(400).json({ success: false, message: 'Invalid password' });
        incVisibility.password = await bcrypt.hash(rawPass, 10);
        incVisibility.isPasswordSaved = true;
      }
    }

    // 6. leadForm
    const incLeadForm = pick(
      rawCustomized.leadForm,
      rawBody.leadForm,
      rawSettings.leadForm,
      rawCustomized.leadform,
      rawBody.leadform,
      rawSettings.leadform,
      rawCustomized.LeadForm,
      rawBody.LeadForm
    );

    // 7. Branding
    const incBranding = pick(
      rawCustomized.Branding,
      rawBody.Branding,
      rawSettings.Branding,
      rawCustomized.branding,
      rawBody.branding,
      rawSettings.branding
    );

    // 8. FlipbookInfo & Metadata
    let incFlipbookInfo = pick(
      rawCustomized.FlipbookInfo,
      rawBody.FlipbookInfo,
      rawSettings.FlipbookInfo,
      rawCustomized.flipbookInfo,
      rawBody.flipbookInfo
    );
    if (!incFlipbookInfo && (width || height || orientation || rawBody.category || rawBody.language || rawBody.quotes || rawBody.about)) {
      incFlipbookInfo = {};
    }
    if (incFlipbookInfo) {
      incFlipbookInfo = { ...incFlipbookInfo };
      if (width) incFlipbookInfo.width = width;
      if (height) incFlipbookInfo.height = height;
      if (orientation) incFlipbookInfo.orientation = orientation;
      if (rawBody.category !== undefined) incFlipbookInfo.category = rawBody.category;
      if (rawBody.language !== undefined) incFlipbookInfo.language = rawBody.language;
      if (rawBody.quotes !== undefined) incFlipbookInfo.quotes = rawBody.quotes;
      if (rawBody.about !== undefined) incFlipbookInfo.about = rawBody.about;
    }

    // 9. otherSetup & Cover Picture
    let incOtherSetup = pick(
      rawCustomized.otherSetup,
      rawBody.otherSetup,
      rawSettings.otherSetup,
      rawCustomized.othersetup,
      rawBody.othersetup,
      rawSettings.othersetup
    );

    const incomingCoverPicture = pick(
      rawBody.coverPicture,
      rawCustomized.coverPicture,
      rawSettings.coverPicture,
      rawSettings.othersetup?.coverPicture,
      rawBody.settings?.othersetup?.coverPicture,
      incOtherSetup?.coverPicture
    );

    if (incomingCoverPicture !== undefined) {
      if (!incFlipbookInfo) incFlipbookInfo = {};
      incFlipbookInfo.coverPicture = incomingCoverPicture;
      if (!incOtherSetup) incOtherSetup = {};
      incOtherSetup = { ...incOtherSetup, coverPicture: incomingCoverPicture };
    }

    // 3. Merge with existing settings or defaults
    let existingSettings = await CustomizedSettings.findOne({ v_id: resolvedVId, userID: targetUserID })
      .select('+leadForm.leadNotification');
    const defaults = getDefaultSettings();
    const existing = existingSettings ? (typeof existingSettings.toObject === 'function' ? existingSettings.toObject() : existingSettings) : {};

    const cleanSettings = {
      FlipbookInfo: { ...(defaults.FlipbookInfo || {}), ...(existing.FlipbookInfo || {}), ...(incFlipbookInfo || {}) },
      Branding: { ...(defaults.Branding || {}), ...(existing.Branding || {}), ...(incBranding || {}) },
      Background: { ...(defaults.Background || {}), ...(existing.Background || {}), ...(incBackground || {}) },
      MenuBar: { ...(defaults.MenuBar || {}), ...(existing.MenuBar || {}), ...(incMenuBar || {}) },
      Layouts: { ...(defaults.Layouts || {}), ...(existing.Layouts || {}), ...(incLayouts || {}) },
      BookAppearance: { ...(defaults.BookAppearance || {}), ...(existing.BookAppearance || {}), ...(incBookAppearance || {}) },
      leadForm: { ...(defaults.leadForm || {}), ...(existing.leadForm || {}), ...(incLeadForm || {}) },
      Visibility: { ...(defaults.Visibility || {}), ...(existing.Visibility || {}), ...(incVisibility || {}) },
      otherSetup: { ...(existing.otherSetup || {}), ...(incOtherSetup || {}) },
      coverPicture: incomingCoverPicture !== undefined ? incomingCoverPicture : (existing.coverPicture || existing.FlipbookInfo?.coverPicture || null)
    };
    const mode = String(cleanSettings.Visibility.access || 'public').trim().toLowerCase();
    if (!['public', 'private', 'password', 'password protect', 'invite_only', 'invite only access'].includes(mode)) {
      return res.status(400).json({ success: false, message: 'Invalid access setting' });
    }
    if (incVisibility?.password && !incVisibility.accessKey) cleanSettings.Visibility.accessKey = '';
    if (mode.includes('password') && !(cleanSettings.Visibility.password || cleanSettings.Visibility.accessKey)) {
      return res.status(400).json({ success: false, message: 'A password or access key is required' });
    }
    const previousMode = String(existing.Visibility?.access || 'public').toLowerCase();
    const required = [];
    if (cleanSettings.leadForm.enabled && !existing.leadForm?.enabled) required.push('leadForm');
    if (mode !== previousMode && mode.includes('password')) required.push('passwordProtection');
    if (mode !== previousMode && mode.includes('invite')) required.push('privateEmailSharing');
    if (required.length) {
      const { resolveEntitlementsForRequest } = require('../../../../shared/middlewares/entitlementGuard');
      const ctx = await resolveEntitlementsForRequest(req);
      if (!ctx || ctx.flags.isBlocked || ctx.flags.isAccountBlocked || required.some(key => ctx.features[key] !== true)) {
        return res.status(403).json({ success: false, code: 'UPGRADE_REQUIRED', message: 'Plan does not allow this setting' });
      }
    }
    if (cleanSettings.Background) {
      if (existing.Background?.adjustments) {
        const legacyStyle = existing.Background.style === 'Video' ? 'videoAdjustments' : 'imageAdjustments';
        if (!cleanSettings.Background[legacyStyle]) {
          cleanSettings.Background[legacyStyle] = existing.Background.adjustments;
        }
      }
      if ((incBackground?.imageAdjustments || incBackground?.videoAdjustments) && incBackground?.adjustments === undefined) {
        delete cleanSettings.Background.adjustments;
      }
      delete cleanSettings.Background.mediaBgColor;
      delete cleanSettings.Background.savedSolidColor;
      delete cleanSettings.Background.savedNonThemeSettings;
    }
    if (cleanSettings.Branding) {
      delete cleanSettings.Branding.profileSettings;
    }

    // Consolidate gallery settings solely under MenuBar.interaction.gallerySettings
    const legacyOtherGallery = existing.otherSetup?.gallery || incOtherSetup?.gallery;
    const incomingGallerySettings = incMenuBar?.interaction?.gallerySettings;
    if (legacyOtherGallery || incomingGallerySettings || cleanSettings.MenuBar?.interaction?.gallerySettings) {
      const normalizedLegacy = legacyOtherGallery
        ? {
            ...legacyOtherGallery,
            ...(legacyOtherGallery.autoPlay === undefined && legacyOtherGallery.autoSlide !== undefined
              ? { autoPlay: Boolean(legacyOtherGallery.autoSlide) }
              : {})
          }
        : {};
      const mergedGallery = {
        ...(defaults.MenuBar?.interaction?.gallerySettings || {}),
        ...(existing.MenuBar?.interaction?.gallerySettings || {}),
        ...normalizedLegacy,
        ...(incomingGallerySettings || {})
      };
      delete mergedGallery.autoSlide;
      delete mergedGallery.previewOpen;
      if (mergedGallery.navStyle !== undefined) {
        const parsedNav = Number(mergedGallery.navStyle);
        mergedGallery.navStyle = Number.isFinite(parsedNav) && parsedNav > 0 ? parsedNav : 1;
      }
      cleanSettings.MenuBar = {
        ...(cleanSettings.MenuBar || {}),
        interaction: {
          ...(cleanSettings.MenuBar?.interaction || {}),
          gallerySettings: mergedGallery
        }
      };
    }
    if (cleanSettings.otherSetup) {
      delete cleanSettings.otherSetup.gallery;
      delete cleanSettings.otherSetup.menuBar;
    }
    if (cleanSettings.otherSetup?.hideProductWatermark === true) {
      const allowedRm = await canOwnerRemoveLayoutWatermark({
        userObjectID: req.user?.id || req.user?._id || req.user?.userId,
        userID: authUser.customUserId,
        emailId: req.user?.email || req.user?.emailId
      });
      if (!allowedRm) {
        cleanSettings.otherSetup.hideProductWatermark = false;
      }
    }
    const existingShareId =
      existing?.Visibility?.shareId ||
      existingSettings?.Visibility?.shareId ||
      flipbook?.share?.shareId ||
      flipbook?.Visibility?.shareId;

    const incomingShareId =
      incVisibility?.shareId ||
      req.body?.shareId ||
      req.body?.share?.shareId;

    let finalShareId = existingShareId;
    if (!finalShareId || finalShareId === resolvedVId) {
      finalShareId = (incomingShareId && incomingShareId !== resolvedVId)
        ? incomingShareId
        : crypto.randomBytes(8).toString('hex');
    }

    cleanSettings.Visibility.shareId = finalShareId;

    // 4. Update CustomizedSettings: Set ONLY canonical fields and explicitly purge userId + lowercase duplicates + profileSettings
    const updatePayload = {
      $set: {
        userID: targetUserID,
        userEmail: targetEmail,
        v_id: resolvedVId,
        flipbookName: effectiveBookName || flipbook?.flipbookName || existing?.flipbookName,
        folderName: folderName || existing?.folderName || 'default',
        ...cleanSettings
      },
      $unset: {
        userId: 1,
        appearance: 1,
        background: 1,
        menuBar: 1,
        visibility: 1,
        layout: 1,
        layoutColors: 1,
        share: 1,
        settings: 1,
        leadform: 1,
        'Branding.profileSettings': 1,
        profileSettings: 1
      }
    };

    let updatedCustomizedSettings;
    try {
      updatedCustomizedSettings = await CustomizedSettings.findOneAndUpdate(
        { v_id: resolvedVId, ...(targetUserID ? { userID: targetUserID } : {}) },
        updatePayload,
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      ).select('+leadForm.leadNotification');
    } catch (upsertErr) {
      if (upsertErr.code === 11000) {
        // Handle concurrent race condition: document was created by parallel request; retry as update
        updatedCustomizedSettings = await CustomizedSettings.findOneAndUpdate(
          { v_id: resolvedVId, userID: targetUserID },
          updatePayload,
          { returnDocument: 'after' }
        ).select('+leadForm.leadNotification');
      } else {
        throw upsertErr;
      }
    }

    // 5. Synchronize with Flipbook model (lastUpdated, userID, flipbookName, coverPicture, thumbnail, and auto-unpublish when Private/Invite Only)
    const visAccess = String(cleanSettings?.Visibility?.access || cleanSettings?.Visibility?.type || '').toLowerCase().trim();
    const isPrivateVisibility = visAccess.includes('private');
    const shouldUnpublish = isPrivateVisibility || req.body?.isPublished === false || req.body?.syncUnpublish === true;

    const flipbookSyncUpdates = {
      userID: targetUserID,
      lastUpdated: new Date()
    };
    if (shouldUnpublish) {
      flipbookSyncUpdates.isPublished = false;
    }
    if (effectiveBookName) {
      flipbookSyncUpdates.flipbookName = effectiveBookName;
    }
    if (incomingCoverPicture) {
      flipbookSyncUpdates.coverPicture = incomingCoverPicture;
      if (incomingCoverPicture.url) {
        flipbookSyncUpdates.thumbnail = incomingCoverPicture.url;
      }
    }

    await Flipbook.updateOne(
      { ...ownedBook(req, { v_id: resolvedVId }), _id: flipbook._id },
      { $set: flipbookSyncUpdates }
    ).catch((e) => console.warn('[Customized Editor] Could not sync with Flipbook model:', e.message));

    return res.status(200).json({
      success: true,
      message: 'Settings updated successfully',
      isPublished: shouldUnpublish ? false : Boolean(flipbook?.isPublished),
      settings: editorSettings(updatedCustomizedSettings),
      Customized_Settings: editorSettings(updatedCustomizedSettings),
      share: editorSettings(updatedCustomizedSettings).Visibility
    });
  } catch (err) {
    console.error('[Customized Editor] Error updating settings:', err);
    return res.status(500).json({ success: false, message: 'Server error updating settings', error: err.message });
  }
};

/**
 * POST /reset-settings
 * Reset customized settings to default
 */
const resetSettings = async (req, res) => {
  try {
    const userQuery = getUserQuery(req);
    const { v_id } = req.body;

    if (!v_id) {
      return res.status(400).json({ success: false, message: 'Missing v_id' });
    }

    if (!userQuery || !await Flipbook.exists(ownedBook(req, { v_id }))) {
      return res.status(404).json({ success: false, message: 'Flipbook not found' });
    }
    const defaults = getDefaultSettings();
    defaults.Visibility.shareId = crypto.randomBytes(8).toString('hex');

    const updated = await CustomizedSettings.findOneAndUpdate(
      { ...userQuery, v_id },
      { $set: defaults },
      { returnDocument: 'after' }
    );

    return res.status(200).json({
      success: true,
      message: 'Settings reset to default',
      settings: updated
    });
  } catch (err) {
    console.error('[Customized Editor] Error resetting settings:', err);
    return res.status(500).json({ success: false, message: 'Error resetting settings', error: err.message });
  }
};

/**
 * Helper to find or create UserGallery document for a user in Customized Editor (strictly keyed by userObjectID and userID)
 */
const findOrCreateUserGallery = async (authUser, req = null) => {
  let userGallery = null;
  const orConds = [];
  if (authUser.objectId) orConds.push({ userObjectID: authUser.objectId });
  if (authUser.customUserId) orConds.push({ userID: authUser.customUserId });

  let resolvedUserId = authUser.customUserId;
  let userObjectId = authUser.objectId;
  const targetEmail = authUser.emailId || req?.body?.emailId || req?.query?.emailId;

  if ((!resolvedUserId || !userObjectId) && targetEmail) {
    try {
      if (mongoose.connection && mongoose.connection.db) {
        const u = await mongoose.connection.db.collection('users').findOne({
          emailId: new RegExp(`^${targetEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
        });
        if (u) {
          resolvedUserId = resolvedUserId || u.userID;
          userObjectId = userObjectId || u._id;
          if (u._id && !orConds.some(c => c.userObjectID && String(c.userObjectID) === String(u._id))) {
            orConds.push({ userObjectID: u._id });
          }
          if (u.userID && !orConds.some(c => c.userID === u.userID)) {
            orConds.push({ userID: u.userID });
          }
        }
      }
    } catch (e) {}
  }

  if (orConds.length > 0) {
    userGallery = await UserGallery.findOne({ $or: orConds });
  }

  if (!userGallery) {
    if (!resolvedUserId) {
      resolvedUserId = getUserStorageFolder(req);
    }

    userGallery = new UserGallery({
      userObjectID: userObjectId || null,
      userID: resolvedUserId || null,
      userdetails: { images: [] },
      pageEditorgallery: { images: [], video: [], gif: [] },
      CustomizationGallery: { images: [], videos: [] },
      '3DGallery': { models: [], texture: [], snapshot: [] }
    });

    try {
      await userGallery.save();
    } catch (saveErr) {
      if (saveErr.code === 11000 && orConds.length > 0) {
        userGallery = await UserGallery.findOne({ $or: orConds });
      }
    }
  }

  if (userGallery) {
    if (!userGallery.userdetails) userGallery.userdetails = { images: [] };
    if (!userGallery.CustomizationGallery) userGallery.CustomizationGallery = { images: [], videos: [] };
    if (!userGallery.pageEditorgallery) userGallery.pageEditorgallery = { images: [], video: [], gif: [] };
    if (!userGallery['3DGallery']) userGallery['3DGallery'] = { models: [], texture: [], snapshot: [] };
  }

  return userGallery;
};

/**
 * POST /upload-customized-asset
 * Upload logo, watermark, background image/video, sound, etc.
 * Stores in unified UserGallery schema and storage/<userFolder>/Gallery/...
 */
const uploadCustomizedAsset = async (req, res) => {
  try {
    const authUser = getAuthUser(req);
    const reqEmail = authUser.emailId;
    if (!authUser.objectId && !authUser.emailId && !authUser.customUserId) {
      return res.status(401).json({ success: false, message: 'Authentication required to upload assets' });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }

    const { assetType = 'Logo', folderName = 'default', flipbookName, v_id, oldSrc } = req.body;
    let userFolder = getUserStorageFolder(req);

    // If userFolder was a raw ObjectId or email, try to resolve to canonical FLIPIxxxx if available
    const emailToLookup = authUser.emailId || reqEmail;
    if (emailToLookup && (!userFolder || !/^FLIPI\d+/i.test(userFolder))) {
      try {
        if (mongoose.connection && mongoose.connection.db) {
          const u = await mongoose.connection.db.collection('users').findOne({
            emailId: new RegExp(`^${emailToLookup.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
          });
          if (u && u.userID) {
            userFolder = u.userID;
          }
        }
      } catch (e) {}
    }

    const typeFolder = getAssetTypeFolder(assetType);

    // If replacing an old asset, remove from disk
    if (oldSrc) {
      try {
        deleteAssetFile(oldSrc, getUserStorageFolder(req));
      } catch (e) {}
    }

    // Target upload folder on disk in unified Gallery structure
    const targetDir = getCustomizedAssetUploadDir(userFolder, folderName, flipbookName, typeFolder);

    const ext = path.extname(req.file.originalname).toLowerCase();
    const safeName = `${typeFolder.toLowerCase()}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
    const targetPath = path.join(targetDir, safeName);

    // Save uploaded file to target directory
    fs.writeFileSync(targetPath, req.file.buffer || fs.readFileSync(req.file.path));

    // Cleanup temp multer file if diskStorage was used
    if (req.file.path && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
    }

    const publicUrl = toPublicStorageUrl(targetPath);
    const fileSize = req.file.size || (fs.existsSync(targetPath) ? fs.statSync(targetPath).size : 0);

    // Record asset in UserGallery model
    const userGallery = await findOrCreateUserGallery(authUser, req);
    let assetId = safeName;

    if (userGallery) {
      if (typeFolder === 'Logo' || typeFolder === 'Company_Logo' || typeFolder === 'Preloader') {
        const item = {
          type: 'company_logo',
          originalName: req.file.originalname,
          convertedName: safeName,
          filePath: targetPath,
          url: publicUrl,
          size: fileSize,
          timestamp: new Date()
        };
        userGallery.userdetails.images.push(item);
        userGallery.markModified('userdetails');
        const added = userGallery.userdetails.images[userGallery.userdetails.images.length - 1];
        if (added && added._id) assetId = added._id.toString();
      } else if (typeFolder === 'Profile') {
        const item = {
          type: 'profile',
          originalName: req.file.originalname,
          convertedName: safeName,
          filePath: targetPath,
          url: publicUrl,
          size: fileSize,
          timestamp: new Date()
        };
        userGallery.userdetails.images.push(item);
        userGallery.markModified('userdetails');
        const added = userGallery.userdetails.images[userGallery.userdetails.images.length - 1];
        if (added && added._id) assetId = added._id.toString();
      } else if (typeFolder === 'Video') {
        const item = {
          originalName: req.file.originalname,
          convertedName: safeName,
          filePath: targetPath,
          url: publicUrl,
          size: fileSize,
          timestamp: new Date()
        };
        userGallery.CustomizationGallery.videos.push(item);
        userGallery.markModified('CustomizationGallery');
        const added = userGallery.CustomizationGallery.videos[userGallery.CustomizationGallery.videos.length - 1];
        if (added && added._id) assetId = added._id.toString();
      } else {
        // Images, Background, Watermark, Transparent_Sheet, Texture, Gallery_Image, Other
        const item = {
          originalName: req.file.originalname,
          convertedName: safeName,
          filePath: targetPath,
          url: publicUrl,
          size: fileSize,
          timestamp: new Date()
        };
        userGallery.CustomizationGallery.images.push(item);
        userGallery.markModified('CustomizationGallery');
        const added = userGallery.CustomizationGallery.images[userGallery.CustomizationGallery.images.length - 1];
        if (added && added._id) assetId = added._id.toString();
      }
      await userGallery.save();
    }

    return res.status(200).json({
      success: true,
      message: 'Customized asset uploaded successfully',
      url: publicUrl,
      fileName: safeName,
      assetType: typeFolder,
      assetId,
      size: fileSize
    });
  } catch (err) {
    console.error('[Customized Editor] Error uploading asset:', err);
    if (req.file?.path && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
    }
    return res.status(500).json({ success: false, message: 'Failed to upload asset', error: err.message });
  }
};

/**
 * POST /delete-customized-asset
 * Deletes asset file from disk and its metadata record from UserGallery.
 */
const deleteCustomizedAsset = async (req, res) => {
  try {
    const authUser = getAuthUser(req);
    const { url, assetId, fileName } = req.body;

    if (!url && !assetId && !fileName) {
      return res.status(400).json({ success: false, message: 'Asset url, assetId or fileName required' });
    }

    // 1. Delete asset file from disk
    let deletedFromDisk = false;
    if (url) {
      deletedFromDisk = deleteAssetFile(url, getUserStorageFolder(req));
    }

    // 2. Remove record from UserGallery
    const userGallery = await findOrCreateUserGallery(authUser, req);
    if (userGallery) {
      const matchPred = (item) => {
        if (!item) return false;
        if (url && item.url === url) return true;
        if (assetId && (item._id?.toString() === String(assetId) || item.convertedName === String(assetId))) return true;
        if (fileName && item.convertedName === fileName) return true;
        return false;
      };

      const filterSection = (arr) => {
        const removed = [];
        const kept = [];
        for (const it of arr) {
          if (matchPred(it)) {
            removed.push(it);
          } else {
            kept.push(it);
          }
        }
        return { kept, removed };
      };

      const resUserImages = filterSection(userGallery.userdetails?.images || []);
      const resCustomImages = filterSection(userGallery.CustomizationGallery?.images || []);
      const resCustomVideos = filterSection(userGallery.CustomizationGallery?.videos || []);

      userGallery.userdetails.images = resUserImages.kept;
      userGallery.CustomizationGallery.images = resCustomImages.kept;
      userGallery.CustomizationGallery.videos = resCustomVideos.kept;

      userGallery.markModified('userdetails');
      userGallery.markModified('CustomizationGallery');
      await userGallery.save();

      const allRemoved = [...resUserImages.removed, ...resCustomImages.removed, ...resCustomVideos.removed];

      // If file was not yet deleted from disk by URL, delete via item.filePath in background
      if (!deletedFromDisk && allRemoved.length > 0) {
        setImmediate(async () => {
          for (const it of allRemoved) {
            if (it.filePath && fs.existsSync(it.filePath)) {
              await fs.promises.unlink(it.filePath).catch(() => {});
            }
          }
        });
      }

      // Record gallery asset deletion in backup DB
      const userFolder = getUserStorageFolder(authUser);
      backupService.recordGalleryAssetDeletion({
        userFolder: userFolder || authUser?.customUserId || authUser?.userID,
        userObjectID: authUser?.objectId || authUser?.rawId,
        userID: authUser?.customUserId || authUser?.userID,
        category: 'CustomizationGallery',
        assets: allRemoved,
        targetName: fileName || assetId,
        url: url || ''
      }, {
        req,
        user: authUser,
        reason: 'USER_GALLERY_DELETE'
      });
    }

    // 3. For backwards compatibility, clean legacy collection if any doc remains
    try {
      if (mongoose.connection && mongoose.connection.db) {
        const q = {};
        if (url) q.url = url;
        if (fileName) q.fileName = fileName;
        if (assetId && /^[0-9a-fA-F]{24}$/.test(assetId)) q._id = new mongoose.Types.ObjectId(assetId);
        if (Object.keys(q).length > 0) {
          await mongoose.connection.db.collection('customizedassets').deleteMany(q);
        }
      }
    } catch (e) {}

    return res.status(200).json({
      success: true,
      message: 'Customized asset deleted successfully'
    });
  } catch (err) {
    console.error('[Customized Editor] Error deleting asset:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete asset', error: err.message });
  }
};

/**
 * GET /assets
 * List user's customized assets from UserGallery
 */
const getUserAssets = async (req, res) => {
  try {
    const authUser = getAuthUser(req);
    const { assetType, v_id } = req.query;

    const userGallery = await findOrCreateUserGallery(authUser, req);
    const assets = [];

    if (userGallery) {
      // 1. userdetails.images (Logo / Profile)
      (userGallery.userdetails?.images || []).forEach(item => {
        if (!item || !item.url) return;
        const mappedType = item.type === 'company_logo' ? 'Logo' : 'Profile';
        assets.push({
          id: item._id?.toString() || item.convertedName,
          _id: item._id?.toString() || item.convertedName,
          fileName: item.convertedName,
          originalName: item.originalName,
          url: item.url,
          storagePath: item.filePath,
          size: item.size || 0,
          assetType: mappedType,
          createdAt: item.timestamp || new Date()
        });
      });

      // 2. CustomizationGallery.images (Background / Watermark / Texture / etc.)
      (userGallery.CustomizationGallery?.images || []).forEach(item => {
        if (!item || !item.url) return;
        let detectedType = 'Background';
        const nameLower = (item.convertedName || '').toLowerCase();
        if (nameLower.includes('watermark')) detectedType = 'Watermark';
        else if (nameLower.includes('texture')) detectedType = 'Texture';
        else if (nameLower.includes('transparent')) detectedType = 'Transparent_Sheet';
        else if (nameLower.includes('preloader')) detectedType = 'Preloader';
        else if (nameLower.includes('lead_product')) detectedType = 'Lead_Product';

        assets.push({
          id: item._id?.toString() || item.convertedName,
          _id: item._id?.toString() || item.convertedName,
          fileName: item.convertedName,
          originalName: item.originalName,
          url: item.url,
          storagePath: item.filePath,
          size: item.size || 0,
          assetType: detectedType,
          createdAt: item.timestamp || new Date()
        });
      });

      // 3. CustomizationGallery.videos (Video / Audio)
      (userGallery.CustomizationGallery?.videos || []).forEach(item => {
        if (!item || !item.url) return;
        assets.push({
          id: item._id?.toString() || item.convertedName,
          _id: item._id?.toString() || item.convertedName,
          fileName: item.convertedName,
          originalName: item.originalName,
          url: item.url,
          storagePath: item.filePath,
          size: item.size || 0,
          assetType: 'Video',
          createdAt: item.timestamp || new Date()
        });
      });
    }

    // 4. Query legacy customizedassets collection if any exist
    try {
      if (mongoose.connection && mongoose.connection.db) {
        const legacyQuery = {};
        if (authUser.objectId) legacyQuery.userId = authUser.objectId;
        else if (authUser.emailId) legacyQuery.userEmail = authUser.emailId;

        const legacyDocs = await mongoose.connection.db.collection('customizedassets').find(legacyQuery).toArray();
        for (const doc of legacyDocs) {
          if (doc && doc.url && !assets.some(a => a.url === doc.url)) {
            assets.push({
              id: doc._id?.toString() || doc.fileName,
              _id: doc._id?.toString() || doc.fileName,
              fileName: doc.fileName,
              originalName: doc.originalName || doc.fileName,
              url: doc.url,
              storagePath: doc.storagePath,
              size: doc.size || 0,
              assetType: doc.assetType || 'Background',
              createdAt: doc.createdAt || new Date()
            });
          }
        }
      }
    } catch (e) {}

    // Filter by assetType if requested
    let filteredAssets = assets;
    if (assetType) {
      const normalizedTarget = getAssetTypeFolder(assetType).toLowerCase();
      filteredAssets = assets.filter(a => {
        const aType = (a.assetType || '').toLowerCase();
        if (normalizedTarget === 'logo' || normalizedTarget === 'company_logo') {
          return aType === 'logo' || aType === 'company_logo';
        }
        if (normalizedTarget === 'background') {
          return aType === 'background' || aType === 'image' || aType === 'watermark' || aType === 'texture' || aType === 'transparent_sheet';
        }
        return aType === normalizedTarget;
      });
    }

    filteredAssets.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return res.status(200).json({
      success: true,
      assets: filteredAssets,
      count: filteredAssets.length
    });
  } catch (err) {
    console.error('[Customized Editor] Error listing assets:', err);
    return res.status(500).json({ success: false, message: 'Failed to list assets', error: err.message });
  }
};

/**
 * GET /background-assets
 * Returns available preset backgrounds (images, textures, videos)
 */
const getBackgroundAssets = async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    const storageRoot = getStorageRoot();

    const bgDir = path.join(storageRoot, 'assets', 'bgimg');
    const videoDir = path.join(storageRoot, 'assets', 'Videos');

    let images = [];
    if (fs.existsSync(bgDir)) {
      const files = fs.readdirSync(bgDir);
      images = files
        .filter((f) => /\.(webp|jpg|jpeg|png|svg)$/i.test(f))
        .map((f) => `/storage/assets/bgimg/${f}`);
    }

    let videos = [];
    if (fs.existsSync(videoDir)) {
      const files = fs.readdirSync(videoDir);
      videos = files
        .filter((f) => /\.(webm|mp4)$/i.test(f))
        .map((f) => `/storage/assets/Videos/${f}`);
    }

    return res.status(200).json({
      success: true,
      images,
      videos
    });
  } catch (err) {
    console.error('[Customized Editor] Error getting background assets:', err);
    return res.status(500).json({ success: false, message: 'Failed to get background assets', error: err.message });
  }
};

/**
 * POST /copy-theme-asset
 * Copies a theme preset asset into the user's flipbook storage
 */
const copyThemeAsset = async (req, res) => {
  try {
    const authUser = getAuthUser(req);
    const { imageUrl, v_id, folderName = 'default', flipbookName = 'Untitled' } = req.body;

    if (!imageUrl) {
      return res.status(400).json({ success: false, message: 'Missing imageUrl' });
    }

    const userFolder = getUserStorageFolder(req);
    const isVideo = /\.(mp4|webm|ogv)$/i.test(imageUrl);
    const assetType = isVideo ? 'Video' : 'Background';

    const targetDir = getCustomizedAssetUploadDir(userFolder, folderName, flipbookName, assetType);
    const ext = path.extname(imageUrl.split('?')[0]) || (isVideo ? '.mp4' : '.webp');
    const fileName = `${assetType.toLowerCase()}_theme_${Date.now()}${ext}`;
    const destPath = path.join(targetDir, fileName);

    const storageRoot = getStorageRoot();
    let sourcePath = null;
    if (imageUrl.startsWith('/storage/')) {
      sourcePath = path.join(storageRoot, decodeURIComponent(imageUrl.replace('/storage/', '')));
    }

    if (sourcePath && fs.existsSync(sourcePath)) {
      fs.copyFileSync(sourcePath, destPath);
    } else {
      // Just return the same URL if local copy not needed
      return res.status(200).json({ success: true, url: imageUrl });
    }

    const publicUrl = toPublicStorageUrl(destPath);

    // Record in UserGallery
    try {
      const userGallery = await findOrCreateUserGallery(authUser, req);
      if (userGallery) {
        const item = {
          originalName: path.basename(imageUrl),
          convertedName: fileName,
          filePath: destPath,
          url: publicUrl,
          size: fs.existsSync(destPath) ? fs.statSync(destPath).size : 0,
          timestamp: new Date()
        };
        if (isVideo) {
          userGallery.CustomizationGallery.videos.push(item);
        } else {
          userGallery.CustomizationGallery.images.push(item);
        }
        userGallery.markModified('CustomizationGallery');
        await userGallery.save();
      }
    } catch (ugErr) {}

    return res.status(200).json({
      success: true,
      message: 'Theme asset copied successfully',
      url: publicUrl,
      fileName
    });
  } catch (err) {
    console.error('[Customized Editor] Error copying theme asset:', err);
    return res.status(500).json({ success: false, message: 'Failed to copy theme asset', error: err.message });
  }
};

const getClientIp = (req) => {
  let rawIp = req.body?.viewerIp ||
              req.headers['cf-connecting-ip'] ||
              req.headers['x-client-ip'] ||
              req.headers['x-real-ip'] ||
              req.headers['x-forwarded-for'] ||
              req.ip ||
              req.socket?.remoteAddress ||
              req.connection?.remoteAddress ||
              '';

  if (typeof rawIp === 'string' && rawIp) {
    if (rawIp.includes(',')) {
      rawIp = rawIp.split(',')[0].trim();
    }
    if (rawIp.startsWith('::ffff:')) {
      rawIp = rawIp.replace('::ffff:', '');
    }
    if (rawIp === '::1') {
      rawIp = '127.0.0.1';
    }
  }
  return rawIp || '';
};

async function dispatchLeadEmail({ flipbook, form, leadData, newLead, savedOwnerEmail }) {
  let ownerEmail = savedOwnerEmail;
  if (!ownerEmail && flipbook.userObjectID) {
    const owner = await User.findById(flipbook.userObjectID).select('emailId').lean();
    ownerEmail = owner?.emailId;
  }
  // The viewer posts display labels. Only use the email field configured on this book.
  const fieldValue = (type) => {
    const fields = form.fields || [];
    const index = fields.findIndex(field => field?.type === type);
    if (index < 0) return '';
    const label = fields[index].label || `Field ${index + 1}`;
    const value = leadData[label];
    return typeof value === 'string' ? value.trim() : '';
  };
  // Inline previews can be large and are never embedded in notification emails.
  const fields = Object.fromEntries(Object.entries(leadData).map(([label, value]) => [
    label, Array.isArray(value) ? value.map(item =>
      typeof item?.image === 'string' && item.image.startsWith('data:') ? { ...item, image: '' } : item
    ) : value
  ]));
  await sendEmail('editor', {
    type: 'lead',
    ownerEmail,
    flipbookName: flipbook.flipbookName,
    notification: form.leadNotification,
    viewerEmail: fieldValue('email'),
    viewerName: fieldValue('name'),
    leadId: newLead.leadId,
    submittedAt: newLead.submittedAt,
    leadData: fields
  });
}

const submitLead = async (req, res) => {
  try {
    const { v_id, shareId, flipbookName, userEmail, leadData } = req.body;
    if ([v_id, shareId, flipbookName, userEmail].some(value => value != null && typeof value !== 'string')) {
      return res.status(400).json({ success: false, message: 'Invalid flipbook identifiers' });
    }

    if (!leadData || typeof leadData !== 'object' || Array.isArray(leadData)) {
      return res.status(400).json({ success: false, message: 'Invalid leadData' });
    }

    // Find flipbook to identify the owner
    let flipbook = null;
    let settingsDoc = null;
    if (shareId) {
      settingsDoc = await CustomizedSettings.findOne({ 'Visibility.shareId': shareId })
        .select('+leadForm.leadNotification');
      if (settingsDoc) {
        flipbook = await Flipbook.findOne({ v_id: settingsDoc.v_id });
      }
    }
    if (!flipbook && v_id && v_id !== 'preview') {
      flipbook = await Flipbook.findOne({ v_id });
    }
    if (!flipbook && shareId) {
      flipbook = await Flipbook.findOne({
        $or: [
          { 'Customized_Settings.Visibility.shareId': shareId },
          { 'share.shareId': shareId },
          { v_id: shareId }
        ]
      });
    }
    if (!flipbook && flipbookName && userEmail) {
      flipbook = await Flipbook.findOne({ userEmail, flipbookName });
    }
    if (flipbook && (settingsDoc?.v_id !== flipbook.v_id || settingsDoc?.userID !== flipbook.userID)) {
      settingsDoc = await CustomizedSettings.findOne({ v_id: flipbook.v_id, userID: flipbook.userID })
        .select('+leadForm.leadNotification');
    }

    if (!flipbook?.isPublished || flipbook.trash || !settingsDoc?.leadForm?.enabled) {
      return res.status(403).json({ success: false, message: 'Lead form unavailable' });
    }
    const { resolveEntitlementsForRequest } = require('../../../../shared/middlewares/entitlementGuard');
    const ownerPlan = await resolveEntitlementsForRequest({ user: { userID: flipbook.userID, _id: flipbook.userObjectID } });
    if (!ownerPlan?.features?.leadForm || ownerPlan.flags.isAccountBlocked || ownerPlan.flags.isBlocked) {
      return res.status(403).json({ success: false, message: 'Lead form unavailable' });
    }
    const ownerUserId = flipbook.userObjectID;
    const effectiveVId = flipbook?.v_id || v_id || 'preview';
    const effectiveShareId = shareId || settingsDoc?.Visibility?.shareId || flipbook?.Customized_Settings?.Visibility?.shareId || flipbook?.share?.shareId || '';
    const effectiveBookName = flipbook?.flipbookName || flipbookName || 'Flipbook';
    const savedOwnerEmail = settingsDoc?.userEmail || flipbook?.userEmail || '';
    const effectiveUserEmail = savedOwnerEmail;
    const detectedViewerIp = getClientIp(req);

    const now = new Date();
    const timeFormatted = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const dateFormatted = now.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });

    const newLead = await Lead.create({
      userId: (ownerUserId && mongoose.Types.ObjectId.isValid(ownerUserId)) ? ownerUserId : undefined,
      userID: flipbook?.userID || null,
      userEmail: effectiveUserEmail,
      v_id: effectiveVId,
      shareId: effectiveShareId,
      flipbookName: effectiveBookName,
      leadData,
      viewerIp: detectedViewerIp,
      submittedAt: now,
      status: 'New',
      timeline: [
        {
          title: 'Form Submitted',
          subtitle: `${dateFormatted} ${timeFormatted}`,
          timestamp: now
        },
        {
          title: 'Lead Created',
          subtitle: `${dateFormatted} ${timeFormatted}`,
          timestamp: now
        }
      ]
    });

    // Notify flipbook owner about the new lead submission
    Promise.resolve().then(async () => {
      let ownerEmail = savedOwnerEmail;
      if (!ownerEmail && flipbook?.userObjectID) {
        const owner = await User.findById(flipbook.userObjectID).select('emailId').lean();
        ownerEmail = owner?.emailId || '';
      }
      if (!ownerEmail) return;

      const submitterName =
        leadData?.name ||
        leadData?.fullName ||
        leadData?.Name ||
        leadData?.['Full Name'] ||
        '';
      const submitterEmail =
        leadData?.email ||
        leadData?.Email ||
        leadData?.['Email Address'] ||
        '';

      const notifServiceUrl = process.env.NOTIFICATION_SERVICE_URL || 'http://127.0.0.1:5010';
      const notifRes = await fetch(`${notifServiceUrl}/api/notifications/internal/lead-submitted`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerEmail,
          submitterEmail,
          submitterName,
          bookId: effectiveVId !== 'preview' ? effectiveVId : '',
          bookTitle: effectiveBookName,
          bookUrl: effectiveShareId ? `/share/${effectiveShareId}` : (effectiveVId !== 'preview' ? `/share/${effectiveVId}` : '')
        }),
        signal: AbortSignal.timeout(3000)
      });
      if (!notifRes.ok) {
        console.warn('[submitLead] Notification service returned status:', notifRes.status);
      }
    }).catch((err) => {
      console.warn('[submitLead] Failed to trigger lead-submitted notification:', err?.message);
    });

    if (flipbook) {
      await Flipbook.updateOne(
        { _id: flipbook._id },
        {
          $push: {
            collectedLeads: {
              leadId: newLead.leadId,
              submittedAt: newLead.submittedAt,
              data: leadData,
              viewerIp: detectedViewerIp
            }
          }
        }
      ).catch(() => {});
    }

    // A public submission cannot override recipients, templates or the sender.
    // Mail remains best-effort after lead persistence, independently of in-app notifications.
    const form = settingsDoc?.leadForm;
    const { rawId, customUserId } = getAuthUser(req);
    const isOwner = (rawId && rawId === String(flipbook?.userObjectID)) ||
      (customUserId && customUserId === flipbook?.userID);
    if (flipbook && !flipbook.trash && (flipbook.isPublished || isOwner) &&
        form?.enabled && form.leadNotification?.enabled !== false) {
      dispatchLeadEmail({ flipbook, form, leadData, newLead, savedOwnerEmail })
        .catch(() => console.warn('[Lead Email] Delivery failed'));
    }

    return res.status(200).json({
      success: true,
      message: 'Lead submitted successfully',
      leadId: newLead.leadId
    });
  } catch (err) {
    console.error('[Customized Editor] Error submitting lead:', err);
    return res.status(500).json({ success: false, message: 'Server error submitting lead', error: err.message });
  }
};

/**
 * GET /leads
 * Retrieve leads collected for the authenticated user's flipbooks.
 * Accessible strictly by userId.
 */
const getLeads = async (req, res) => {
  try {
    const authUser = getAuthUser(req);
    const userQuery = getUserQuery(req);
    const { v_id, page = 1, limit = 50 } = req.query;

    if (!userQuery) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const filter = { ...userQuery };
    if (v_id) {
      filter.v_id = v_id;
    }

    const skip = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);
    const [leads, total] = await Promise.all([
      Lead.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit, 10)),
      Lead.countDocuments(filter)
    ]);

    return res.status(200).json({
      success: true,
      leads,
      total,
      page: parseInt(page, 10),
      totalPages: Math.ceil(total / parseInt(limit, 10))
    });
  } catch (err) {
    console.error('[Customized Editor] Error getting leads:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve leads', error: err.message });
  }
};

/**
 * DELETE /leads/:leadId
 * Delete a lead record. Authorized by userId.
 */
const deleteLead = async (req, res) => {
  try {
    const userQuery = getUserQuery(req);
    const leadId = req.params?.leadId || req.body?.leadId;

    if (!leadId) {
      return res.status(400).json({ success: false, message: 'Missing leadId' });
    }

    const deleted = await Lead.findOneAndDelete({ ...userQuery, leadId });
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Lead not found or unauthorized' });
    }

    // Record lead deletion in backup database
    backupService.recordLeadDeletion(deleted, { req, reason: 'USER_DELETE' });

    return res.status(200).json({
      success: true,
      message: 'Lead deleted successfully'
    });
  } catch (err) {
    console.error('[Customized Editor] Error deleting lead:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete lead', error: err.message });
  }
};

/**
 * PATCH /leads/:leadId/status
 * Update lead status ('New', 'Contacted', 'Qualified', 'Converted', 'Lost')
 */
const updateLeadStatus = async (req, res) => {
  try {
    const userQuery = getUserQuery(req);
    const leadId = req.params?.leadId || req.body?.leadId;
    const { status } = req.body;

    const validStatuses = ['New', 'Contacted', 'Qualified', 'Converted', 'Lost'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }

    if (!leadId) {
      return res.status(400).json({ success: false, message: 'Missing leadId' });
    }

    const now = new Date();
    const timeFormatted = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const dateFormatted = now.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });

    // Check existing timeline
    const leadQuery = mongoose.Types.ObjectId.isValid(leadId)
      ? { $or: [{ leadId }, { _id: leadId }] }
      : { leadId };

    const existingLead = await Lead.findOne({ ...userQuery, ...leadQuery });
    if (!existingLead) {
      return res.status(404).json({ success: false, message: 'Lead not found or unauthorized' });
    }

    let initialTimeline = [];
    if (!Array.isArray(existingLead.timeline) || existingLead.timeline.length === 0) {
      const createdDate = existingLead.submittedAt || existingLead.createdAt || now;
      const cTime = new Date(createdDate).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      const cDate = new Date(createdDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
      initialTimeline = [
        {
          title: 'Form Submitted',
          subtitle: `${cDate} ${cTime}`,
          timestamp: createdDate
        },
        {
          title: 'Lead Created',
          subtitle: `${cDate} ${cTime}`,
          timestamp: createdDate
        }
      ];
    }

    const newTimelineItem = {
      title: 'Status Updated',
      subtitle: `${status} • ${dateFormatted} ${timeFormatted}`,
      timestamp: now
    };

    const finalTimeline = [...(existingLead.timeline && existingLead.timeline.length > 0 ? existingLead.timeline : initialTimeline), newTimelineItem];

    const updated = await Lead.findOneAndUpdate(
      { ...userQuery, ...leadQuery },
      {
        $set: {
          status,
          timeline: finalTimeline
        }
      },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Lead not found or unauthorized' });
    }

    return res.status(200).json({
      success: true,
      message: 'Lead status updated successfully',
      lead: updated
    });
  } catch (err) {
    console.error('[Customized Editor] Error updating lead status:', err);
    return res.status(500).json({ success: false, message: 'Failed to update lead status', error: err.message });
  }
};

/**
 * POST /leads/:leadId/notes
 * Add internal note to a lead
 */
const addLeadNote = async (req, res) => {
  try {
    const userQuery = getUserQuery(req);
    const leadId = req.params?.leadId;
    const { text } = req.body;

    if (!text || !text.trim()) {
      return res.status(400).json({ success: false, message: 'Note text required' });
    }

    const leadQuery = mongoose.Types.ObjectId.isValid(leadId)
      ? { $or: [{ leadId }, { _id: leadId }] }
      : { leadId };

    const updated = await Lead.findOneAndUpdate(
      { ...userQuery, ...leadQuery },
      {
        $push: {
          internalNotes: {
            noteId: crypto.randomBytes(4).toString('hex'),
            text: text.trim(),
            createdAt: new Date()
          }
        }
      },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Lead not found or unauthorized' });
    }

    return res.status(200).json({
      success: true,
      message: 'Note added successfully',
      lead: updated
    });
  } catch (err) {
    console.error('[Customized Editor] Error adding lead note:', err);
    return res.status(500).json({ success: false, message: 'Failed to add note', error: err.message });
  }
};

const updateLeadNote = async (req, res) => {
  try {
    const userQuery = getUserQuery(req);
    const { leadId, noteId } = req.params;
    const { text } = req.body;

    if (!text || !text.trim()) {
      return res.status(400).json({ success: false, message: 'Note text required' });
    }

    const leadQuery = mongoose.Types.ObjectId.isValid(leadId)
      ? { $or: [{ leadId }, { _id: leadId }] }
      : { leadId };

    const noteMatch = mongoose.Types.ObjectId.isValid(noteId)
      ? { $or: [{ 'internalNotes.noteId': noteId }, { 'internalNotes._id': noteId }] }
      : { 'internalNotes.noteId': noteId };

    const updated = await Lead.findOneAndUpdate(
      { ...userQuery, ...leadQuery, ...noteMatch },
      { $set: { 'internalNotes.$.text': text.trim() } },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Lead or note not found' });
    }

    return res.status(200).json({ success: true, message: 'Note updated successfully', lead: updated });
  } catch (err) {
    console.error('[Customized Editor] Error updating lead note:', err);
    return res.status(500).json({ success: false, message: 'Failed to update note', error: err.message });
  }
};

const deleteLeadNote = async (req, res) => {
  try {
    const userQuery = getUserQuery(req);
    const { leadId, noteId } = req.params;

    const leadQuery = mongoose.Types.ObjectId.isValid(leadId)
      ? { $or: [{ leadId }, { _id: leadId }] }
      : { leadId };

    const pullCondition = mongoose.Types.ObjectId.isValid(noteId)
      ? { $or: [{ noteId }, { _id: noteId }] }
      : { noteId };

    const updated = await Lead.findOneAndUpdate(
      { ...userQuery, ...leadQuery },
      { $pull: { internalNotes: pullCondition } },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Lead not found or unauthorized' });
    }

    return res.status(200).json({ success: true, message: 'Note deleted successfully', lead: updated });
  } catch (err) {
    console.error('[Customized Editor] Error deleting lead note:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete note', error: err.message });
  }
};

const addLeadActivity = async (req, res) => {
  try {
    const userQuery = getUserQuery(req);
    const { leadId } = req.params;
    const { title, subtitle, timestamp } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Activity title required' });
    }

    const leadQuery = mongoose.Types.ObjectId.isValid(leadId)
      ? { $or: [{ leadId }, { _id: leadId }] }
      : { leadId };

    const updated = await Lead.findOneAndUpdate(
      { ...userQuery, ...leadQuery },
      {
        $push: {
          timeline: {
            title: title.trim(),
            subtitle: subtitle || '',
            timestamp: timestamp ? new Date(timestamp) : new Date()
          }
        }
      },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Lead not found or unauthorized' });
    }

    return res.status(200).json({ success: true, message: 'Activity added successfully', lead: updated });
  } catch (err) {
    console.error('[Customized Editor] Error adding lead activity:', err);
    return res.status(500).json({ success: false, message: 'Failed to add activity', error: err.message });
  }
};

/**
 * POST /verify-credential
 * Public verification of password or access key for protected flipbooks
 */
const verifyCredential = async (req, res) => {
  try {
    const { v_id, input, mode } = req.body;

    if (!input) {
      return res.status(400).json({ success: false, message: 'Missing credential input' });
    }

    let settings = null;
    if (v_id) {
      settings = await CustomizedSettings.findOne({ v_id });
    }

    if (!settings || !settings.Visibility) {
      return res.status(404).json({ success: false, message: 'Flipbook protection settings not found' });
    }

    const vis = settings.Visibility;
    let isMatch = false;

    if (mode === 'accessKey') {
      isMatch = Boolean(vis.accessKey && (/^\$2[aby]\$/.test(vis.accessKey)
        ? await bcrypt.compare(input.trim(), vis.accessKey) : vis.accessKey === input.trim()));
    } else {
      // Password mode
      if (vis.password) {
        if (vis.password.startsWith('$2a$') || vis.password.startsWith('$2b$')) {
          isMatch = await bcrypt.compare(input, vis.password);
        } else {
          isMatch = (vis.password === input);
        }
      }
    }

    if (isMatch) {
      return res.status(200).json({
        success: true,
        message: 'Verification successful'
      });
    }

    return res.status(400).json({
      success: false,
      message: mode === 'accessKey' ? 'Current access key is incorrect.' : 'Current password is incorrect.'
    });
  } catch (err) {
    console.error('[Customized Editor] Error verifying credential:', err);
    return res.status(500).json({ success: false, message: 'Server error verifying credential', error: err.message });
  }
};

/**
 * GET /presets
 * Get saved presets for the user by userId
 */
const getUserPresets = async (req, res) => {
  try {
    const userQuery = getUserQuery(req);
    if (!userQuery) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const presets = await EditorPreset.find(userQuery).sort({ createdAt: -1 });
    return res.status(200).json({ success: true, presets });
  } catch (err) {
    console.error('[Customized Editor] Error getting presets:', err);
    return res.status(500).json({ success: false, message: 'Failed to get presets', error: err.message });
  }
};

/**
 * POST /presets
 * Save a new preset for the user by userId
 */
const saveUserPreset = async (req, res) => {
  try {
    const authUser = getAuthUser(req);
    const { presetName, settings, isDefault = false } = req.body;

    if (!authUser.objectId) {
      return res.status(401).json({ success: false, message: 'User authentication required' });
    }
    if (!presetName || !settings) {
      return res.status(400).json({ success: false, message: 'presetName and settings required' });
    }

    if (isDefault) {
      await EditorPreset.updateMany({ userId: authUser.objectId }, { $set: { isDefault: false } });
    }

    const preset = await EditorPreset.findOneAndUpdate(
      { userId: authUser.objectId, presetName: presetName.trim() },
      {
        $set: {
          userId: authUser.objectId,
          userID: authUser.customUserId,
          userEmail: authUser.emailId,
          presetName: presetName.trim(),
          settings,
          isDefault
        }
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    return res.status(200).json({
      success: true,
      message: 'Preset saved successfully',
      preset
    });
  } catch (err) {
    console.error('[Customized Editor] Error saving preset:', err);
    return res.status(500).json({ success: false, message: 'Failed to save preset', error: err.message });
  }
};

/**
 * POST /book-appearance
 * Update BookAppearance settings (including transparentSheets, hardcover, drop shadow, flip styles)
 */
const updateBookAppearance = async (req, res) => {
  try {
    const authUser = getAuthUser(req);
    const { v_id, BookAppearance, transparentSheets } = req.body;

    if (!v_id) {
      return res.status(400).json({ success: false, message: 'v_id is required' });
    }

    const defaults = getDefaultSettings();
    const owner = await Flipbook.findOne(ownedBook(req, { v_id })).select('userID').lean();
    if (!owner?.userID) return res.status(404).json({ success: false, message: 'Book not found' });
    const scope = { v_id, userID: owner.userID };
    const existing = await CustomizedSettings.findOne(scope);
    const currentApp = existing?.BookAppearance ? existing.BookAppearance.toObject() : defaults.BookAppearance;

    const incomingApp = BookAppearance || {};
    if (transparentSheets !== undefined) {
      incomingApp.transparentSheets = Array.isArray(transparentSheets) ? transparentSheets : [];
    }

    const mergedApp = {
      ...currentApp,
      ...incomingApp
    };

    if (incomingApp.transparentSheets !== undefined) {
      mergedApp.transparentSheets = incomingApp.transparentSheets;
    }

    let updated;
    const appearancePayload = {
      $set: {
        BookAppearance: mergedApp,
        ...(authUser.customUserId ? { userID: authUser.customUserId } : {}),
        ...(authUser.emailId ? { userEmail: authUser.emailId } : {})
      },
      $unset: { userId: 1, appearance: 1 }
    };

    try {
      updated = await CustomizedSettings.findOneAndUpdate(
        scope,
        appearancePayload,
        { new: true, upsert: true, setDefaultsOnInsert: true }
      );
    } catch (upsertErr) {
      if (upsertErr.code === 11000) {
        updated = await CustomizedSettings.findOneAndUpdate(
          scope,
          appearancePayload,
          { new: true }
        );
      } else {
        throw upsertErr;
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Book appearance updated successfully',
      BookAppearance: updated.BookAppearance
    });
  } catch (err) {
    console.error('[Customized Editor] Error updating book appearance:', err);
    return res.status(500).json({ success: false, message: 'Failed to update book appearance', error: err.message });
  }
};

/**
 * POST /book-appearance/transparent-sheet
 * Add or update a transparent sheet in BookAppearance.transparentSheets
 */
const saveTransparentSheet = async (req, res) => {
  try {
    const authUser = getAuthUser(req);
    const { v_id, sheet } = req.body;

    if (!v_id || !sheet) {
      return res.status(400).json({ success: false, message: 'v_id and sheet object are required' });
    }

    const defaults = getDefaultSettings();
    const owner = await Flipbook.findOne(ownedBook(req, { v_id })).select('userID').lean();
    if (!owner?.userID) return res.status(404).json({ success: false, message: 'Book not found' });
    const scope = { v_id, userID: owner.userID };
    const existing = await CustomizedSettings.findOne(scope);
    const currentApp = existing?.BookAppearance ? existing.BookAppearance.toObject() : defaults.BookAppearance;
    const sheets = Array.isArray(currentApp.transparentSheets) ? [...currentApp.transparentSheets] : [];

    const sheetId = sheet.id || Date.now();
    const index = sheets.findIndex(s => String(s.id) === String(sheetId));

    const normalizedSheet = {
      id: sheetId,
      page: sheet.page || 'Page 1',
      image: sheet.image || null,
      imageName: sheet.imageName || null,
      imageSize: sheet.imageSize || null,
      scale: sheet.scale !== undefined ? Number(sheet.scale) : 100,
      rotate: sheet.rotate !== undefined ? Number(sheet.rotate) : 0,
      opacity: sheet.opacity !== undefined ? Number(sheet.opacity) : 100,
      offsetX: sheet.offsetX !== undefined ? Number(sheet.offsetX) : 0,
      offsetY: sheet.offsetY !== undefined ? Number(sheet.offsetY) : 0,
      isExpanded: sheet.isExpanded !== undefined ? Boolean(sheet.isExpanded) : true
    };

    if (index >= 0) {
      sheets[index] = { ...sheets[index], ...normalizedSheet };
    } else {
      sheets.push(normalizedSheet);
    }

    currentApp.transparentSheets = sheets;

    let updated;
    const sheetPayload = {
      $set: {
        'BookAppearance.transparentSheets': sheets,
        ...(authUser.customUserId ? { userID: authUser.customUserId } : {}),
        ...(authUser.emailId ? { userEmail: authUser.emailId } : {})
      },
      $unset: { userId: 1, appearance: 1 }
    };

    try {
      updated = await CustomizedSettings.findOneAndUpdate(
        scope,
        sheetPayload,
        { new: true, upsert: true }
      );
    } catch (upsertErr) {
      if (upsertErr.code === 11000) {
        updated = await CustomizedSettings.findOneAndUpdate(
          scope,
          sheetPayload,
          { new: true }
        );
      } else {
        throw upsertErr;
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Transparent sheet saved successfully',
      transparentSheets: sheets,
      sheet: normalizedSheet
    });
  } catch (err) {
    console.error('[Customized Editor] Error saving transparent sheet:', err);
    return res.status(500).json({ success: false, message: 'Failed to save transparent sheet', error: err.message });
  }
};

/**
 * DELETE /book-appearance/transparent-sheet/:sheetId
 * or POST /book-appearance/delete-transparent-sheet
 * Delete a transparent sheet from BookAppearance.transparentSheets
 */
const deleteTransparentSheet = async (req, res) => {
  try {
    const authUser = getAuthUser(req);
    const v_id = req.body.v_id || req.query.v_id;
    const sheetId = req.params.sheetId || req.body.sheetId;

    if (!v_id || !sheetId) {
      return res.status(400).json({ success: false, message: 'v_id and sheetId are required' });
    }

    const owner = await Flipbook.findOne(ownedBook(req, { v_id })).select('userID').lean();
    if (!owner?.userID) return res.status(404).json({ success: false, message: 'Book not found' });
    const scope = { v_id, userID: owner.userID };
    const existing = await CustomizedSettings.findOne(scope);
    if (!existing || !existing.BookAppearance) {
      return res.status(404).json({ success: false, message: 'Settings not found' });
    }

    const currentSheets = Array.isArray(existing.BookAppearance.transparentSheets)
      ? existing.BookAppearance.transparentSheets
      : [];

    const sheetToDelete = currentSheets.find(s => String(s.id) === String(sheetId));
    const filteredSheets = currentSheets.filter(s => String(s.id) !== String(sheetId));

    if (
      sheetToDelete &&
      sheetToDelete.image &&
      (sheetToDelete.image.includes('/transparentSheet/') || sheetToDelete.image.includes('/customized_assets/'))
    ) {
      deleteAssetFile(sheetToDelete.image, getUserStorageFolder(req));
    }

    await CustomizedSettings.updateOne(
      scope,
      {
        $set: {
          'BookAppearance.transparentSheets': filteredSheets,
          ...(authUser.customUserId ? { userID: authUser.customUserId } : {}),
          ...(authUser.emailId ? { userEmail: authUser.emailId } : {})
        },
        $unset: { userId: 1, appearance: 1 }
      }
    );

    return res.status(200).json({
      success: true,
      message: 'Transparent sheet deleted successfully',
      transparentSheets: filteredSheets
    });
  } catch (err) {
    console.error('[Customized Editor] Error deleting transparent sheet:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete transparent sheet', error: err.message });
  }
};

/**
 * Helper to resolve flipbook by Visibility.shareId across collections
 */
const findBookByShareId = async (shareId) => {
  if (!shareId) return null;

  // 1. Primary: search CustomizedSettings collection by Visibility.shareId
  let customizedDoc = await CustomizedSettings.findOne({ 'Visibility.shareId': shareId });
  let book = null;

  if (customizedDoc) {
    book = await Flipbook.findOne({ v_id: customizedDoc.v_id });
  }

  // 2. Search Flipbook model by legacy fields
  if (!book) {
    book = await Flipbook.findOne({
      $or: [
        { 'Visibility.shareId': shareId },
        { 'share.shareId': shareId },
        { 'settings.Visibility.shareId': shareId },
        { 'settings.shareId': shareId }
      ]
    });
  }

  // 3. Fallback by v_id only if no shareId matched
  if (!book) {
    book = await Flipbook.findOne({ v_id: shareId });
  }

  if (book && !customizedDoc) {
    customizedDoc = await CustomizedSettings.findOne({ v_id: book.v_id });
  }

  if (book && customizedDoc) {
    const custObj = customizedDoc.toObject ? customizedDoc.toObject() : customizedDoc;
    book.Customized_Settings = {
      ...(book.Customized_Settings || {}),
      ...custObj,
      Visibility: custObj.Visibility || book.Customized_Settings?.Visibility
    };
    if (custObj.userEmail && !book.userEmail) {
      book.userEmail = custObj.userEmail;
    }
  }

  if (book && !book.userEmail && book.userObjectID) {
    try {
      const u = await User.findById(book.userObjectID).select('emailId').lean();
      if (u?.emailId) book.userEmail = u.emailId;
    } catch (_) {}
  }

  // Ensure shareId is distinct from v_id
  if (book) {
    if (!book.Customized_Settings) book.Customized_Settings = {};
    if (!book.Customized_Settings.Visibility) book.Customized_Settings.Visibility = {};
    if (!book.Customized_Settings.Visibility.shareId || book.Customized_Settings.Visibility.shareId === book.v_id) {
      const distinctShareId = crypto.randomBytes(8).toString('hex');
      book.Customized_Settings.Visibility.shareId = distinctShareId;
      CustomizedSettings.updateOne({ v_id: book.v_id }, { $set: { 'Visibility.shareId': distinctShareId } }).catch(() => {});
    }
  }

  return book;
};

/**
 * GET /api/flipbook/public/get/:shareId
 * Fetch specific flipbook content publicly for sharing or owner preview
 */
const getPublicBook = async (req, res) => {
  try {
    const { shareId } = req.params;
    if (!shareId) return res.status(400).json({ success: false, message: "Missing shareId" });

    let book = null;
    if (req.query.v_id) {
      const exactBook = await Flipbook.findOne({ v_id: String(req.query.v_id).trim() });
      if (exactBook) {
        book = exactBook;
        const custDoc = await CustomizedSettings.findOne({ v_id: exactBook.v_id });
        if (custDoc) {
          const custObj = custDoc.toObject ? custDoc.toObject() : custDoc;
          book.Customized_Settings = {
            ...(book.Customized_Settings || {}),
            ...custObj,
            Visibility: custObj.Visibility || book.Customized_Settings?.Visibility
          };
          if (custObj.userEmail && !book.userEmail) {
            book.userEmail = custObj.userEmail;
          }
        }
      }
    }
    if (!book) {
      book = await findBookByShareId(shareId);
    }

    const reqEmail = (req.user?.email || req.user?.emailId || '').trim().toLowerCase();
    const reqUserID = (req.user?.userID || '').trim();
    const reqUserId = (req.user?.userId || req.user?.id || req.user?._id || '').toString().trim();

    if (!book) {
      return res.status(404).json({ success: false, message: "Flipbook not found" });
    }

    const vis = book.Customized_Settings?.Visibility || book.share || {};

    const ownerUserID = (book.userID || '').trim();
    const ownerUserId = String(book.userObjectID || book.userId || '').trim();

    let isOwner = false;
    if (reqUserId && reqUserId === ownerUserID) isOwner = true;
    if (reqUserID && ownerUserID && reqUserID === ownerUserID) isOwner = true;
    if (reqUserId && ownerUserId && reqUserId === ownerUserId) isOwner = true;
    const accessMode = String(vis.access || vis.type || 'public').trim().toLowerCase();

    // Publication check (Owner can preview unpublished, public readers cannot)
    if (!isOwner && (!book.isPublished || book.trash)) {
      return res.status(403).json({
        success: false,
        message: "This Flipbook not Yet Published",
        isUnpublished: true
      });
    }

    if (!isOwner && !['public', 'private', 'password', 'password protect', 'invite_only', 'invite only access'].includes(accessMode)) {
      return res.status(403).json({ success: false, message: 'Access unavailable' });
    }
    // 1. Private access check
    if (accessMode.includes('private') && !isOwner) {
      return res.status(403).json({
        success: false,
        message: "This flipbook is private. It cannot be viewed via public link.",
        isPrivate: true,
        accessMode: 'private'
      });
    }

    // 2. Password Protect access check
    if (accessMode.includes('password') && !isOwner) {
      const inputKey = String(req.body?.accessKey || req.body?.password || req.query.accessKey || req.query.password || '').trim();
      const storedKey = String(vis.accessKey || vis.password || '').trim();
      let keyMatches = false;
      if (storedKey && inputKey && inputKey.length <= 256) {
        if (storedKey.startsWith('$2a$') || storedKey.startsWith('$2b$')) {
          try {
            keyMatches = await bcrypt.compare(inputKey, storedKey);
          } catch (e) {
            keyMatches = false;
          }
        } else {
          keyMatches = inputKey === storedKey;
        }
      }

      if (!keyMatches) {
        return res.status(401).json({
          success: false,
          message: "Invalid Access Key",
          isPasswordProtected: true,
          bookName: book.flipbookName,
          accessMode: 'password',
        });
      }
    }

    // 3. Invite Only Access check
    if (accessMode.includes('invite') && !isOwner) {
      const allowedEmails = (vis.inviteOnly?.emails || []).map(e => (typeof e === 'string' ? e : e?.email || '').toLowerCase());
      const allowedDomains = (vis.inviteOnly?.domains || []).map(d => (typeof d === 'string' ? d : d?.domain || '').toLowerCase());

      const userEmailLower = (reqEmail || '').toLowerCase();
      const userDomainLower = userEmailLower.includes('@') ? userEmailLower.split('@')[1] : '';

      const isEmailAllowed = allowedEmails.includes(userEmailLower);
      const isDomainAllowed = allowedDomains.some(dom => userDomainLower === dom || userDomainLower.endsWith('.' + dom));

      if (!userEmailLower || (!isEmailAllowed && !isDomainAllowed)) {
        return res.status(403).json({
          success: false,
          message: "Invite only access required",
          isInviteOnly: true,
          accessMode: 'invite',
        });
      }

      // Check Auto Expire timer
      const autoExpire = vis.inviteOnly?.autoExpire;
      if (autoExpire && autoExpire.enabled) {
        const rawGranted = autoExpire.grantedAt || autoExpire.createdAt || book.updatedAt || book.createdAt;
        if (rawGranted) {
          const grantedAt = new Date(rawGranted).getTime();
          const daysStr = String(autoExpire.days || '0');
          const daysMatch = daysStr.match(/(\d+)/);
          const daysNum = daysMatch ? parseInt(daysMatch[1], 10) : 0;
          const timeStr = String(autoExpire.time || '0');
          const timeMatch = timeStr.match(/(\d+)/);
          const timeNum = timeMatch ? parseInt(timeMatch[1], 10) : 0;
          let timeInMs = timeStr.toLowerCase().includes('hour') ? timeNum * 3600000 : timeNum * 60000;
          const totalAllowedMs = (daysNum * 86400000) + timeInMs;
          if (totalAllowedMs > 0 && (Date.now() - grantedAt) > totalAllowedMs) {
            return res.status(403).json({
              success: false,
              message: "Time Expired! The access time granted for this flipbook has expired.",
              isExpired: true,
              isInviteOnly: true,
              accessMode: 'invite',
            });
          }
        }
      }
    }

    // Populate page content from disk storage or MongoDB
    const storageRoot = getStorageRoot();
    const userFolders = Array.from(
      new Set(
        [
          book.userID,
          book.userId ? String(book.userId) : null,
          book.userEmail ? book.userEmail.replace(/[@.]/g, "_") : null,
        ].filter(Boolean)
      )
    );

    const safeBookName = book.flipbookName || book.v_id || 'flipbook';
    const safeSegment = value => typeof value === 'string' && value.trim() && !/^[.]+$|[/\\\0]/.test(value.trim());
    if (!safeSegment(safeBookName) || !safeSegment(book.v_id)) return res.sendStatus(404);
    const VIRTUAL_FOLDERS_SET = new Set(['recent book', 'recent books', 'public', 'all flipbooks', 'my flipbooks', 'trash']);
    const primaryFolder = resolveFolder(book.folderName);
    const rawFolders = Array.isArray(book.folderName) ? book.folderName.flat(Infinity) : [book.folderName];
    const folders = Array.from(
      new Set(
        ['My flipibooks', primaryFolder, ...rawFolders, 'default']
          .filter((f) => safeSegment(f) && !VIRTUAL_FOLDERS_SET.has(f.trim().toLowerCase()))
          .map((f) => String(f).trim())
      )
    );
    if (folders.length === 0) folders.push('My flipibooks', 'default');

    const bookNames = Array.from(
      new Set(
        [
          `${safeBookName}_${book.v_id}`,
          book.v_id,
          safeBookName,
          book.realName,
          book.title,
          book.Customized_Settings?.FlipbookInfo?.title,
          book.Customized_Settings?.FlipbookInfo?.bookName,
        ]
          .flat(Infinity)
          .filter(safeSegment)
          .map((bn) => String(bn).trim())
      )
    );

    const candidateDirs = [];
    for (const uf of userFolders) {
      if (!uf || typeof uf !== 'string') continue;
      for (const f of folders) {
        if (!f || typeof f !== 'string') continue;
        for (const bn of bookNames) {
          if (!bn || typeof bn !== 'string') continue;
          candidateDirs.push(
            path.join(storageRoot, "clientAssets", uf, "books", f, bn),
            path.join(storageRoot, "clientAssets", uf, "books", bn),
            path.join(storageRoot, uf, "books", f, bn),
            path.join(storageRoot, uf, "books", bn),
            path.join(storageRoot, uf, f, bn),
            path.join(storageRoot, uf, bn),
            path.join(storageRoot, "flipbooks", uf, f, bn),
            path.join(storageRoot, "flipbooks", uf, bn)
          );
        }
      }
    }

    // Scan nested user books subdirectories (matching bookController.getBook, including clientAssets)
    for (const uf of userFolders) {
      for (const booksBase of [path.join(storageRoot, "clientAssets", uf, "books"), path.join(storageRoot, uf, "books")]) {
        if (fs.existsSync(booksBase)) {
          try {
            const subdirs = fs.readdirSync(booksBase);
            for (const sd of subdirs) {
              const fullSd = path.join(booksBase, sd);
              try {
                if (fs.statSync(fullSd).isDirectory()) {
                  for (const bn of bookNames) {
                    const nestedBook = path.join(fullSd, bn);
                    if (fs.existsSync(nestedBook)) candidateDirs.unshift(nestedBook);
                  }
                  const sdLower = sd.toLowerCase();
                  if (bookNames.some((bn) => sdLower === bn.toLowerCase())) {
                    candidateDirs.unshift(fullSd);
                  }
                }
              } catch (_) {}
            }
          } catch (_) {}
        }
      }
    }

    let primaryBookDir = null;
    for (const candDir of candidateDirs) {
      try {
        if (fs.existsSync(path.join(candDir, "pages")) || fs.existsSync(path.join(candDir, "manifest.json"))) {
          primaryBookDir = candDir;
          break;
        }
      } catch (_) {}
    }

    const dirsToSearch = primaryBookDir
      ? [primaryBookDir, ...candidateDirs.filter((d) => d !== primaryBookDir)]
      : candidateDirs;

    const sanitizedEmail = (book.userEmail || '').replace(/[@.]/g, '_');
    let effectiveUserFolder = book.userID || sanitizedEmail;
    const canonicalFolder = (primaryFolder === 'default' || primaryFolder.toLowerCase() === 'my flipbooks') ? 'My flipibooks' : primaryFolder;
    for (const uf of userFolders) {
      if (fs.existsSync(path.join(storageRoot, 'clientAssets', uf, 'books', canonicalFolder, safeBookName))) {
        effectiveUserFolder = uf;
        break;
      }
      if (fs.existsSync(path.join(storageRoot, uf, 'books', primaryFolder, safeBookName))) {
        effectiveUserFolder = uf;
        break;
      }
      if (fs.existsSync(path.join(storageRoot, uf, primaryFolder, safeBookName))) {
        effectiveUserFolder = uf;
        break;
      }
    }
    let resolvedBaseUrl = `/storage/clientAssets/${effectiveUserFolder}/books/${canonicalFolder}/${safeBookName}/`;
    for (const candDir of dirsToSearch) {
      if (fs.existsSync(candDir)) {
        const rel = path.relative(storageRoot, candDir).split(path.sep).join('/');
        if (rel && !rel.startsWith('..')) {
          resolvedBaseUrl = `/storage/${rel}/`;
          break;
        }
      }
    }

    const sortedRawPages = (book.pages || []).slice().sort(
      (a, b) => (Number(a.pageNumber) || 0) - (Number(b.pageNumber) || 0)
    );

    let populatedPages = sortedRawPages.map((p) => {
      const pageObj = p.toObject ? p.toObject() : { ...p };
      let pageContent = "";
      let pageBaseUrl = resolvedBaseUrl;

      for (const candDir of dirsToSearch) {
        const candidateFiles = [
          pageObj.fileName ? path.join(candDir, "pages", pageObj.fileName) : null,
          pageObj.name ? path.join(candDir, "pages", `${pageObj.name}.svg`) : null,
          path.join(candDir, "pages", `${pageObj.pageNumber}.svg`),
          path.join(candDir, "pages", `Page ${pageObj.pageNumber}.svg`),
          path.join(candDir, `Page ${pageObj.pageNumber}.html`),
        ].filter(Boolean);

        for (const fPath of candidateFiles) {
          // NEVER read binary image files as UTF-8 text (e.g. .webp, .png, .jpg)
          if (/\.(webp|png|jpe?g|gif|bmp|ico)$/i.test(fPath)) {
            continue;
          }
          if (fs.existsSync(fPath)) {
            try {
              const str = fs.readFileSync(fPath, "utf8");
              if (str && str.trim()) {
                pageContent = str;
                const rel = path.relative(storageRoot, candDir).split(path.sep).join('/');
                if (rel && !rel.startsWith('..')) pageBaseUrl = `/storage/${rel}/`;
                break;
              }
            } catch (e) {}
          }
        }
        if (pageContent) break;
      }

      if (!pageContent) {
        pageContent = pageObj.content || pageObj.html || "";
      }

      // Fallback: if pageContent is still empty, check for raster page images (webp/png/jpg) on disk or pageObj.imageUrl
      if (!pageContent) {
        const pNum = pageObj.pageNumber || pageObj.id || 1;
        let resolvedImgUrl = pageObj.imageUrl || "";
        if (!resolvedImgUrl) {
          const imgCandidates = [
            pageObj.fileName && /\.(webp|png|jpe?g)$/i.test(pageObj.fileName) ? `pages/${pageObj.fileName}` : null,
            `pages/webp_page/${pNum}.webp`,
            `pages/webp_page/page_${pNum}.webp`,
            `pages/${pNum}.webp`,
            `pages/Page ${pNum}.webp`,
          ].filter(Boolean);

          for (const candDir of dirsToSearch) {
            for (const relImg of imgCandidates) {
              const absImg = path.join(candDir, relImg);
              if (fs.existsSync(absImg)) {
                const relDir = path.relative(storageRoot, candDir).split(path.sep).join('/');
                if (relDir && !relDir.startsWith('..')) {
                  resolvedImgUrl = `/storage/${relDir}/${relImg}`;
                  break;
                }
              }
            }
            if (resolvedImgUrl) break;
          }
        }
        if (resolvedImgUrl) {
          const w = pageObj.width || 210;
          const h = pageObj.height || 297;
          pageContent = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${w} ${h}" width="100%" height="100%" style="overflow: visible"><g id="g-page-${pNum}" data-name="Page ${pNum}"><image id="img-page-${pNum}" x="0" y="0" width="${w}" height="${h}" href="${resolvedImgUrl}" xlink:href="${resolvedImgUrl}" preserveAspectRatio="none" style="image-rendering: -webkit-optimize-contrast; image-rendering: high-quality;" /></g></svg>`;
        }
      }

      if (pageContent && pageBaseUrl) {
        pageContent = pageContent.replace(/(src|href|xlink:href)=(['"])(?:\.\.\/|\.\/)?assets\//gi, `$1=$2${pageBaseUrl}assets/`);
      }

      const cleanName = String(pageObj.name || "").replace(/[\\/:*?"<>|]/g, "").trim();
      const resolvedFileName = pageObj.fileName || (cleanName ? (cleanName.endsWith(".svg") ? cleanName : `${cleanName}.svg`) : `${pageObj.pageNumber}.svg`);

      return {
        id: pageObj.pageNumber,
        ...pageObj,
        fileName: resolvedFileName,
        content: pageContent,
        html: pageContent,
      };
    });

    // Seamlessly hydrate extracted WebP pages from manifest.json if present on disk
    try {
      let manifestData = null;
      for (const candDir of dirsToSearch) {
        const mPath = path.join(candDir, 'manifest.json');
        if (fs.existsSync(mPath)) {
          manifestData = JSON.parse(fs.readFileSync(mPath, 'utf8'));
          break;
        }
      }
      if (!manifestData) {
        for (const uf of userFolders) {
          const candManifests = [
            path.join(storageRoot, 'clientAssets', uf, 'books', canonicalFolder, safeBookName, 'manifest.json'),
            path.join(storageRoot, 'clientAssets', uf, 'books', 'My flipibooks', safeBookName, 'manifest.json'),
            path.join(storageRoot, 'clientAssets', uf, 'books', 'default', safeBookName, 'manifest.json'),
            path.join(storageRoot, 'clientAssets', uf, 'books', book.v_id, 'manifest.json'),
            path.join(storageRoot, 'clientAssets', uf, 'books', 'My flipibooks', book.v_id, 'manifest.json'),
            path.join(storageRoot, 'clientAssets', uf, 'books', 'default', book.v_id, 'manifest.json'),
            path.join(storageRoot, uf, 'books', primaryFolder, safeBookName, 'manifest.json'),
            path.join(storageRoot, uf, 'books', 'default', safeBookName, 'manifest.json'),
            path.join(storageRoot, uf, 'books', book.v_id, 'manifest.json'),
            path.join(storageRoot, uf, 'books', 'default', book.v_id, 'manifest.json')
          ];
          for (const mPath of candManifests) {
            if (fs.existsSync(mPath)) {
              manifestData = JSON.parse(fs.readFileSync(mPath, 'utf8'));
              break;
            }
          }
          if (manifestData) break;
        }
      }

      if (manifestData && Array.isArray(manifestData.pages) && manifestData.pages.length > 0) {
        const defaultBaseUrl = `/storage/clientAssets/${effectiveUserFolder}/books/${canonicalFolder}/${safeBookName}/pages/webp_page/`;
        const mBaseUrl = manifestData.baseUrl || defaultBaseUrl;
        const totalManifestPages = manifestData.pages.length;

        const existingMap = new Map();
        populatedPages.forEach(p => {
          const pNum = Number(p.pageNumber || p.id);
          if (pNum) existingMap.set(pNum, p);
        });

        const merged = [];
        for (let i = 1; i <= totalManifestPages; i++) {
          const ep = existingMap.get(i);
          const hasRealContent = ep && ep.content && !ep.content.includes('generateSkeletonPageSvg') && !ep.content.includes('createDefaultPageData') && !ep.isPlaceholder;
          if (hasRealContent) {
            merged.push(ep);
          } else {
            const mp = manifestData.pages[i - 1] || {};
            const pNum = mp.pageNumber || i;
            const w = mp.width || manifestData.width || 210;
            const h = mp.height || manifestData.height || 297;
            const pageImgUrl = `${mBaseUrl}${mp.image || `${pNum}.webp`}`;
            const pageHtml = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${w} ${h}" width="100%" height="100%" style="overflow: visible"><g id="g-page-${pNum}" data-name="Page ${pNum}"><image id="img-page-${pNum}" x="0" y="0" width="${w}" height="${h}" href="${pageImgUrl}" xlink:href="${pageImgUrl}" preserveAspectRatio="none" style="image-rendering: -webkit-optimize-contrast; image-rendering: high-quality;" /></g></svg>`;
            merged.push({
              ...(ep || {}),
              id: ep?.id || pNum,
              pageNumber: ep?.pageNumber || pNum,
              name: ep?.name || `Page ${pNum}`,
              fileName: `Page ${pNum}.svg`,
              imageUrl: pageImgUrl,
              content: pageHtml,
              html: pageHtml,
              isPlaceholder: false
            });
          }
        }
        populatedPages = merged;
      }
    } catch (mErr) {
      console.warn('[customizedEditorController] Manifest merge warning:', mErr.message);
    }

    const docFlipbookInfo = book.Customized_Settings?.FlipbookInfo || {};
    const { signViewerMedia, grantReader } = require('../../../../shared/utils/readerGrant');
    const docSettings = signViewerMedia(viewerSettings(book.Customized_Settings, vis), userFolders);
    const ratings = Array.isArray(book.bookRating) ? book.bookRating : [];
    const totalRatings = ratings.length;
    const avgRating = totalRatings > 0
      ? Number((ratings.reduce((sum, r) => sum + (r.ratingValue || 0), 0) / totalRatings).toFixed(1))
      : 0;

    const accurateViews = (Array.isArray(book.viewers) && book.viewers.length > 0)
      ? book.viewers.length
      : (typeof book.viewsCount === 'number' ? book.viewsCount : 0);

    // Publisher: the name the creator saved, else the owner's account name — never their email
    const emailLocal = book.userEmail ? String(book.userEmail).split('@')[0] : '';
    const savedPublisher = String(docFlipbookInfo.publisher || '').trim();
    let ownerName = '';
    if (book.userEmail) {
      try {
        const owner = await User.findOne({ emailId: String(book.userEmail).toLowerCase() }).select('name').lean();
        ownerName = String(owner?.name || '').trim();
      } catch (e) {
        console.warn('[customizedEditorController] Publisher lookup failed:', e.message);
      }
    }
    const savedIsEmailDerived = !savedPublisher || savedPublisher.includes('@') || savedPublisher === emailLocal;
    const publisherName = (!savedIsEmailDerived && savedPublisher) || ownerName || 'FlipiBook';

    res.setHeader('Cache-Control', 'private, no-store');
    grantReader(req, res, resolvedBaseUrl, userFolders);
    const flipbookInfoObj = {
      ...publicFields(docFlipbookInfo),
      flipbookName: book.flipbookName,
      folderName: primaryFolder,
      v_id: book.v_id,
      baseUrl: resolvedBaseUrl,
      publisher: publisherName,
      category: docFlipbookInfo.category || 'General',
      language: docFlipbookInfo.language || 'English',
      quotes: docFlipbookInfo.quotes || '',
      about: docFlipbookInfo.about || '',
      viewsCount: accurateViews,
      addedToShelfCount: book.addedToShelfCount || 0,
      createdAt: book.createdAt,
      publishedAt: docFlipbookInfo.publishedAt || book.updatedAt || book.createdAt
    };

    const ownerCanRemoveWm = await canOwnerRemoveLayoutWatermark({
      userObjectID: book.userId,
      userID: book.userID,
      emailId: book.userEmail
    });
    if (!ownerCanRemoveWm && docSettings?.otherSetup?.hideProductWatermark === true) {
      docSettings.otherSetup = { ...docSettings.otherSetup, hideProductWatermark: false };
    }

    res.status(200).json({
      success: true,
      v_id: book.v_id,
      flipbookName: book.flipbookName,
      folderName: primaryFolder,
      isOwner,
      pages: populatedPages,
      Customized_Settings: docSettings,
      settings: docSettings,
      Visibility: docSettings.Visibility,
      share: docSettings.Visibility,
      isPublished: Boolean(book.isPublished),
      FlipbookInfo: flipbookInfoObj,
      meta: flipbookInfoObj,
      viewsCount: accurateViews,
      addedToShelfCount: book.addedToShelfCount || 0,
      bookRating: ratings.map(rating => publicFields(rating.toObject?.() || rating)),
      averageRating: avgRating,
      totalRatings: totalRatings,
      publisher: publisherName,
      createdAt: book.createdAt,
      publishedAt: docFlipbookInfo.publishedAt || book.updatedAt || book.createdAt
    });
  } catch (err) {
    console.error("[Customized Editor] Error in getPublicBook:", err);
    res.status(500).json({ success: false, message: "Server error fetching public flipbook" });
  }
};

/**
 * POST /public/view/:shareId
 * Record unique view count for flipbook
 */
const recordPublicView = async (req, res) => {
  try {
    const { shareId } = req.params;
    const { viewerId, userEmail } = req.body;
    const book = await findBookByShareId(shareId);
    if (!book?.isPublished || book.trash || String(book.Customized_Settings?.Visibility?.access || book.share?.access || 'public').toLowerCase() !== 'public') {
      return res.status(404).json({ success: false, message: 'Book not found' });
    }
    if (!book) return res.status(404).json({ success: false, message: "Book not found" });

    if (!Array.isArray(book.viewers)) book.viewers = [];
    const identifier = viewerId || userEmail;
    if (identifier && !book.viewers.includes(identifier)) {
      book.viewers.push(identifier);
    }
    book.viewsCount = Math.max((book.viewsCount || 0) + 1, book.viewers.length);
    await book.save();
    res.json({ success: true, viewsCount: book.viewsCount });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * POST /public/rate/:shareId
 * Submit or update a public rating and review
 */
const submitPublicRating = async (req, res) => {
  try {
    const { shareId } = req.params;
    const { ratingId, name, ratingValue, review, userEmail, profileImgUrl } = req.body;
    const book = await findBookByShareId(shareId);
    if (!book?.isPublished || book.trash || String(book.Customized_Settings?.Visibility?.access || book.share?.access || 'public').toLowerCase() !== 'public') {
      return res.status(404).json({ success: false, message: 'Book not found' });
    }
    if (!book) return res.status(404).json({ success: false, message: "Book not found" });

    if (!Array.isArray(book.bookRating)) book.bookRating = [];
    if (ratingId) {
      const existing = book.bookRating.find(r => String(r._id) === String(ratingId));
      if (existing) {
        existing.name = name;
        existing.ratingValue = Number(ratingValue);
        existing.review = review;
        if (userEmail) existing.userEmail = userEmail;
        if (profileImgUrl) existing.profileImgUrl = profileImgUrl;
      }
    } else {
      book.bookRating.push({
        name,
        ratingValue: Number(ratingValue),
        review: review || '',
        userEmail,
        profileImgUrl,
        createdAt: new Date()
      });
    }

    const total = book.bookRating.length;
    const avg = total > 0 ? Number((book.bookRating.reduce((sum, r) => sum + (r.ratingValue || 0), 0) / total).toFixed(1)) : 0;
    book.averageRating = avg;
    book.totalRatings = total;
    book.markModified && book.markModified('bookRating');
    await book.save();

    if (!ratingId) {
      Promise.resolve().then(async () => {
        let ownerEmail = book.userEmail || '';
        if (!ownerEmail && book.userObjectID) {
          const owner = await User.findById(book.userObjectID).select('emailId').lean();
          ownerEmail = owner?.emailId || '';
        }
        if (!ownerEmail) return;

        const bookIdentifier = book.Customized_Settings?.Visibility?.shareId || book.share?.shareId || shareId || book.v_id || '';
        const notifServiceUrl = process.env.NOTIFICATION_SERVICE_URL || 'http://127.0.0.1:5010';
        const notifRes = await fetch(`${notifServiceUrl}/api/notifications/internal/book-review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ownerEmail,
            reviewerEmail: userEmail || '',
            reviewerName: name || '',
            reviewerPicture: profileImgUrl || null,
            bookId: book.v_id || shareId || '',
            bookTitle: book.flipbookName || 'Flipbook',
            bookUrl: bookIdentifier ? `/share/${bookIdentifier}` : '',
            ratingValue,
            review: review || ''
          }),
          signal: AbortSignal.timeout(3000)
        });
        if (!notifRes.ok) {
          console.warn('[submitPublicRating] Notification service returned status:', notifRes.status);
        }
      }).catch((err) => {
        console.warn('[submitPublicRating] Failed to trigger book-review notification:', err?.message);
      });
    }

    res.json({ success: true, bookRating: book.bookRating, averageRating: avg, totalRatings: total });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * PUT /public/rate/:shareId/:ratingId
 */
const updatePublicRating = async (req, res) => {
  return submitPublicRating(req, res);
};

/**
 * DELETE /public/rate/:shareId/:ratingId
 */
const deletePublicRating = async (req, res) => {
  try {
    const { shareId, ratingId } = req.params;
    const book = await findBookByShareId(shareId);
    if (!book) return res.status(404).json({ success: false, message: "Book not found" });

    if (Array.isArray(book.bookRating)) {
      book.bookRating = book.bookRating.filter(r => String(r._id) !== String(ratingId));
      const total = book.bookRating.length;
      const avg = total > 0 ? Number((book.bookRating.reduce((sum, r) => sum + (r.ratingValue || 0), 0) / total).toFixed(1)) : 0;
      book.averageRating = avg;
      book.totalRatings = total;
      book.markModified && book.markModified('bookRating');
      await book.save();
      return res.json({ success: true, bookRating: book.bookRating, averageRating: avg, totalRatings: total });
    }
    res.json({ success: true, bookRating: [], averageRating: 0, totalRatings: 0 });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Helper to resolve the best cover image URL for a given book / share
 */
const resolveCoverImageUrl = async (book, req) => {
  if (!book) return null;
  const storageRoot = getStorageRoot();
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:8000';
  const protoHeader = req.get('x-forwarded-proto') || req.protocol || 'http';
  const protocol = protoHeader.split(',')[0].trim();
  const baseUrl = `${protocol}://${host}`;

  // 1. Direct coverPicture object
  const cp = book.coverPicture ||
    book.Customized_Settings?.coverPicture ||
    book.Customized_Settings?.FlipbookInfo?.coverPicture ||
    book.Customized_Settings?.otherSetup?.coverPicture ||
    book.settings?.coverPicture ||
    book.settings?.othersetup?.coverPicture ||
    book.settings?.FlipbookInfo?.coverPicture ||
    null;

  if (cp?.url && typeof cp.url === 'string' && cp.url.trim()) {
    const raw = cp.url.trim();
    if (/^https?:\/\//i.test(raw)) return raw;
    return `${baseUrl}${raw.startsWith('/') ? '' : '/'}${raw}`;
  }

  // 2. Flipbook thumbnail
  const thumb = book.thumbnail || book.Customized_Settings?.thumbnail || null;
  if (thumb && typeof thumb === 'string' && thumb.trim()) {
    const raw = thumb.trim();
    if (/^https?:\/\//i.test(raw)) return raw;
    return `${baseUrl}${raw.startsWith('/') ? '' : '/'}${raw}`;
  }

  // 3. Inspect page 1 content or disk webp
  const page1 = Array.isArray(book.pages) && book.pages[0];
  const pageContent = page1?.content || page1?.html || '';
  if (pageContent) {
    const imgMatch = pageContent.match(/(?:href|src)=["']([^"']+\.(?:webp|png|jpe?g|svg)[^"']*)["']/i);
    if (imgMatch && imgMatch[1]) {
      const raw = imgMatch[1].trim();
      if (/^https?:\/\//i.test(raw)) return raw;
      return `${baseUrl}${raw.startsWith('/') ? '' : '/'}${raw}`;
    }
  }

  // 4. Look on disk for webp_page/1.webp or 1.webp
  const sanitizedEmail = (book.userEmail || '').replace(/[@.]/g, '_');
  const userFolders = Array.from(new Set([book.userID, book.userId ? String(book.userId) : null, sanitizedEmail].filter(Boolean)));
  const primaryFolder = resolveFolder(book.folderName || book.folder || 'default');
  const safeBookName = (book.realName || book.flipbookName || '').trim();

  const canonicalFolder = (primaryFolder === 'default' || primaryFolder.toLowerCase() === 'my flipbooks') ? 'My flipibooks' : primaryFolder;

  for (const uf of userFolders) {
    const candPaths = [
      path.join(storageRoot, 'clientAssets', uf, 'books', canonicalFolder, safeBookName, 'pages', 'webp_page', '1.webp'),
      path.join(storageRoot, 'clientAssets', uf, 'books', 'My flipibooks', safeBookName, 'pages', 'webp_page', '1.webp'),
      path.join(storageRoot, 'clientAssets', uf, 'books', 'default', safeBookName, 'pages', 'webp_page', '1.webp'),
      path.join(storageRoot, 'clientAssets', uf, 'books', canonicalFolder, safeBookName, 'pages', '1.webp'),
      path.join(storageRoot, 'clientAssets', uf, 'books', safeBookName, 'pages', 'webp_page', '1.webp'),
      path.join(storageRoot, uf, 'books', primaryFolder, safeBookName, 'pages', 'webp_page', '1.webp'),
      path.join(storageRoot, uf, 'books', 'default', safeBookName, 'pages', 'webp_page', '1.webp'),
      path.join(storageRoot, uf, 'books', primaryFolder, safeBookName, 'pages', '1.webp'),
      path.join(storageRoot, uf, 'books', safeBookName, 'pages', 'webp_page', '1.webp')
    ];
    for (const cpPath of candPaths) {
      if (fs.existsSync(cpPath)) {
        const rel = path.relative(storageRoot, cpPath).replace(/\\/g, '/');
        return `${baseUrl}/storage/${encodeURI(rel)}`;
      }
    }
  }

  return null;
};

/**
 * GET /preview-image/:shareId
 * Returns a high-res cover picture / preview image for OpenGraph / WhatsApp / Twitter
 */
const getPreviewImage = async (req, res) => {
  try {
    const { shareId } = req.params;
    const book = await findBookByShareId(shareId);
    if (!book?.isPublished || book.trash || String(book.Customized_Settings?.Visibility?.access || book.share?.access || 'public').toLowerCase() !== 'public') {
      return res.status(404).json({ success: false, message: 'Book not found' });
    }
    if (!book) {
      return res.status(404).json({ success: false, message: 'Book not found' });
    }

    // 1. Try to find existing image URL and redirect or pipe
    const resolvedUrl = await resolveCoverImageUrl(book, req);
    if (resolvedUrl) {
      // Check if it's local storage path
      if (resolvedUrl.includes('/storage/')) {
        const storageRoot = getStorageRoot();
        const relPath = decodeURIComponent(resolvedUrl.split('/storage/')[1]);
        const absPath = await fs.promises.realpath(path.resolve(storageRoot, relPath)).catch(() => null);
        const ownerRoot = path.resolve(storageRoot, String(book.userID));
        const clientRoot = path.resolve(storageRoot, 'clientAssets', String(book.userID));
        if (!absPath || ![ownerRoot, clientRoot].some(root => absPath.startsWith(root + path.sep)) ||
            !/\.(?:png|jpe?g|svg|webp)$/i.test(absPath)) return res.sendStatus(404);
        res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
        if (fs.existsSync(absPath)) {
          const ext = path.extname(absPath).toLowerCase();
          const mime = ext === '.webp' ? 'image/webp' : ext === '.png' ? 'image/png' : ext === '.svg' ? 'image/svg+xml' : 'image/jpeg';
          res.setHeader('Content-Type', mime);
          res.setHeader('Cache-Control', 'public, max-age=86400');
          return fs.createReadStream(absPath).pipe(res);
        }
      }
      return res.redirect(resolvedUrl);
    }

    // 2. Dynamic generation using node-canvas
    let Canvas;
    try {
      Canvas = require('canvas');
    } catch (e) {
      Canvas = null;
    }

    if (Canvas && Canvas.createCanvas) {
      const width = 1200;
      const height = 630;
      const cv = Canvas.createCanvas(width, height);
      const ctx = cv.getContext('2d');

      const cp = book.coverPicture || book.Customized_Settings?.coverPicture || {};
      const bgColor = cp.bgColor || '#1E293B';

      // Background
      ctx.fillStyle = bgColor.includes('gradient') ? '#1E293B' : (bgColor || '#1E293B');
      ctx.fillRect(0, 0, width, height);

      // Gradient accent footer
      const grad = ctx.createLinearGradient(0, height - 120, width, height);
      grad.addColorStop(0, '#4A3AFF');
      grad.addColorStop(1, '#00D2FF');
      ctx.fillStyle = grad;
      ctx.fillRect(0, height - 12, width, 12);

      // Book Title
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 54px sans-serif';
      const title = book.flipbookName || 'Interactive Flipbook';
      ctx.fillText(title.length > 38 ? title.substring(0, 35) + '...' : title, 70, 240);

      // Subtitle / Quotes / Text
      const text1 = cp.text1 || book.Customized_Settings?.FlipbookInfo?.quotes || 'Experience content in realistic 3D';
      ctx.fillStyle = '#94A3B8';
      ctx.font = '30px sans-serif';
      ctx.fillText(text1.length > 55 ? text1.substring(0, 52) + '...' : text1, 70, 310);

      // Branding badge
      ctx.fillStyle = '#4A3AFF';
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(70, 80, 180, 50, 10) : ctx.rect(70, 80, 180, 50);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('FLIPIBOOK', 96, 113);

      const buf = cv.toBuffer('image/jpeg', { quality: 0.92 });
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(buf);
    }

    res.status(404).send('No cover image available');
  } catch (err) {
    console.error('[Preview Image Error]:', err);
    res.status(500).send('Error generating preview image');
  }
};

/**
 * GET /preview-card/:shareId
 * Returns full OpenGraph HTML for crawlers and scrapers (WhatsApp, FB, Twitter/X, etc.)
 */
const getPreviewCard = async (req, res) => {
  try {
    const { shareId } = req.params;
    const book = await findBookByShareId(shareId);
    if (!book?.isPublished || book.trash || String(book.Customized_Settings?.Visibility?.access || book.share?.access || 'public').toLowerCase() !== 'public') {
      return res.status(404).json({ success: false, message: 'Book not found' });
    }
    if (!book) {
      return res.status(404).send('<!DOCTYPE html><html><head><title>Flipbook Not Found</title></head><body><h1>Flipbook Not Found</h1></body></html>');
    }

    const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:8000';
    const protoHeader = req.get('x-forwarded-proto') || req.protocol || 'http';
    const protocol = protoHeader.split(',')[0].trim();
    const origin = `${protocol}://${host}`;

    const clientOrigin = (process.env.CLIENT_URL || origin).replace(/\/+$/, '');
    const canonicalShareUrl = `${clientOrigin}/share/${shareId}`;

    const bookTitle = (book.flipbookName || 'Interactive Flipbook').trim();
    const docInfo = book.Customized_Settings?.FlipbookInfo || {};
    const cp = book.coverPicture || book.Customized_Settings?.coverPicture || {};
    const bookDesc = (docInfo.quotes || cp.text1 || docInfo.about || 'View and interact with this flipbook online on FlipiBook.').replace(/"/g, '&quot;').trim();

    // Cover image URL
    let coverImgUrl = await resolveCoverImageUrl(book, req);
    if (!coverImgUrl) {
      coverImgUrl = `${origin}/api/customized-editor/preview-image/${shareId}`;
    }

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${bookTitle} | FlipiBook</title>
  <meta name="description" content="${bookDesc}">

  <!-- OpenGraph / Facebook / WhatsApp / LinkedIn -->
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="FlipiBook">
  <meta property="og:url" content="${canonicalShareUrl}">
  <meta property="og:title" content="${bookTitle}">
  <meta property="og:description" content="${bookDesc}">
  <meta property="og:image" content="${coverImgUrl}">
  <meta property="og:image:secure_url" content="${coverImgUrl}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:type" content="image/jpeg">

  <!-- Twitter / X Card -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:domain" content="${host}">
  <meta name="twitter:url" content="${canonicalShareUrl}">
  <meta name="twitter:title" content="${bookTitle}">
  <meta name="twitter:description" content="${bookDesc}">
  <meta name="twitter:image" content="${coverImgUrl}">

  <meta name="theme-color" content="#4A3AFF">
  <meta http-equiv="refresh" content="0;url=${canonicalShareUrl}">
</head>
<body style="font-family:sans-serif;text-align:center;padding:50px;">
  <h2>Redirecting to ${bookTitle}...</h2>
  <p><a href="${canonicalShareUrl}">Click here if not redirected automatically</a></p>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(html);
  } catch (err) {
    console.error('[Preview Card Error]:', err);
    res.status(500).send('Error generating link preview');
  }
};

module.exports = {
  getStatus,
  checkAuth,
  getSettings,
  getPublicSettings,
  updateSettings,
  resetSettings,
  uploadCustomizedAsset,
  deleteCustomizedAsset,
  getUserAssets,
  getBackgroundAssets,
  copyThemeAsset,
  submitLead,
  getLeads,
  updateLeadStatus,
  addLeadNote,
  updateLeadNote,
  deleteLeadNote,
  addLeadActivity,
  deleteLead,
  verifyCredential,
  sendVisibilityOtp,
  verifyVisibilityOtp,
  getUserPresets,
  saveUserPreset,
  updateBookAppearance,
  saveTransparentSheet,
  deleteTransparentSheet,
  findBookByShareId,
  getPublicBook,
  getPreviewImage,
  getPreviewCard,
  resolveCoverImageUrl,
  recordPublicView,
  submitPublicRating,
  updatePublicRating,
  deletePublicRating,
  saveBookInfo: bookInfoController.saveBookInfo,
  getBookInfo: bookInfoController.getBookInfo,
  saveCoverPicture: bookInfoController.saveCoverPicture
};
