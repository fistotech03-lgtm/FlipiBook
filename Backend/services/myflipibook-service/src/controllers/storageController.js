const mongoose = require('mongoose');
const PageEditorSettings = require('../../../../shared/models/PageEditorSettings');
const User = require('../../../../shared/models/User');
const Flipbook = require('../../../../shared/models/Flipbook');
const UserSubscription = require('../../../../shared/models/UserSubscription');
const Plan = require('../../../../shared/models/Plan');
const { syncSubscriptionExpiry, computeSubscriptionFlags } = require('../../../../shared/utils/subscriptionState');
const { calculateUserStorageBreakdown, parseSizeToBytes, getUserThreedModels } = require('../utils/storageHelper');
const { getAuthUser, resolveAuthUser, getFlipbookUserQuery } = require('../utils/userHelper');

/**
 * Resolves user credentials and builds query specifically for pageEditorSettings
 */
const resolveSettingsUser = async (req) => {
  const { objectId, customUserId, rawId, emailId } = await resolveAuthUser(req);

  const conds = [];
  if (objectId) conds.push({ userObjectID: objectId });
  if (customUserId) conds.push({ userID: customUserId });

  const settingsQuery =
    conds.length === 1 ? conds[0] : conds.length > 1 ? { $or: conds } : null;

  return { objectId, customUserId, rawId, emailId, settingsQuery };
};

const STORAGE_USAGE_CACHE_TTL_MS = 15000;
const storageUsageCache = new Map();

const getCachedStorageUsage = async (cacheKey, loader) => {
  const now = Date.now();
  const cached = cacheKey ? storageUsageCache.get(cacheKey) : null;
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }
  const value = await loader();
  if (cacheKey) {
    if (storageUsageCache.size > 500) storageUsageCache.clear();
    storageUsageCache.set(cacheKey, { value, expiresAt: now + STORAGE_USAGE_CACHE_TTL_MS });
  }
  return value;
};

/**
 * GET /api/usersetting/get-settings
 * Retrieve user editor preferences and exact disk quota calculations
 */
