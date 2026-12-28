const { ownedBook } = require('../../../../shared/utils/bookAccess');
const { editorSettings } = require('../../../../shared/utils/viewerSettings');
const bookScope = (auth, v_id) => ownedBook({ user: { userID: auth?.customUserId, _id: auth?.objectId } }, { v_id });
const mongoose = global.mongoose || require('mongoose');
const CustomizedSettings = require('../../../../shared/models/CustomizedSettings');
const Flipbook = require('../../../../shared/models/Flipbook');
const { getDefaultSettings } = require('../utils/defaultSettings');

/**
 * Service to manage Flipbook Information & Cover Picture for customized-editor-service
 */
class BookInfoService {
  /**
   * Save or update book information and cover picture
   * @param {Object} params Request parameters
   * @param {Object} authUser Authenticated user metadata
   * @returns {Object} Updated book information and settings
   */
  async saveBookInfo(params = {}, authUser = {}) {
    const {
      v_id,
      bookName,
      newName,
      flipbookName,
      quotes,
      tagline,
      about,
      category,
      language,
      tags,
      totalPages,
      visibility,
      coverPicture,
      thumbnailUrl,
      settings
    } = params;

    const resolvedVId = v_id || params.realName || params.id;
    if (!resolvedVId) {
      throw new Error('v_id is required');
    }

    // 1. Fetch Flipbook and existing CustomizedSettings
    const flipbook = await Flipbook.findOne(bookScope(authUser, resolvedVId));
    if (!flipbook || !flipbook.userID) throw new Error('Book not found');
    const targetUserID = flipbook.userID;
    const existingSettings = await CustomizedSettings.findOne({ v_id: resolvedVId, userID: targetUserID });
    const targetEmail = authUser.emailId || existingSettings?.userEmail || '';

    const defaults = getDefaultSettings();
    const existingObj = existingSettings
      ? (typeof existingSettings.toObject === 'function' ? existingSettings.toObject() : existingSettings)
      : {};

    const existingFlipbookInfo = existingObj.FlipbookInfo || defaults.FlipbookInfo || {};
    const existingOtherSetup = existingObj.otherSetup || {};

    // 2. Canonicalize Book Information
    const effectiveBookName = (newName || bookName || flipbookName || '').trim() || existingObj.flipbookName || flipbook?.flipbookName || '';
    const effectiveQuotes = quotes !== undefined ? String(quotes).trim() : (tagline !== undefined ? String(tagline).trim() : existingFlipbookInfo.quotes);
    const effectiveAbout = about !== undefined ? String(about).trim() : existingFlipbookInfo.about;
    const effectiveCategory = category !== undefined ? String(category).trim() : (existingFlipbookInfo.category || 'Product Based');
    const effectiveLanguage = language !== undefined ? String(language).trim() : (existingFlipbookInfo.language || 'English');
    const effectiveTags = Array.isArray(tags) ? tags : (existingFlipbookInfo.tags || []);

    // 3. Canonicalize Cover Picture
    let incomingCoverPicture = coverPicture;
    if (!incomingCoverPicture && settings?.othersetup?.coverPicture) {
      incomingCoverPicture = settings.othersetup.coverPicture;
    } else if (!incomingCoverPicture && params.meta?.coverPicture) {
      incomingCoverPicture = params.meta.coverPicture;
    }

    const currentCoverPicture = existingFlipbookInfo.coverPicture || existingOtherSetup.coverPicture || existingObj.coverPicture || null;
    const effectiveCoverPicture = incomingCoverPicture !== undefined ? incomingCoverPicture : currentCoverPicture;

    // 4. Build merged FlipbookInfo
    const updatedFlipbookInfo = {
      ...existingFlipbookInfo,
      category: effectiveCategory,
      language: effectiveLanguage,
      quotes: effectiveQuotes,
      about: effectiveAbout,
      tags: effectiveTags,
      coverPicture: effectiveCoverPicture
    };

    // 5. Build merged otherSetup
    const updatedOtherSetup = {
      ...existingOtherSetup,
      coverPicture: effectiveCoverPicture
    };

    // Access changes are handled through the plan-checked visibility settings endpoint.
    const updatedVisibility = existingObj.Visibility || defaults.Visibility;

    // 7. Prepare update payload for CustomizedSettings
    const updatePayload = {
      $set: {
        userID: targetUserID,
        userEmail: targetEmail,
        v_id: resolvedVId,
        flipbookName: effectiveBookName,
        FlipbookInfo: updatedFlipbookInfo,
        otherSetup: updatedOtherSetup,
        coverPicture: effectiveCoverPicture,
      },
      $setOnInsert: { Visibility: updatedVisibility },
      $unset: {
        userId: 1,
        appearance: 1,
        background: 1
      }
    };

    let updatedSettings;
    try {
      updatedSettings = await CustomizedSettings.findOneAndUpdate(
        { v_id: resolvedVId, userID: targetUserID },
        updatePayload,
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );
    } catch (upsertErr) {
      if (upsertErr.code === 11000) {
        updatedSettings = await CustomizedSettings.findOneAndUpdate(
          { v_id: resolvedVId, userID: targetUserID },
          updatePayload,
          { returnDocument: 'after' }
        );
      } else {
        throw upsertErr;
      }
    }

    // 8. Synchronize with Flipbook document
    const flipbookUpdates = {
      lastUpdated: new Date()
    };

    if (effectiveBookName) {
      flipbookUpdates.flipbookName = effectiveBookName;
    }

    if (effectiveCoverPicture) {
      flipbookUpdates.coverPicture = effectiveCoverPicture;
      if (effectiveCoverPicture.url) {
        flipbookUpdates.thumbnail = effectiveCoverPicture.url;
      }
    } else if (thumbnailUrl) {
      flipbookUpdates.thumbnail = thumbnailUrl;
    }

    // Publishing uses the dedicated entitlement-checked endpoint.
    Object.assign(flipbook, flipbookUpdates);
    await flipbook.save();

    const calculatedTotalPages = totalPages || flipbook?.pages?.length || 0;

    return {
      success: true,
      message: 'Book information and cover picture saved successfully',
      data: {
        v_id: resolvedVId,
        flipbookName: effectiveBookName,
        quotes: effectiveQuotes,
        about: effectiveAbout,
        category: effectiveCategory,
        language: effectiveLanguage,
        totalPages: calculatedTotalPages,
        visibility: updatedVisibility.access || 'public',
        coverPicture: effectiveCoverPicture,
        thumbnail: effectiveCoverPicture?.url || flipbook?.thumbnail || '',
        FlipbookInfo: updatedFlipbookInfo,
        settings: editorSettings(updatedSettings)
      }
    };
  }

