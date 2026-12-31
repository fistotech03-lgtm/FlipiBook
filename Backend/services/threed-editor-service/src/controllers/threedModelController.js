const fs = require('fs');
const path = require('path');
const ThreedModel = require('../../../../shared/models/ThreedModel');
const InteractionThreedModel = require('../../../../shared/models/InteractionThreedModel');
const {
  generateId,
  getUser3DDir,
  getTempChunkDir,
  getConvertedDir,
  assembleChunks,
  toStorageUrl,
  sanitizeFileName
} = require('../utils/storageHelper');
const { isGlbFormat, convertWithAssimp } = require('../utils/assimpConverter');
const { optimizeGlbFileIfNeeded } = require('../utils/glbOptimizer');

/**
 * GET /api/3d-models/get-models
 * Get all 3D models for user
 */
const getModels = async (req, res) => {
  try {
    const emailId = (req.user && (req.user.emailId || req.user.email)) || '';

    if (!emailId) {
      return res.status(401).json({ success: false, message: 'Authenticated user identity required' });
    }

    const cleanEmail = emailId.trim().toLowerCase();
    const dbModels = await ThreedModel.find({
      $or: [{ userEmail: cleanEmail }, { emailId: cleanEmail }, { userEmail: emailId }, { emailId }]
    }).sort({ createdAt: -1 });

    const models = dbModels.map((m) => ({
      modelId: m.modelId,
      name: m.name,
      displayName: m.displayName || null,
      url: m.url,
      thumbnailUrl: m.thumbnailUrl,
      size: m.size,
      type: m.type || 'glb',
      hotspots: Array.isArray(m.hotspots) ? m.hotspots : [],
      materialSettings: m.materialSettings || null,
      transformValues: m.transformValues || null,
      sceneModels: Array.isArray(m.sceneModels) ? m.sceneModels : [],
      uploadedAt: m.createdAt,
      updatedAt: m.updatedAt || m.createdAt
    }));

    res.status(200).json({ success: true, count: models.length, models });
  } catch (error) {
    console.error('[3D Models] Error fetching models:', error);
    res.status(500).json({ success: false, message: error.message || 'Server error' });
  }
};

/**
 * GET /api/3d-models/get-model/:modelId
 * Get single 3D model metadata
 */