exports.getStorageSettings = async (req, res) => {
  try {
    const { objectId, customUserId, rawId, emailId, settingsQuery } =
      await resolveSettingsUser(req);
    const flipQuery = getFlipbookUserQuery(req);

    if (!settingsQuery && !emailId && !objectId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    let settings = settingsQuery ? await PageEditorSettings.findOne(settingsQuery) : null;
    if (!settings && settingsQuery) {
      settings = await PageEditorSettings.create({
        ...(objectId ? { userObjectID: objectId } : {}),
        ...(customUserId ? { userID: customUserId } : {}),
        editorSettings: {
          isAutoSaveEnabled: true,
          isTrimViewEnabled: false,
          isRulerEnabled: true
        }
      }).catch(() => null);
    }

    const includeUsage = req.query?.includeUsage !== 'false';
    const usageCacheKey = String(objectId || customUserId || emailId || '');

    let usedStorage = 0;
    let usedMediaStorage = 0;
    if (includeUsage) {
      // Fetch all user books that are not permanently deleted (matching objectId, customUserId, rawId, or emailId)
      const bookConds = [];
      if (objectId) bookConds.push({ userObjectID: objectId });
      if (customUserId) bookConds.push({ userID: customUserId });
      if (rawId && rawId !== customUserId) bookConds.push({ userID: rawId });
      if (emailId) bookConds.push({ userEmail: emailId });

      const bookQuery = bookConds.length === 1 ? bookConds[0] : bookConds.length > 1 ? { $or: bookConds } : (flipQuery || {});

      const breakdown = await getCachedStorageUsage(usageCacheKey, async () => {
        const userBooks = await Flipbook.find({
          ...bookQuery,
          isDeleted: { $ne: true }
        }).select('fileSize pages size sizeBytes flipbookName trash v_id book_v_id').lean();

        return calculateUserStorageBreakdown(
          customUserId || rawId,
          emailId,
          userBooks,
          objectId
        );
      });
      usedStorage = breakdown.usedBookStorage;
      usedMediaStorage = breakdown.usedMediaStorage;
    }

    // Resolve live storage quota from Plan + UserSubscription so backend plan changes reflect immediately
    const subConds = [];
    if (objectId) subConds.push({ userObjectID: objectId });
    if (customUserId) subConds.push({ userID: customUserId });
    if (emailId) subConds.push({ emailId });

    let activeSub = subConds.length > 0
      ? await UserSubscription.findOne(subConds.length === 1 ? subConds[0] : { $or: subConds }).catch(() => null)
      : null;

    if (activeSub) {
      activeSub = await syncSubscriptionExpiry(activeSub);
    }

    const flags = computeSubscriptionFlags(activeSub, null);
    const isBlockedPlan = flags.isExpired || ['canceled', 'past_due'].includes(activeSub?.status);

    // Always resolve live Plan document so any plan storage update in backend reflects immediately
    let planDoc = null;
    if (activeSub?.planId) {
      planDoc = await Plan.findOne({ planId: activeSub.planId }).lean().catch(() => null);
    }
    if (!planDoc && activeSub?.planName) {
      planDoc = await Plan.findOne({ name: new RegExp(`^${activeSub.planName}$`, 'i') }).lean().catch(() => null);
    }
    if (!planDoc) {
      planDoc = await Plan.findOne({ $or: [{ tierKey: 'free' }, { tier: 1 }] }).sort({ sortOrder: 1 }).lean().catch(() => null);
    }

    const bonusStorage = Number(activeSub?.storageQuota?.bonusStorage || 0);
    let maxStorage = 100 * 1024 * 1024;
    let maxMediaStorage = 100 * 1024 * 1024;

    if (isBlockedPlan) {
      maxStorage = 0;
      maxMediaStorage = 0;
    } else {
      if (planDoc?.storage?.maxStorage) {
        maxStorage = Number(planDoc.storage.maxStorage) + bonusStorage;
      } else if (activeSub?.storageQuota?.maxStorage) {
        maxStorage = Number(activeSub.storageQuota.maxStorage) + bonusStorage;
      }

      if (planDoc?.limits?.maxMediaStorage) {
        maxMediaStorage = Number(planDoc.limits.maxMediaStorage);
      }
    }

    const isUnlimitedStorage = !isBlockedPlan && Boolean(planDoc?.storage?.isUnlimited ?? activeSub?.storageQuota?.isUnlimited);
    const resolvedPlanName = planDoc?.name || activeSub?.planName || 'Bronze';

    res.status(200).json({
      success: true,
      _id: settings?._id,
      userObjectID: settings?.userObjectID || objectId || null,
      editorSettings: settings?.editorSettings || {
        isAutoSaveEnabled: true,
        isTrimViewEnabled: false,
        isRulerEnabled: true
      },
      isAutoSaveEnabled: settings?.editorSettings?.isAutoSaveEnabled ?? true,
      usedStorage,
      maxStorage,
      isUnlimitedStorage,
      usedMediaStorage,
      maxMediaStorage,
      planId: activeSub?.planId || planDoc?.planId || null,
      planName: resolvedPlanName,
      subscriptionStatus: activeSub?.status || 'active',
      isExpired: flags.isExpired,
      isBlocked: flags.isBlocked,
      endDate: activeSub?.endDate || null,
      formattedMaxStorage: isBlockedPlan
        ? '0 MB (Expired)'
        : (planDoc?.storage?.formattedStorage || activeSub?.storageQuota?.formattedStorage || '100 MB'),
      formattedMaxMediaStorage: isBlockedPlan
        ? '0 MB (Expired)'
        : (planDoc?.limits?.formattedMediaStorage || '100 MB')
    });
  } catch (err) {
    console.error('[Storage Controller] Error fetching settings:', err);
    res.status(500).json({ success: false, message: 'Server error fetching storage settings' });
  }
};

/**
 * POST /api/usersetting/update-autosave
 * Update auto-save preference
 */
exports.updateAutoSave = async (req, res) => {
  try {
    const { objectId, customUserId, settingsQuery } = await resolveSettingsUser(req);
    const { isAutoSaveEnabled } = req.body;

    if (!settingsQuery) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const updateDoc = {
      $set: { 'editorSettings.isAutoSaveEnabled': Boolean(isAutoSaveEnabled) }
    };
    const insertFields = {
      'editorSettings.isTrimViewEnabled': false,
      'editorSettings.isRulerEnabled': true
    };
    if (objectId) insertFields.userObjectID = objectId;
    if (customUserId) insertFields.userID = customUserId;
    if (Object.keys(insertFields).length > 0) {
      updateDoc.$setOnInsert = insertFields;
    }

    const settings = await PageEditorSettings.findOneAndUpdate(
      settingsQuery,
      updateDoc,
      { returnDocument: 'after', upsert: true }
    );

    res.status(200).json({
      success: true,
      message: 'Auto-save setting updated',
      isAutoSaveEnabled: settings.editorSettings?.isAutoSaveEnabled,
      editorSettings: settings.editorSettings
    });
  } catch (err) {
    console.error('[Storage Controller] Error updating autosave:', err);
    res.status(500).json({ success: false, message: 'Server error updating auto-save' });
  }
};

/**
 * POST /api/usersetting/update-editor-settings
 * Update all editor preferences
 */
exports.updateEditorSettings = async (req, res) => {
  try {
    const { objectId, customUserId, settingsQuery } = await resolveSettingsUser(req);
    const { editorSettings } = req.body;

    if (!settingsQuery) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const updateFields = {};
    if (editorSettings) {
      if (editorSettings.isAutoSaveEnabled !== undefined) {
        updateFields['editorSettings.isAutoSaveEnabled'] = Boolean(editorSettings.isAutoSaveEnabled);
      }
      if (editorSettings.isTrimViewEnabled !== undefined) {
        updateFields['editorSettings.isTrimViewEnabled'] = Boolean(editorSettings.isTrimViewEnabled);
      }
      if (editorSettings.isRulerEnabled !== undefined) {
        updateFields['editorSettings.isRulerEnabled'] = Boolean(editorSettings.isRulerEnabled);
      }
    }

    const updateDoc = { $set: updateFields };
    const insertFields = {};
    if (objectId) insertFields.userObjectID = objectId;
    if (customUserId) insertFields.userID = customUserId;
    if (Object.keys(insertFields).length > 0) {
      updateDoc.$setOnInsert = insertFields;
    }

    const settings = await PageEditorSettings.findOneAndUpdate(
      settingsQuery,
      updateDoc,
      { returnDocument: 'after', upsert: true }
    );

    res.status(200).json({
      success: true,
      message: 'Editor settings updated',
      editorSettings: settings.editorSettings
    });
  } catch (err) {
    console.error('[Storage Controller] Error updating editor settings:', err);
    res.status(500).json({ success: false, message: 'Server error updating editor settings' });
  }
};

/**
 * GET /api/usersetting/storage-details
 * Returns detailed Media Gallery category breakdown + asset list and Book-wise Book Assets breakdown
 */
exports.getStorageDetails = async (req, res) => {
  try {
    const { objectId, customUserId, rawId, emailId, settingsQuery } =
      await resolveSettingsUser(req);
    const flipQuery = getFlipbookUserQuery(req);

    if (!settingsQuery && !emailId && !objectId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    // 1. Fetch active books
    const bookConds = [];
    if (objectId) bookConds.push({ userObjectID: objectId });
    if (customUserId) bookConds.push({ userID: customUserId });
    if (rawId && rawId !== customUserId) bookConds.push({ userID: rawId });
    if (emailId) bookConds.push({ userEmail: emailId });

    const bookQuery = bookConds.length === 1 ? bookConds[0] : bookConds.length > 1 ? { $or: bookConds } : (flipQuery || {});
    const userBooks = await Flipbook.find({
      ...bookQuery,
      isDeleted: { $ne: true }
    })
      .select('v_id book_v_id flipbookName folderName fileSize pages size sizeBytes updatedAt createdAt')
      .lean();

    // 2. Fetch FlipbookAsset & InteractionThreedModel documents per book
    const FlipbookAsset = require('../../../../shared/models/FlipbookAsset');
    const InteractionThreedModel = require('../../../../shared/models/InteractionThreedModel');
    const bookVIds = userBooks
      .map((b) => String(b.v_id || b.book_v_id || ''))
      .filter(Boolean);

    const assetConds = [];
    if (objectId) assetConds.push({ userObjectID: objectId });
    if (customUserId) assetConds.push({ userID: String(customUserId) });
    if (rawId && rawId !== customUserId) assetConds.push({ userID: String(rawId) });
    if (emailId) assetConds.push({ userEmail: String(emailId).toLowerCase() });
    if (bookVIds.length > 0) {
      assetConds.push({ flipbook_v_id: { $in: bookVIds } });
      assetConds.push({ book_v_id: { $in: bookVIds } });
    }

    const flipbookAssetDocs = assetConds.length > 0
      ? await FlipbookAsset.find({ $or: assetConds }).lean().catch(() => [])
      : [];

    const assetsByBookId = new Map();
    const counted3DModelsByBook = new Map(); // bookId -> Set of fileName/url to avoid double-counting

    for (const doc of flipbookAssetDocs) {
      const bId = String(doc.flipbook_v_id || doc.book_v_id || doc.v_id || '');
      if (!bId) continue;
      let bytes = 0;
      let itemCount = 0;
      const groups = doc.assets || {};
      let hasGroupedAssets = false;
      ['images', 'video', 'gif', 'audio', '3d', 'models'].forEach((k) => {
        if (Array.isArray(groups[k])) {
          hasGroupedAssets = true;
          groups[k].forEach((item) => {
            itemCount++;
            bytes += parseSizeToBytes(item?.size || item?.fileSize || 0);
          });
        }
      });

      // Flat FlipbookAsset document (e.g. assetType: '3D_Model' with root `size`)
      if (!hasGroupedAssets && (doc.assetType || doc.url || doc.fileName || doc.size)) {
        itemCount += 1;
        bytes += parseSizeToBytes(doc.size || doc.fileSize || 0);
        if (doc.assetType === '3D_Model' || /\.glb$|\.gltf$/i.test(String(doc.fileName || doc.url || ''))) {
          if (!counted3DModelsByBook.has(bId)) counted3DModelsByBook.set(bId, new Set());
          if (doc.fileName) counted3DModelsByBook.get(bId).add(String(doc.fileName));
          if (doc.url) counted3DModelsByBook.get(bId).add(String(doc.url));
        }
      }

      const prev = assetsByBookId.get(bId) || { assetsSize: 0, assetCount: 0 };
      assetsByBookId.set(bId, {
        assetsSize: prev.assetsSize + bytes,
        assetCount: prev.assetCount + itemCount
      });
    }

    // Include any InteractionThreedModel records not already counted via FlipbookAsset
    if (bookVIds.length > 0) {
      const interactionModels = await InteractionThreedModel.find({
        flipbook_v_id: { $in: bookVIds }
      })
        .select('flipbook_v_id fileName url size')
        .lean()
        .catch(() => []);

      for (const im of interactionModels) {
        const bId = String(im.flipbook_v_id || '');
        if (!bId) continue;
        const seen3d = counted3DModelsByBook.get(bId);
        if (seen3d && ((im.fileName && seen3d.has(String(im.fileName))) || (im.url && seen3d.has(String(im.url))))) {
          continue;
        }
        const imBytes = parseSizeToBytes(im.size || 0);
        const prev = assetsByBookId.get(bId) || { assetsSize: 0, assetCount: 0 };
        assetsByBookId.set(bId, {
          assetsSize: prev.assetsSize + imBytes,
          assetCount: prev.assetCount + 1
        });
      }
    }

    const bookBreakdown = userBooks.map((book) => {
      const vId = String(book.v_id || book.book_v_id || book._id || '');
      const pagesSum = Array.isArray(book.pages)
        ? book.pages.reduce((acc, p) => acc + parseSizeToBytes(p?.size), 0)
        : 0;
      const mainFileSize = parseSizeToBytes(book.fileSize || book.size || book.sizeBytes);
      const bookSize = Math.max(mainFileSize, pagesSum);
      const assetMeta = assetsByBookId.get(vId) || { assetsSize: 0, assetCount: 0 };
      return {
        v_id: vId,
        flipbookName: book.flipbookName || 'Untitled Flipbook',
        folderName: book.folderName || 'My Flipbooks',
        pageCount: Array.isArray(book.pages) ? book.pages.length : 0,
        assetCount: assetMeta.assetCount,
        bookSize,
        assetsSize: assetMeta.assetsSize,
        totalSize: bookSize + assetMeta.assetsSize,
        updatedAt: book.updatedAt || book.createdAt || null
      };
    }).sort((a, b) => b.totalSize - a.totalSize);

    // 3. Fetch UserGallery items & categorize by media type
    const UserGallery = require('../../../../shared/models/UserGallery');
    const galleryConds = [];
    if (objectId) galleryConds.push({ userObjectID: objectId });
    if (customUserId) galleryConds.push({ userID: String(customUserId) });
    if (rawId && rawId !== customUserId) galleryConds.push({ userID: String(rawId) });

    const galleryDocs = galleryConds.length > 0
      ? await UserGallery.find({ $or: galleryConds }).lean().catch(() => [])
      : [];

    const detectCategory = (url = '', hint = '') => {
      const u = String(url).toLowerCase();
      const h = String(hint).toLowerCase();
      if (h === 'gif' || u.endsWith('.gif')) return 'gif';
      if (h.includes('video') || u.endsWith('.mp4') || u.endsWith('.webm') || u.endsWith('.mov') || u.endsWith('.mkv')) return 'video';
      if (h.includes('audio') || u.endsWith('.mp3') || u.endsWith('.wav') || u.endsWith('.ogg')) return 'audio';
      if (h.includes('model') || h === '3d' || u.endsWith('.glb') || u.endsWith('.gltf')) return '3d';
      if (h.includes('image') || h.includes('texture') || h.includes('snapshot') || /\.(png|jpe?g|webp|svg|avif)$/.test(u)) return 'image';
      return 'other';
    };

    const seenAssets = new Set();
    const galleryAssets = [];
    const galleryBreakdown = {
      image: { count: 0, bytes: 0 },
      video: { count: 0, bytes: 0 },
      audio: { count: 0, bytes: 0 },
      gif: { count: 0, bytes: 0 },
      '3d': { count: 0, bytes: 0 },
      other: { count: 0, bytes: 0 }
    };

    const addGalleryItem = (item, hint) => {
      if (!item || typeof item !== 'object') return;
      const itemUrl = item.url || item.filePath || '';
      const dedupeKey = itemUrl || item.convertedName || String(item._id || '');
      if (!dedupeKey || seenAssets.has(dedupeKey)) return;
      seenAssets.add(dedupeKey);

      const category = detectCategory(itemUrl || item.originalName || item.convertedName, hint);
      const sizeBytes = parseSizeToBytes(item.size || item.fileSize || item.file_size || 0);
      galleryBreakdown[category].count += 1;
      galleryBreakdown[category].bytes += sizeBytes;

      galleryAssets.push({
        id: String(item._id || dedupeKey),
        file_v_id: item.file_v_id || null,
        name: item.originalName || item.convertedName || 'Media Asset',
        fileName: item.convertedName || item.originalName || '',
        url: itemUrl,
        type: category,
        size: sizeBytes,
        uploadedAt: item.timestamp || item.createdAt || null
      });
    };

    const fs = require('fs');
    const path = require('path');
    const { getStorageRoot } = require('../utils/storageHelper');
    const storageRoot = getStorageRoot();

    const userGalleryDirs = Array.from(
      new Set([
        customUserId ? path.join(storageRoot, String(customUserId)) : null,
        rawId ? path.join(storageRoot, String(rawId)) : null,
        emailId ? path.join(storageRoot, emailId.replace(/[@.]/g, '_')) : null,
        objectId ? path.join(storageRoot, String(objectId)) : null
      ].filter(Boolean))
    );

    const GALLERY_DIR_NAMES = ['gallery', 'Gallery', 'media-gallery', 'My Gallery'];
    let hasGalleryDirOnDisk = false;
    const seenDiskFiles = new Set();
    const seenGalleryDirs = new Set();

    const scanDiskGallery = (dirPath) => {
      if (!fs.existsSync(dirPath)) return;
      try {
        const entries = fs.readdirSync(dirPath, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.name === '.DS_Store' || entry.name === 'Thumbs.db' || entry.name.startsWith('._')) continue;
          const full = path.join(dirPath, entry.name);
          if (entry.isDirectory()) {
            scanDiskGallery(full);
          } else if (entry.isFile()) {
            let realKey = full;
            try { realKey = fs.realpathSync.native(full); } catch (_) {}
            if (seenDiskFiles.has(realKey)) continue;
            seenDiskFiles.add(realKey);
            const stat = fs.statSync(realKey);
            const category = detectCategory(entry.name, dirPath);
            galleryBreakdown[category].count += 1;
            galleryBreakdown[category].bytes += stat.size;
            seenAssets.add(entry.name);
          }
        }
      } catch (_) {}
    };

    for (const uDir of userGalleryDirs) {
      for (const gName of GALLERY_DIR_NAMES) {
        const gPath = path.join(uDir, gName);
        if (fs.existsSync(gPath)) {
          let realGPath = gPath;
          try { realGPath = fs.realpathSync.native(gPath); } catch (_) {}
          if (seenGalleryDirs.has(realGPath)) continue;
          seenGalleryDirs.add(realGPath);

          hasGalleryDirOnDisk = true;
          scanDiskGallery(realGPath);
        }
      }
    }

    if (!hasGalleryDirOnDisk) {
      for (const doc of galleryDocs) {
        const scanGallery = (obj, pathHint = '') => {
          if (!obj || typeof obj !== 'object') return;
          if (Array.isArray(obj)) {
            for (const item of obj) {
              if (item && typeof item === 'object') {
                if (item.size !== undefined || item.fileSize !== undefined || item.file_size !== undefined || item.url || item.filePath || item.originalName) {
                  addGalleryItem(item, pathHint);
                } else {
                  scanGallery(item, pathHint);
                }
              }
            }
            return;
          }
          for (const [key, val] of Object.entries(obj)) {
            if (['_id', 'userObjectID', 'userID', '__v', 'createdAt', 'updatedAt'].includes(key)) continue;
            const nextHint = pathHint ? `${pathHint}.${key}` : key;
            scanGallery(val, nextHint);
          }
        };
        scanGallery(doc);
      }
    }

    // 3b. User's 3D editor models (preset-based or uploaded) count as Media Gallery '3d'
    const threedModels = await getUserThreedModels(emailId);
    for (const m of threedModels) {
      const fileName = m.url ? String(m.url).split('/').pop() : m.name;
      if (seenAssets.has(m.url) || seenAssets.has(fileName)) continue;
      seenAssets.add(m.url || m.modelId);
      galleryBreakdown['3d'].count += 1;
      galleryBreakdown['3d'].bytes += m.bytes;
      galleryAssets.push({
        id: String(m.modelId || m._id),
        file_v_id: null,
        name: m.displayName || m.name || '3D Model',
        fileName: m.name || fileName || '',
        url: m.url || '',
        type: '3d',
        size: m.bytes,
        uploadedAt: m.updatedAt || m.createdAt || null
      });
    }

    galleryAssets.sort((a, b) => new Date(b.uploadedAt || 0).getTime() - new Date(a.uploadedAt || 0).getTime());

    // 4. Overall usage & live Plan quotas
    const { usedBookStorage: usedStorage, usedMediaStorage } = await calculateUserStorageBreakdown(
      customUserId || rawId,
      emailId,
      userBooks,
      objectId
    );

    const subConds = [];
    if (objectId) subConds.push({ userObjectID: objectId });
    if (customUserId) subConds.push({ userID: customUserId });
    if (emailId) subConds.push({ emailId });

    let activeSub = subConds.length > 0
      ? await UserSubscription.findOne(subConds.length === 1 ? subConds[0] : { $or: subConds }).catch(() => null)
      : null;

    if (activeSub) {
      activeSub = await syncSubscriptionExpiry(activeSub);
    }

    const flags = computeSubscriptionFlags(activeSub, null);
    const isBlockedPlan = flags.isExpired || ['canceled', 'past_due'].includes(activeSub?.status);

    let planDoc = null;
    if (activeSub?.planId) {
      planDoc = await Plan.findOne({ planId: activeSub.planId }).lean().catch(() => null);
    }
    if (!planDoc && activeSub?.planName) {
      planDoc = await Plan.findOne({ name: new RegExp(`^${activeSub.planName}$`, 'i') }).lean().catch(() => null);
    }
    if (!planDoc) {
      planDoc = await Plan.findOne({ $or: [{ tierKey: 'free' }, { tier: 1 }] }).sort({ sortOrder: 1 }).lean().catch(() => null);
    }

    const bonusStorage = Number(activeSub?.storageQuota?.bonusStorage || 0);
    const maxStorage = isBlockedPlan
      ? 0
      : (planDoc?.storage?.maxStorage ? Number(planDoc.storage.maxStorage) + bonusStorage : (activeSub?.storageQuota?.maxStorage ? Number(activeSub.storageQuota.maxStorage) + bonusStorage : 100 * 1024 * 1024));
    const maxMediaStorage = isBlockedPlan
      ? 0
      : (planDoc?.limits?.maxMediaStorage ? Number(planDoc.limits.maxMediaStorage) : 100 * 1024 * 1024);

    const isUnlimitedStorage = !isBlockedPlan && Boolean(planDoc?.storage?.isUnlimited ?? activeSub?.storageQuota?.isUnlimited);

    res.status(200).json({
      success: true,
      planName: planDoc?.name || activeSub?.planName || 'Bronze',
      usedStorage,
      maxStorage,
      isUnlimitedStorage,
      usedMediaStorage,
      maxMediaStorage,
      galleryBreakdown,
      galleryAssets,
      bookBreakdown
    });
  } catch (err) {
    console.error('[Storage Controller] Error fetching storage details:', err);
    res.status(500).json({ success: false, message: 'Server error fetching storage details' });
  }
};

/**
 * POST /api/usersetting/clear-gallery-category
 * Clears all Media Gallery assets for a specific category ('image' | 'video' | 'audio' | 'gif' | '3d' | 'all')
 */
exports.clearGalleryCategory = async (req, res) => {
  try {
    const fs = require('fs');
    const path = require('path');
    const { getStorageRoot } = require('../utils/storageHelper');
    const UserGallery = require('../../../../shared/models/UserGallery');

    const { objectId, customUserId, rawId, emailId } = await resolveSettingsUser(req);
    if (!objectId && !customUserId && !rawId && !emailId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const category = String(req.body?.category || '').toLowerCase().trim();
    const allowed = ['image', 'video', 'audio', 'gif', '3d', 'all'];
    if (!allowed.includes(category)) {
      return res.status(400).json({ success: false, message: 'Invalid gallery category' });
    }

    const detectCategory = (url = '', hint = '') => {
      const u = String(url).toLowerCase();
      const h = String(hint).toLowerCase();
      if (h.includes('gif') || u.endsWith('.gif')) return 'gif';
      if (h.includes('video') || u.endsWith('.mp4') || u.endsWith('.webm') || u.endsWith('.mov') || u.endsWith('.mkv')) return 'video';
      if (h.includes('audio') || u.endsWith('.mp3') || u.endsWith('.wav') || u.endsWith('.ogg')) return 'audio';
      if (h.includes('model') || h.includes('3d') || u.endsWith('.glb') || u.endsWith('.gltf')) return '3d';
      if (h.includes('image') || h.includes('texture') || h.includes('snapshot') || /\.(png|jpe?g|webp|svg|avif)$/.test(u)) return 'image';
      return 'other';
    };

    const galleryConds = [];
    if (objectId) galleryConds.push({ userObjectID: objectId });
    if (customUserId) galleryConds.push({ userID: String(customUserId) });
    if (rawId && rawId !== customUserId) galleryConds.push({ userID: String(rawId) });

    const galleryDocs = galleryConds.length > 0
      ? await UserGallery.find({ $or: galleryConds })
      : [];

    const storageRoot = getStorageRoot();
    const filesToDelete = [];
    let removedCount = 0;

    const filterArray = (arr, pathHint) => {
      if (!Array.isArray(arr)) return arr;
      return arr.filter((item) => {
        if (!item || typeof item !== 'object') return true;
        const itemUrl = item.url || item.filePath || item.originalName || item.convertedName || '';
        const cat = detectCategory(itemUrl, pathHint);
        if (category === 'all' || cat === category) {
          removedCount += 1;
          if (item.filePath) filesToDelete.push(item.filePath);
          if (item.url) filesToDelete.push(item.url);
          return false;
        }
        return true;
      });
    };

    for (const doc of galleryDocs) {
      if (doc.pageEditorgallery) {
        doc.pageEditorgallery.images = filterArray(doc.pageEditorgallery.images, 'pageEditorgallery.images');
        doc.pageEditorgallery.video = filterArray(doc.pageEditorgallery.video, 'pageEditorgallery.video');
        doc.pageEditorgallery.gif = filterArray(doc.pageEditorgallery.gif, 'pageEditorgallery.gif');
        if (Array.isArray(doc.pageEditorgallery.audio)) {
          doc.pageEditorgallery.audio = filterArray(doc.pageEditorgallery.audio, 'pageEditorgallery.audio');
        }
        doc.markModified('pageEditorgallery');
      }
      if (doc.CustomizationGallery) {
        doc.CustomizationGallery.images = filterArray(doc.CustomizationGallery.images, 'CustomizationGallery.images');
        doc.CustomizationGallery.videos = filterArray(doc.CustomizationGallery.videos, 'CustomizationGallery.videos');
        if (Array.isArray(doc.CustomizationGallery.audios)) {
          doc.CustomizationGallery.audios = filterArray(doc.CustomizationGallery.audios, 'CustomizationGallery.audios');
        }
        doc.markModified('CustomizationGallery');
      }
      if (doc['3DGallery']) {
        doc['3DGallery'].models = filterArray(doc['3DGallery'].models, '3DGallery.models');
        doc['3DGallery'].texture = filterArray(doc['3DGallery'].texture, '3DGallery.texture');
        doc['3DGallery'].snapshot = filterArray(doc['3DGallery'].snapshot, '3DGallery.snapshot');
        doc.markModified('3DGallery');
      }
      await doc.save();
    }

    // Delete matched files from disk safely within storageRoot
    for (const f of filesToDelete) {
      if (!f || typeof f !== 'string') continue;
      const cleanRel = f.replace(/^\/+/, '').replace(/^uploads\//, '');
      const candidates = [
        path.isAbsolute(f) ? path.resolve(f) : null,
        path.resolve(storageRoot, cleanRel)
      ].filter(Boolean);

      for (const candidate of candidates) {
        if (candidate.startsWith(storageRoot) && fs.existsSync(candidate)) {
          try {
            if (fs.statSync(candidate).isFile()) {
              fs.unlinkSync(candidate);
            }
          } catch (_) {}
        }
      }
    }

    // If clearing 'all' or a specific category folder on disk, also clean matching files inside gallery dirs
    const userDirs = [
      customUserId ? path.join(storageRoot, String(customUserId)) : null,
      rawId ? path.join(storageRoot, String(rawId)) : null,
      emailId ? path.join(storageRoot, emailId.replace(/[@.]/g, '_')) : null,
      objectId ? path.join(storageRoot, String(objectId)) : null
    ].filter(Boolean);

    const cleanDirByCategory = (dirPath) => {
      if (!fs.existsSync(dirPath)) return;
      try {
        const entries = fs.readdirSync(dirPath, { withFileTypes: true });
        for (const entry of entries) {
          const full = path.join(dirPath, entry.name);
          if (entry.isDirectory()) {
            cleanDirByCategory(full);
          } else if (entry.isFile()) {
            if (category === 'all' || detectCategory(full, dirPath) === category) {
              try { fs.unlinkSync(full); } catch (_) {}
            }
          }
        }
      } catch (_) {}
    };

    for (const uDir of userDirs) {
      ['gallery', 'Gallery', 'media-gallery', 'My Gallery'].forEach((gName) => {
        cleanDirByCategory(path.join(uDir, gName));
      });
    }

    res.status(200).json({
      success: true,
      category,
      removedCount,
      message: category === 'all' ? 'All gallery media cleared' : `Cleared ${category} gallery storage`
    });
  } catch (err) {
    console.error('[Storage Controller] Error clearing gallery category:', err);
    res.status(500).json({ success: false, message: 'Server error clearing gallery storage' });
  }
};