  /**
   * Get book information and cover picture by v_id
   * @param {String} v_id Flipbook unique identifier
   * @returns {Object} Book info details
   */
  async getBookInfo(v_id, authUser) {
    if (!v_id) {
      throw new Error('v_id is required');
    }

    const [flipbook, settingsDoc] = await Promise.all([
      Flipbook.findOne(bookScope(authUser, v_id)).lean(),
      CustomizedSettings.findOne({ v_id, userID: authUser?.customUserId }).lean()
    ]);

    if (!flipbook) {
      throw new Error('Flipbook not found');
    }

    const fbInfo = settingsDoc?.FlipbookInfo || {};
    const otherSetup = settingsDoc?.otherSetup || {};
    const coverPicture = fbInfo.coverPicture || otherSetup.coverPicture || settingsDoc?.coverPicture || flipbook?.coverPicture || null;
    const visibility = settingsDoc?.Visibility?.access || settingsDoc?.Visibility?.type || (flipbook?.isPublished ? 'public' : 'private');

    return {
      success: true,
      data: {
        v_id,
        flipbookName: settingsDoc?.flipbookName || flipbook?.flipbookName || '',
        quotes: fbInfo.quotes || '',
        about: fbInfo.about || '',
        category: fbInfo.category || 'Product Based',
        language: fbInfo.language || 'English',
        tags: fbInfo.tags || [],
        totalPages: flipbook?.pages?.length || 0,
        visibility,
        coverPicture,
        thumbnail: coverPicture?.url || flipbook?.thumbnail || '',
        FlipbookInfo: fbInfo,
        settings: editorSettings(settingsDoc)
      }
    };
  }
}

module.exports = new BookInfoService();