const getModelById = async (req, res) => {
  try {
    const { modelId } = req.params;
    if (!modelId) {
      return res.status(400).json({ success: false, message: 'Model ID is required' });
    }

    const preferInteraction = req.query.preferInteraction === '1' || req.query.preferInteraction === 'true';
    const rawLookupUrl = String(req.query.url || '').trim();

    const findInteractionModel = async () => {
      if (modelId && modelId !== 'lookup') {
        const byVId = await InteractionThreedModel.findOne({ v_id: modelId });
        if (byVId) return byVId;
      }
      if (rawLookupUrl) {
        const cleanFile = path.basename(rawLookupUrl.split(/[?#]/)[0]);
        const urlCandidates = [rawLookupUrl, `./assets/3D_Model/${cleanFile}`].filter(Boolean);
        const byUrl = await InteractionThreedModel.findOne({
          $or: [
            { url: { $in: urlCandidates } },
            ...(cleanFile ? [{ fileName: cleanFile }] : [])
          ]
        }).sort({ updatedAt: -1 });
        if (byUrl) return byUrl;
      }
      return null;
    };

    if (preferInteraction) {
      const interactionFirst = await findInteractionModel();
      if (interactionFirst) {
        const modelObj = interactionFirst.toObject ? interactionFirst.toObject() : interactionFirst;
        return res.status(200).json({
          ...modelObj,
          modelId: interactionFirst.v_id,
          name: interactionFirst.fileName,
          displayName: interactionFirst.displayName || null,
          materialSettings: interactionFirst.materialSettings || null,
          transformValues: interactionFirst.transformValues || null,
          sceneModels: Array.isArray(interactionFirst.sceneModels) ? interactionFirst.sceneModels : [],
          hotspots: Array.isArray(interactionFirst.hotspots) ? interactionFirst.hotspots : [],
          updatedAt: interactionFirst.updatedAt || interactionFirst.createdAt
        });
      }
    }

    let model = modelId !== 'lookup' ? await ThreedModel.findOne({ modelId }) : null;
    if (model) {
      const modelObj = model.toObject ? model.toObject() : model;
      return res.status(200).json({
        ...modelObj,
        materialSettings: model.materialSettings || null,
        transformValues: model.transformValues || null,
        sceneModels: Array.isArray(model.sceneModels) ? model.sceneModels : [],
        hotspots: Array.isArray(model.hotspots) ? model.hotspots : [],
        updatedAt: model.updatedAt || model.createdAt
      });
    }

    // Check DefaultModel (Predefined presets from Admin)
    const DefaultModel = require('../models/defaultModel');
    const defaultModel = await DefaultModel.findOne({ $or: [{ id: modelId }, { _id: modelId.match(/^[0-9a-fA-F]{24}$/) ? modelId : null }] });
    if (defaultModel) {
      // Enforce 1-model limit for Bronze/Free users (max3dModels === 0) if they already have >= 1 model
      try {
        const { resolveEntitlementsForRequest } = require('../../../../shared/middlewares/entitlementGuard');
        const ctx = await resolveEntitlementsForRequest(req);
        if (ctx) {
          const rawMax3d = String(ctx.limits?.max3dModels ?? ctx.comparisonValues?.num3dModelUploads ?? '').trim().toLowerCase();
          const isFreePresetOnly = rawMax3d === '' || rawMax3d === '0' || rawMax3d.includes('default') || rawMax3d.includes('preset');
          if (isFreePresetOnly) {
            const rawEmail = (req.user && (req.user.emailId || req.user.email)) || req.query.emailId || '';
            const cleanEmail = String(rawEmail).trim().toLowerCase();
            if (cleanEmail) {
              const userModelCount = await ThreedModel.countDocuments({
                $or: [{ userEmail: cleanEmail }, { emailId: cleanEmail }, { userEmail: rawEmail }, { emailId: rawEmail }]
              });
              if (userModelCount >= 1) {
                return res.status(403).json({
                  success: false,
                  code: 'PRESET_LIMIT_REACHED',
                  upgradeRequired: true,
                  currentPlan: ctx.planName,
                  message: `Your ${ctx.planName} plan allows 1 3D model, which you have already used. Upgrade to Silver or above to use more models.`
                });
              }
            }
          }
        }
      } catch (_) {}
      const { resolveUrl } = require('../utils/storageHelper');
      const defObj = defaultModel.toObject ? defaultModel.toObject() : defaultModel;
      const fullUrl = resolveUrl(req, defObj.url);
      const thumbUrl = defObj.thumbnailUrl ? resolveUrl(req, defObj.thumbnailUrl) : null;
      return res.status(200).json({
        ...defObj,
        modelId: defObj.id || String(defObj._id),
        name: defObj.name,
        displayName: defObj.name,
        url: fullUrl,
        thumbnailUrl: thumbUrl,
        size: defObj.size || '0 MB',
        type: defObj.type || 'glb',
        materialSettings: defObj.materialSettings || null,
        transformValues: defObj.transformValues || null,
        sceneModels: Array.isArray(defObj.sceneModels) ? defObj.sceneModels : [],
        hotspots: Array.isArray(defObj.hotspots) ? defObj.hotspots : [],
        isPreset: true,
        updatedAt: defObj.createdAt || new Date()
      });
    }

    const interactionModel = await InteractionThreedModel.findOne({ v_id: modelId });
    if (interactionModel) {
      const modelObj = interactionModel.toObject ? interactionModel.toObject() : interactionModel;
      let resolvedUserID = modelObj.userID || null;
      if (!resolvedUserID && modelObj.userEmail) {
        try {
          const mongoose = require('mongoose');
          const u = await mongoose.connection.db.collection('users').findOne(
            { emailId: String(modelObj.userEmail).toLowerCase() },
            { projection: { userID: 1 } }
          );
          if (u?.userID) resolvedUserID = u.userID;
        } catch (_) {}
      }
      return res.status(200).json({
        ...modelObj,
        ...(resolvedUserID ? { userID: resolvedUserID } : {}),
        modelId: interactionModel.v_id,
        name: interactionModel.fileName,
        displayName: interactionModel.displayName || null,
        materialSettings: interactionModel.materialSettings || null,
        transformValues: interactionModel.transformValues || null,
        sceneModels: Array.isArray(interactionModel.sceneModels) ? interactionModel.sceneModels : [],
        hotspots: Array.isArray(interactionModel.hotspots) ? interactionModel.hotspots : [],
        updatedAt: interactionModel.updatedAt || interactionModel.createdAt
      });
    }

    return res.status(404).json({ success: false, message: 'Model not found' });
  } catch (error) {
    console.error('[3D Models] Error fetching model by ID:', error);
    res.status(500).json({ success: false, message: error.message || 'Server error' });
  }
};

// Track aborted/cancelled uploads
const cancelledUploadIds = new Set();

/**
 * POST /api/3d-models/cancel-upload
 * Cancel an in-flight upload, clean up its temporary chunks and any partially written file
 */
const cancelUpload = async (req, res) => {
  try {
    const { uploadId, fileName, emailId, userID } = req.body;
    if (!uploadId) {
      return res.status(400).json({ success: false, message: 'uploadId is required' });
    }

    cancelledUploadIds.add(uploadId);
    setTimeout(() => {
      cancelledUploadIds.delete(uploadId);
    }, 60000);

    const userIdentifier = userID || req.user?.userId || req.user?.userID || emailId;
    
    // 1. Delete temp chunks folder if it exists
    try {
      const tempDir = await getTempChunkDir(uploadId, userIdentifier, req);
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    } catch (_) {}

    // 2. If a specific modelId was provided, remove it from DB and user dir
    if (req.body.modelId && userIdentifier) {
      try {
        const userDir = await getUser3DDir(userIdentifier, req);
        const existingModel = await ThreedModel.findOne({ modelId: req.body.modelId });
        if (existingModel) {
          const filePath = path.join(userDir, existingModel.name);
          if (fs.existsSync(filePath)) {
            try { fs.unlinkSync(filePath); } catch (_) {}
          }
          await ThreedModel.deleteOne({ modelId: req.body.modelId });
        }
      } catch (err) {
        console.warn('[3D Models] Error cleaning up cancelled modelId record:', err);
      }
    }

    return res.status(200).json({ success: true, message: 'Upload cancelled successfully' });
  } catch (error) {
    console.error('[3D Models] Cancel upload error:', error);
    return res.status(500).json({ success: false, message: error.message || 'Failed to cancel upload' });
  }
};

/**
 * POST /api/3d-models/upload-chunk
 * Receive file chunks and assemble
 */
const cleanupUploadedTempFile = (filePath) => {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (_) {}
};

const uploadChunk = async (req, res) => {
  try {
    const { uploadId, chunkIndex, totalChunks, fileName, emailId, modelId, userID } = req.body;

    if (!uploadId || !fileName) {
      cleanupUploadedTempFile(req.file?.path);
      return res.status(400).json({ message: 'Missing required chunk metadata' });
    }

    if (cancelledUploadIds.has(uploadId)) {
      cleanupUploadedTempFile(req.file?.path);
      return res.status(499).json({ message: 'Upload was cancelled' });
    }

    const curIndex = parseInt(chunkIndex, 10);
    const total = parseInt(totalChunks, 10);
    if (!Number.isInteger(curIndex) || !Number.isInteger(total) || total < 1 || curIndex < 0 || curIndex >= total) {
      cleanupUploadedTempFile(req.file?.path);
      return res.status(400).json({ message: 'Invalid chunkIndex or totalChunks' });
    }

    if (curIndex === 0 && !modelId) {
      const { enforce3dModelQuota } = require('../../../../shared/middlewares/entitlementGuard');
      const quotaCheck = await enforce3dModelQuota(req, Number(req.body.totalSize || req.file?.size || 0));
      if (!quotaCheck.allowed) {
        cleanupUploadedTempFile(req.file?.path);
        return res.status(quotaCheck.status).json(quotaCheck.body);
      }
    }
    const userIdentifier = userID || req.user?.userId || req.user?.userID || emailId;
    const ownerEmail = String(req.user?.emailId || req.user?.email || emailId || userIdentifier || '').trim().toLowerCase();
    const tempDir = await getTempChunkDir(uploadId, userIdentifier, req);

    // Save uploaded chunk
    if (req.file) {
      const chunkFileDest = path.join(tempDir, `chunk_${curIndex}`);
      if (req.file.path !== chunkFileDest) {
        fs.copyFileSync(req.file.path, chunkFileDest);
        cleanupUploadedTempFile(req.file.path);
      }
    }

    // Check if upload was cancelled explicitly by client
    if (cancelledUploadIds.has(uploadId)) {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch (_) {}
      return res.status(499).json({ message: 'Upload was cancelled' });
    }

    // When last chunk arrives, assemble
    if (curIndex === total - 1) {
      // Final check before merging and DB creation
      if (cancelledUploadIds.has(uploadId)) {
        try {
          fs.rmSync(tempDir, { recursive: true, force: true });
        } catch (_) {}
        return res.status(499).json({ message: 'Upload was cancelled' });
      }
      const userDir = await getUser3DDir(userIdentifier, req);
      const ext = path.extname(fileName);
      const rawBase = path.basename(fileName, ext);
      const safeBase = rawBase.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_') || 'model';
      const forceNew = req.body.forceNew === 'true' || req.body.forceNew === true;

      let candidateBase = safeBase;
      if (forceNew && !modelId) {
        let counter = 1;
        while (
          await ThreedModel.findOne({
            $or: [{ userEmail: ownerEmail }, ...(emailId ? [{ userEmail: emailId }] : [])],
            name: { $in: [`${candidateBase}${ext}`, `${candidateBase}.glb`] }
          })
        ) {
          candidateBase = `${safeBase}_(${counter})`;
          counter++;
        }
      }

      const tempMergedPath = path.join(tempDir, `${candidateBase}_merged${ext}`);
      await assembleChunks(tempDir, tempMergedPath, total);

      if (!modelId) {
        const mergedSize = fs.statSync(tempMergedPath).size;
        const { enforce3dModelQuota } = require('../../../../shared/middlewares/entitlementGuard');
        const finalQuotaCheck = await enforce3dModelQuota(req, mergedSize);
        if (!finalQuotaCheck.allowed) {
          try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (_) {}
          return res.status(finalQuotaCheck.status).json(finalQuotaCheck.body);
        }
      }

      let finalFilePath = tempMergedPath;
      let finalFileName = `${candidateBase}${ext}`;

      // Convert to GLB if needed and Assimp is available on this host
      if (!isGlbFormat(fileName)) {
        const convertedGlbName = `${candidateBase}.glb`;
        const convertedGlbPath = path.join(tempDir, convertedGlbName);
        try {
          const converted = await convertWithAssimp(tempMergedPath, convertedGlbPath);
          if (converted && fs.existsSync(convertedGlbPath)) {
            finalFileName = convertedGlbName;
            finalFilePath = convertedGlbPath;
          }
        } catch (convErr) {
          console.warn('[3D Models] Conversion warning:', convErr.message);
        }
      }

      // Move into permanent user directory
      const destPath = path.join(userDir, finalFileName);
      if (fs.existsSync(destPath)) {
        try { fs.unlinkSync(destPath); } catch (_) {}
      }
      fs.copyFileSync(finalFilePath, destPath);
      await optimizeGlbFileIfNeeded(destPath);

      // Clean up temp
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
        const parentTemp = path.dirname(tempDir);
        if (fs.existsSync(parentTemp) && fs.readdirSync(parentTemp).length === 0) {
          fs.rmdirSync(parentTemp);
        }
      } catch (_) {}

      const stats = fs.statSync(destPath);
      const sizeStr = `${(stats.size / (1024 * 1024)).toFixed(2)} MB`;
      const modelUrl = toStorageUrl(destPath);
      const finalType = path.extname(finalFileName).replace('.', '').toLowerCase() || 'glb';

      let parsedHotspots = [];
      if (req.body.hotspots) {
        try {
          parsedHotspots = typeof req.body.hotspots === 'string' ? JSON.parse(req.body.hotspots) : req.body.hotspots;
        } catch (_) {}
      }

      let parsedMaterialSettings = null;
      if (req.body.materialSettings) {
        try {
          parsedMaterialSettings = typeof req.body.materialSettings === 'string' ? JSON.parse(req.body.materialSettings) : req.body.materialSettings;
        } catch (_) {}
      }

      let parsedTransformValues = null;
      if (req.body.transformValues) {
        try {
          parsedTransformValues = typeof req.body.transformValues === 'string' ? JSON.parse(req.body.transformValues) : req.body.transformValues;
        } catch (_) {}
      }

      let parsedSceneModels = [];
      if (req.body.sceneModels) {
        try {
          parsedSceneModels = typeof req.body.sceneModels === 'string' ? JSON.parse(req.body.sceneModels) : req.body.sceneModels;
        } catch (_) {}
      }

      const customDisplayName =
        typeof req.body.displayName === 'string' && req.body.displayName.trim()
          ? req.body.displayName.trim()
          : rawBase;

      // Find or create model record in DB
      let model = null;
      if (modelId) {
        model = await ThreedModel.findOne({ modelId });
      }
      if (!forceNew && !model) {
        model = await ThreedModel.findOne({
          $or: [{ userEmail: ownerEmail }, ...(emailId ? [{ userEmail: emailId }] : [])],
          name: finalFileName
        });
      }

      if (model) {
        model.name = finalFileName;
        model.displayName = customDisplayName || model.displayName;
        model.url = modelUrl;
        model.size = sizeStr;
        model.type = finalType;
        if (parsedHotspots.length > 0) model.hotspots = parsedHotspots;
        if (parsedMaterialSettings) model.materialSettings = parsedMaterialSettings;
        if (parsedTransformValues) model.transformValues = parsedTransformValues;
        if (parsedSceneModels.length > 0) model.sceneModels = parsedSceneModels;
        model.updatedAt = new Date();
        await model.save();
      } else {
        const newModelId = modelId || generateId(20);
        model = new ThreedModel({
          modelId: newModelId,
          userEmail: ownerEmail || 'user',
          emailId: ownerEmail || 'user',
          name: finalFileName,
          displayName: customDisplayName,
          url: modelUrl,
          size: sizeStr,
          type: finalType,
          hotspots: parsedHotspots,
          materialSettings: parsedMaterialSettings,
          transformValues: parsedTransformValues,
          sceneModels: parsedSceneModels
        });
        await model.save();
      }

      return res.status(200).json({
        success: true,
        message: 'Model uploaded successfully',
        modelId: model.modelId,
        displayName: model.displayName || model.name,
        url: model.url,
        model: {
          modelId: model.modelId,
          name: model.name,
          displayName: model.displayName || model.name,
          url: model.url,
          thumbnailUrl: model.thumbnailUrl,
          size: model.size,
          type: model.type,
          hotspots: model.hotspots,
          materialSettings: model.materialSettings,
          transformValues: model.transformValues,
          sceneModels: model.sceneModels
        }
      });
    }

    res.status(200).json({ success: true, message: `Chunk ${curIndex} accepted` });
  } catch (error) {
    cleanupUploadedTempFile(req.file?.path);
    console.error('[3D Models] Error in uploadChunk:', error);
    res.status(500).json({ success: false, message: error.message || 'Chunk upload failed' });
  }
};

/**
 * POST /api/3d-models/convert-model
 * Convert any 3D model to GLB
 */
const convertModel = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded for conversion' });
    }

    const convertedDir = await getConvertedDir(
      req.body?.userID || req.user?.userId || req.user?.userID || req.body?.emailId,
      req
    );
    const originalExt = path.extname(req.file.originalname).toLowerCase();
    const baseName = path.basename(req.file.originalname, originalExt).replace(/[^a-zA-Z0-9_-]/g, '_');
    const outputGlbName = `${baseName}_converted_${Date.now()}.glb`;
    const outputGlbPath = path.join(convertedDir, outputGlbName);

    if (originalExt === '.glb') {
      fs.copyFileSync(req.file.path, outputGlbPath);
    } else {
      const converted = await convertWithAssimp(req.file.path, outputGlbPath);
      if (!converted || !fs.existsSync(outputGlbPath)) {
        return res.status(503).json({
          success: false,
          message: 'Server 3D converter unavailable for this format; falling back to browser converter.'
        });
      }
    }
    await optimizeGlbFileIfNeeded(outputGlbPath);

    const stats = fs.statSync(outputGlbPath);
    const sizeInMB = (stats.size / (1024 * 1024)).toFixed(2);
    const downloadUrl = `/api/3d-models/converted/${outputGlbName}`;

    res.status(200).json({
      success: true,
      message: 'Model converted successfully',
      url: downloadUrl,
      name: baseName,
      sizeInMB
    });
  } catch (error) {
    console.error('[3D Models] Convert error:', error);
    res.status(500).json({ success: false, message: error.message || 'Conversion failed' });
  } finally {
    cleanupUploadedTempFile(req.file?.path);
  }
};

/**
 * GET /api/3d-models/converted/:filename
 * Serve converted GLB file
 */
const getConvertedFile = async (req, res) => {
  try {
    const { filename } = req.params;
    const safeName = sanitizeFileName(filename);
    const convertedDir = await getConvertedDir(
      req.query?.userID || req.user?.userId || req.user?.userID || req.query?.emailId,
      req
    );
    const filePath = path.join(convertedDir, safeName);
    if (fs.existsSync(filePath)) {
      return res.sendFile(filePath);
    }
    return res.status(404).json({ message: 'Converted file not found' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to serve converted file' });
  }
};

const toRelativeStoragePath = (rawUrl) => {
  if (typeof rawUrl !== 'string') return rawUrl;
  const trimmed = rawUrl.trim();
  const match = trimmed.match(/^https?:\/\/[^/]+(\/(?:storage|uploads)\/[^?#]*)/i);
  if (match && match[1]) return match[1];
  if (/^\/(?:storage|uploads)\//i.test(trimmed)) return trimmed.split(/[?#]/)[0];
  return rawUrl;
};

/**
 * POST /api/3d-models/save-settings
 * Save materialSettings, transformValues, hotspots, sceneModels
 */
const saveSettings = async (req, res) => {
  try {
    const { modelId, materialSettings, transformValues, hotspots, sceneModels, models } = req.body;
    if (!modelId) {
      return res.status(400).json({ message: 'modelId is required' });
    }

    const rawSceneModels = sceneModels !== undefined ? sceneModels : models;
    const sanitizedSceneModels = Array.isArray(rawSceneModels)
      ? rawSceneModels.map((m) =>
          m && typeof m === 'object'
            ? {
                ...m,
                ...(m.url ? { url: toRelativeStoragePath(m.url) } : {}),
                ...(m.thumbnailUrl ? { thumbnailUrl: toRelativeStoragePath(m.thumbnailUrl) } : {})
              }
            : m
        )
      : undefined;

    const update = { updatedAt: new Date() };
    if (materialSettings !== undefined) update.materialSettings = materialSettings;
    if (transformValues !== undefined) update.transformValues = transformValues;
    if (hotspots !== undefined) update.hotspots = Array.isArray(hotspots) ? hotspots : [];
    if (sanitizedSceneModels !== undefined) update.sceneModels = sanitizedSceneModels;

    let updated = await ThreedModel.findOneAndUpdate({ modelId }, { $set: update }, { new: true });
    if (!updated) {
      updated = await InteractionThreedModel.findOneAndUpdate({ v_id: modelId }, { $set: update }, { new: true });
    }

    res.status(200).json({ success: true, model: updated });
  } catch (error) {
    console.error('[3D Models] Save settings error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to save settings' });
  }
};

/**
 * POST /api/3d-models/save-hotspots
 * Dedicated hotspots save
 */
const saveHotspots = async (req, res) => {
  try {
    const { modelId, hotspots, displayName } = req.body;
    if (!modelId) {
      return res.status(400).json({ message: 'modelId is required' });
    }

    const cleanHotspots = Array.isArray(hotspots)
      ? hotspots.map((h) => ({
          id: String(h?.id || `hs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
          label: String(h?.label || ''),
          description: String(h?.description || ''),
          color: String(h?.color || '#EC5137'),
          position: Array.isArray(h?.position) ? h.position.map(Number) : [0, 0, 0],
          normal: Array.isArray(h?.normal) ? h.normal.map(Number) : null,
          meshUuid: String(h?.meshUuid || ''),
          meshName: String(h?.meshName || ''),
          // Mesh-local anchor (keeps the pin on the exact surface point in every viewer)
          anchorMeshName: h?.anchorMeshName != null ? String(h.anchorMeshName) : undefined,
          meshIndex: Number.isInteger(h?.meshIndex) ? h.meshIndex : undefined,
          localPosition: Array.isArray(h?.localPosition) ? h.localPosition.map(Number) : undefined,
          localNormal: Array.isArray(h?.localNormal) ? h.localNormal.map(Number) : undefined,
          createdAt: Number(h?.createdAt) || Date.now()
        }))
      : [];

    const updateFields = {
      hotspots: cleanHotspots,
      updatedAt: new Date(),
      ...(displayName ? { displayName: String(displayName).trim() } : {}),
    };

    let updated = await ThreedModel.findOneAndUpdate(
      { modelId },
      { $set: updateFields },
      { new: true }
    );
    if (!updated) {
      const interactionQuery = /^[0-9a-fA-F]{24}$/.test(String(modelId))
        ? { $or: [{ v_id: modelId }, { _id: modelId }] }
        : { v_id: modelId };
      updated = await InteractionThreedModel.findOneAndUpdate(
        interactionQuery,
        { $set: updateFields },
        { new: true }
      );
    }

    if (!updated) {
      return res.status(404).json({ success: false, message: '3D model not found for hotspot update' });
    }

    res.status(200).json({ success: true, modelId, hotspots: updated.hotspots || cleanHotspots });
  } catch (error) {
    console.error('[3D Models] Save hotspots error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to save hotspots' });
  }
};

/**
 * POST /api/3d-models/save-session & GET /api/3d-models/get-session
 */
const saveSession = async (req, res) => {
  try {
    const { state } = req.body;
    const authEmail = (req.user?.emailId || req.user?.email || '').trim().toLowerCase();
    const userIdentifier = req.user?.userID || req.user?.userId || authEmail;
    if (!userIdentifier || !state) {
      return res.status(400).json({ message: 'Authenticated user and state are required' });
    }

    const userDir = await getUser3DDir(userIdentifier, req);
    const sessionFile = path.join(userDir, 'session.json');
    await fs.promises.writeFile(sessionFile, JSON.stringify(state, null, 2), 'utf-8');

    res.status(200).json({ success: true, message: '3D Session saved successfully' });
  } catch (error) {
    console.error('[3D Models] Save session error:', error);
    res.status(500).json({ success: false, message: error.message || 'Server error' });
  }
};

const getSession = async (req, res) => {
  try {
    const authEmail = (req.user?.emailId || req.user?.email || '').trim().toLowerCase();
    const userIdentifier = req.user?.userID || req.user?.userId || authEmail;
    if (!userIdentifier) {
      return res.status(401).json({ message: 'Authenticated user identity is required' });
    }

    const userDir = await getUser3DDir(userIdentifier, req);
    const sessionFile = path.join(userDir, 'session.json');
    if (fs.existsSync(sessionFile)) {
      const content = await fs.promises.readFile(sessionFile, 'utf-8');
      const state = JSON.parse(content);
      return res.status(200).json({ success: true, state, session: state });
    }

    res.status(404).json({ success: false, message: 'No active session found' });
  } catch (error) {
    console.warn('[3D Models] Notice: No session found:', error.message);
    res.status(404).json({ success: false, message: 'No active session found' });
  }
};

/**
 * POST /api/3d-models/rename-model
 */
const renameModel = async (req, res) => {
  try {
    const { emailId, oldName, newName, modelId } = req.body;
    if (!emailId || !oldName || !newName) {
      return res.status(400).json({ message: 'Missing required fields' });
    }

    const ext = path.extname(oldName);
    let cleanNewName = newName.replace(/[^a-z0-9._-]/gi, '_');
    if (!cleanNewName.toLowerCase().endsWith(ext.toLowerCase())) {
      cleanNewName += ext;
    }

    const userIdentifier = req.body?.userID || req.user?.userId || req.user?.userID || emailId;
    const userDir = await getUser3DDir(userIdentifier, req);
    const oldPath = path.join(userDir, oldName);
    const newPath = path.join(userDir, cleanNewName);

    if (fs.existsSync(oldPath)) {
      try {
        fs.renameSync(oldPath, newPath);
      } catch (rErr) {
        fs.copyFileSync(oldPath, newPath);
        fs.unlinkSync(oldPath);
      }
    }

    const newUrl = toStorageUrl(newPath);
    let model = null;
    if (modelId) {
      model = await ThreedModel.findOne({ modelId });
    }
    if (!model) {
      model = await ThreedModel.findOne({ userEmail: emailId, name: oldName });
    }

    if (model) {
      model.name = cleanNewName;
      model.url = newUrl;
      model.updatedAt = new Date();
      await model.save();
    }

    res.status(200).json({
      success: true,
      message: 'Model renamed successfully',
      newName: cleanNewName,
      url: newUrl
    });
  } catch (error) {
    console.error('[3D Models] Rename error:', error);
    res.status(500).json({ success: false, message: error.message || 'Rename failed' });
  }
};

/**
 * POST /api/3d-models/rename-label
 */
const renameLabel = async (req, res) => {
  try {
    const { emailId, modelId, newName } = req.body;
    if (!modelId || !newName) {
      return res.status(400).json({ message: 'Missing required fields' });
    }

    const cleanLabel = newName.trim();
    let model = await ThreedModel.findOneAndUpdate(
      { modelId },
      { $set: { displayName: cleanLabel, updatedAt: new Date() } },
      { new: true }
    );
    if (!model) {
      model = await InteractionThreedModel.findOneAndUpdate(
        { v_id: modelId },
        { $set: { displayName: cleanLabel, updatedAt: new Date() } },
        { new: true }
      );
    }

    res.status(200).json({
      success: true,
      message: 'Model label updated',
      displayName: cleanLabel
    });
  } catch (error) {
    console.error('[3D Models] Rename label error:', error);
    res.status(500).json({ success: false, message: error.message || 'Label rename failed' });
  }
};

/**
 * DELETE /api/3d-models/delete-model/:emailId/:modelId or /api/3d-models/delete-model/:modelId
 */
const deleteModel = async (req, res) => {
  try {
    const { emailId, modelId } = req.params;
    const targetModelId = modelId || emailId; // handles both URL shapes
    const authEmail = (req.user?.emailId || req.user?.email || '').trim().toLowerCase();
    const authUserId = String(req.user?.userID || req.user?.userId || '').trim();

    if (!authEmail && !authUserId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const ownerOr = [];
    if (authEmail) {
      ownerOr.push({ userEmail: authEmail }, { emailId: authEmail });
    }
    if (authUserId) {
      ownerOr.push({ userID: authUserId }, { userId: authUserId });
    }

    const model = await ThreedModel.findOne({
      $and: [
        { $or: [{ modelId: targetModelId }, { _id: targetModelId.match(/^[0-9a-fA-F]{24}$/) ? targetModelId : null }] },
        { $or: ownerOr }
      ]
    });

    if (model) {
      // Delete file on disk if exists
      const userIdentifier = authUserId || authEmail;
      const userDir = await getUser3DDir(userIdentifier, req);
      const filePath = path.join(userDir, model.name);
      if (fs.existsSync(filePath)) {
        try { fs.unlinkSync(filePath); } catch (_) {}
      }
      await ThreedModel.deleteOne({ _id: model._id });
      return res.status(200).json({ success: true, message: 'Model deleted successfully' });
    }

    const interactionModel = await InteractionThreedModel.findOne({
      $and: [{ v_id: targetModelId }, { $or: ownerOr }]
    });
    if (interactionModel) {
      await InteractionThreedModel.deleteOne({ _id: interactionModel._id });
      return res.status(200).json({ success: true, message: 'Interaction model deleted successfully' });
    }

    res.status(404).json({ success: false, message: 'Model record not found or not owned by user' });
  } catch (error) {
    console.error('[3D Models] Delete error:', error);
    res.status(500).json({ success: false, message: 'Delete failed' });
  }
};

/**
 * POST /api/3d-models/delete-multiple-models
 */
const deleteMultipleModels = async (req, res) => {
  try {
    const { modelIds } = req.body;
    if (!Array.isArray(modelIds) || modelIds.length === 0) {
      return res.status(400).json({ message: 'modelIds array is required' });
    }

    const authEmail = (req.user?.emailId || req.user?.email || '').trim().toLowerCase();
    const authUserId = String(req.user?.userID || req.user?.userId || '').trim();
    if (!authEmail && !authUserId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const ownerOr = [];
    if (authEmail) ownerOr.push({ userEmail: authEmail }, { emailId: authEmail });
    if (authUserId) ownerOr.push({ userID: authUserId }, { userId: authUserId });

    const userIdentifier = authUserId || authEmail;
    const userDir = await getUser3DDir(userIdentifier, req);
    const models = await ThreedModel.find({
      $and: [{ modelId: { $in: modelIds } }, { $or: ownerOr }]
    });
    for (const m of models) {
      const filePath = path.join(userDir, m.name);
      if (fs.existsSync(filePath)) {
        try { fs.unlinkSync(filePath); } catch (_) {}
      }
    }

    const delRes = await ThreedModel.deleteMany({
      $and: [{ modelId: { $in: modelIds } }, { $or: ownerOr }]
    });
    await InteractionThreedModel.deleteMany({
      $and: [{ v_id: { $in: modelIds } }, { $or: ownerOr }]
    });

    res.status(200).json({ success: true, message: `${delRes.deletedCount || 0} models deleted` });
  } catch (error) {
    console.error('[3D Models] Multiple delete error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete models' });
  }
};

module.exports = {
  getModels,
  getModelById,
  uploadChunk,
  cancelUpload,
  convertModel,
  getConvertedFile,
  saveSettings,
  saveHotspots,
  saveSession,
  getSession,
  renameModel,
  renameLabel,
  deleteModel,
  deleteMultipleModels
};
