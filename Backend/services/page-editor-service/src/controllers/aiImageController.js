const dns = require('dns');
const fs = require('fs');
const https = require('https');
const os = require('os');

// Prefer IPv4 for external API calls (avoids Node fetch hanging on broken IPv6 routes to Cloudflare)
try {
  dns.setDefaultResultOrder('ipv4first');
} catch (_) {}
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const mongoose = require('mongoose');
const User = require('../../../../shared/models/User');
const AiImageHistory = require('../../../../shared/models/AiImageHistory');
const { getStorageRoot, sanitizeEmail } = require('../utils/storageHelper');
const { getAuthUser } = require('../utils/userHelper');

const execFileAsync = promisify(execFile);

const getAiImageServiceBase = () =>
  (process.env.IMAGE_GEN_SERVICE_URL || 'http://127.0.0.1:8020').replace(/\/+$/, '');

const getCloudflareConfig = () => ({
  accountId: (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim(),
  apiToken: (process.env.CLOUDFLARE_API_TOKEN || '').trim(),
  model: (process.env.CLOUDFLARE_FLUX_MODEL || '@cf/black-forest-labs/flux-2-klein-4b').trim(),
});

const hasCloudflareConfig = () => {
  const { accountId, apiToken } = getCloudflareConfig();
  return Boolean(accountId && apiToken);
};

const getAiImageProviderMode = () => {
  const raw = (process.env.IMAGE_GEN_PROVIDER || 'auto').trim().toLowerCase();
  if (raw === 'cloudflare' || raw === 'microservice') return raw;
  return 'auto';
};

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Returns today's YYYY-MM-DD (preferring validated client local date) and yesterday's YYYY-MM-DD.
 */
const resolveDateKeys = (clientTodayKey) => {
  let todayKey = null;
  if (clientTodayKey && DATE_KEY_RE.test(String(clientTodayKey).trim())) {
    todayKey = String(clientTodayKey).trim();
  } else {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    todayKey = `${y}-${m}-${d}`;
  }

  const [y, m, d] = todayKey.split('-').map(Number);
  const yesterdayDt = new Date(Date.UTC(y, m - 1, d - 1));
  const yesterdayKey = yesterdayDt.toISOString().slice(0, 10);
  return { todayKey, yesterdayKey };
};

/**
 * Resolves authoritative Mongo User identifiers + storage folder (e.g. FLIPI0004).
 */
const resolveAiImageOwner = async (req) => {
  const auth = getAuthUser(req);
  let objectId = auth.objectId;
  let userID = auth.customUserId;
  let emailId = auth.emailId;

  if (!userID) {
    const hdrUser = String(req.headers['x-user-id'] || '').trim();
    if (hdrUser && !/^[0-9a-fA-F]{24}$/.test(hdrUser)) {
      userID = hdrUser;
    }
  }
  if (!objectId && mongoose.Types.ObjectId.isValid(req.headers['x-user-object-id'])) {
    objectId = new mongoose.Types.ObjectId(req.headers['x-user-object-id']);
  }
  if (!emailId && req.headers['x-user-email']) {
    emailId = String(req.headers['x-user-email']).trim().toLowerCase();
  }

  // Fill missing canonical fields from User collection when available
  if ((!userID || !objectId || !emailId) && (objectId || userID || emailId)) {
    try {
      const lookupConds = [];
      if (objectId) lookupConds.push({ _id: objectId });
      if (userID) lookupConds.push({ userID });
      if (emailId) lookupConds.push({ emailId });
      const userDoc = await User.findOne({ $or: lookupConds })
        .select('_id userID emailId')
        .lean();
      if (userDoc) {
        if (!objectId) objectId = userDoc._id;
        if (!userID && userDoc.userID) userID = String(userDoc.userID).trim();
        if (!emailId && userDoc.emailId) emailId = String(userDoc.emailId).trim().toLowerCase();
      }
    } catch (_) {}
  }

  const safeFolder = String(
    userID || (objectId ? objectId.toString() : null) || (emailId ? sanitizeEmail(emailId) : null) || 'anonymous'
  ).replace(/[^a-zA-Z0-9_-]/g, '_');

  const ownerConds = [];
  if (objectId) ownerConds.push({ userObjectID: objectId });
  if (userID) ownerConds.push({ userID });
  if (emailId) ownerConds.push({ userEmail: emailId });

  return {
    userObjectID: objectId,
    userID: userID || safeFolder,
    emailId,
    storageFolder: safeFolder,
    ownerQuery: ownerConds.length === 1 ? ownerConds[0] : ownerConds.length > 1 ? { $or: ownerConds } : null,
  };
};

const parseMimeAndBuffer = (base64OrDataUri, fallbackMime = 'image/png') => {
  let mime = fallbackMime;
  let cleanBase64 = String(base64OrDataUri || '');
  const dataUriMatch = cleanBase64.match(/^data:([^;]+);base64,(.+)$/i);
  if (dataUriMatch) {
    mime = dataUriMatch[1].toLowerCase();
    cleanBase64 = dataUriMatch[2];
  }
  const ext = mime.includes('jpeg') || mime.includes('jpg')
    ? 'jpg'
    : mime.includes('webp')
      ? 'webp'
      : 'png';
  return {
    mimeType: mime,
    ext,
    buffer: Buffer.from(cleanBase64, 'base64'),
  };
};

/**
 * Persists an AI generated or attached source image under:
 * <storageRoot>/aiGeneration/images/<userID>/[sources/]<filename>
 */
const saveImageToDisk = async ({ base64OrDataUri, mimeType = 'image/png', userFolder, isSource = false }) => {
  const { mimeType: resolvedMime, ext, buffer } = parseMimeAndBuffer(base64OrDataUri, mimeType);
  const storageRoot = getStorageRoot();
  const subParts = ['aiGeneration', 'images', userFolder];
  if (isSource) subParts.push('sources');

  const targetDir = path.join(storageRoot, ...subParts);
  await fs.promises.mkdir(targetDir, { recursive: true });

  const fileName = `${isSource ? 'src' : 'ai'}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const fullPath = path.join(targetDir, fileName);
  await fs.promises.writeFile(fullPath, buffer);

  const imageUrl = `/storage/${subParts.join('/')}/${fileName}`;
  return { fileName, imageUrl, mimeType: resolvedMime };
};

/**
 * Safely reads a local /storage/... image back as data URI for follow-up AI edits
 * without requiring the client to re-upload full base64 payloads.
 */
const readStorageUrlAsDataUri = async (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const idx = rawUrl.indexOf('/storage/');
  if (idx === -1) return null;

  const relPath = decodeURIComponent(rawUrl.slice(idx + '/storage/'.length)).replace(/^\/+/, '');
  const storageRoot = path.resolve(getStorageRoot());
  const absPath = path.resolve(storageRoot, relPath);

  if (!absPath.startsWith(storageRoot + path.sep)) {
    return null;
  }

  const buf = await fs.promises.readFile(absPath);
  const ext = path.extname(absPath).toLowerCase();
  const mime = ext === '.jpg' || ext === '.jpeg'
    ? 'image/jpeg'
    : ext === '.webp'
      ? 'image/webp'
      : 'image/png';
  return `data:${mime};base64,${buf.toString('base64')}`;
};

const snapDimension16 = (val, maxDim = 1536) => {
  const clamped = Math.max(256, Math.min(Number(val) || 1024, maxDim));
  return Math.max(256, Math.floor(clamped / 16) * 16);
};

const detectImageMeta = (buf) => {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return { mimeType: 'image/png', ext: 'png', width: null, height: null };
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { mimeType: 'image/png', ext: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) break;
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        return {
          mimeType: 'image/jpeg',
          ext: 'jpg',
          height: buf.readUInt16BE(i + 5),
          width: buf.readUInt16BE(i + 7),
        };
      }
      if (len < 2) break;
      i += 2 + len;
    }
    return { mimeType: 'image/jpeg', ext: 'jpg', width: null, height: null };
  }
  // WEBP: RIFF....WEBP
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return { mimeType: 'image/webp', ext: 'webp', width: null, height: null };
  }
  return { mimeType: 'image/png', ext: 'png', width: null, height: null };
};

/**
 * Cloudflare FLUX.2 requires each input_image_N to be strictly smaller than 512x512.
 * Uses sips (macOS) or cwebp+dwebp (Alpine Docker) to downscale larger images cleanly.
 */
const prepareCloudflareInputImage = async (base64OrDataUri) => {
  const { buffer, mimeType, ext } = parseMimeAndBuffer(base64OrDataUri, 'image/png');
  const meta = detectImageMeta(buffer);
  const resolvedMime = meta.mimeType || mimeType;
  const resolvedExt = meta.ext || ext;
  if (meta.width && meta.height && Math.max(meta.width, meta.height) < 512) {
    return { buffer, mimeType: resolvedMime, filename: `input.${resolvedExt}` };
  }

  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'cf_flux_'));
  const inPath = path.join(tmpDir, `in.${resolvedExt}`);
  const outPngPath = path.join(tmpDir, 'out.png');
  try {
    await fs.promises.writeFile(inPath, buffer);
    if (process.platform === 'darwin') {
      await execFileAsync('sips', ['-s', 'format', 'png', '-Z', '504', inPath, '--out', outPngPath], {
        timeout: 15000,
      });
      const outBuf = await fs.promises.readFile(outPngPath);
      return { buffer: outBuf, mimeType: 'image/png', filename: 'input.png' };
    }

    // Linux / Alpine container (libwebp-tools: cwebp + dwebp)
    const webpPath = path.join(tmpDir, 'resized.webp');
    let targetW = 504;
    let targetH = 0;
    if (meta.width && meta.height && meta.height > meta.width) {
      targetW = 0;
      targetH = 504;
    }
    await execFileAsync('cwebp', ['-quiet', '-resize', String(targetW), String(targetH), inPath, '-o', webpPath], {
      timeout: 15000,
    });
    await execFileAsync('dwebp', ['-quiet', webpPath, '-o', outPngPath], { timeout: 15000 });
    const outBuf = await fs.promises.readFile(outPngPath);
    return { buffer: outBuf, mimeType: 'image/png', filename: 'input.png' };
  } catch (_) {
    return { buffer, mimeType: resolvedMime, filename: `input.${resolvedExt}` };
  } finally {
    fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
};

const postMultipartIpv4 = (urlString, { headers, bodyBuffer, timeoutMs = 25000 }) =>
  new Promise((resolve, reject) => {
    const u = new URL(urlString);
    const req = https.request(
      {
        hostname: u.hostname,
        port: 443,
        path: u.pathname + u.search,
        method: 'POST',
        family: 4,
        agent: false,
        headers: {
          ...headers,
          'Content-Length': bodyBuffer.length,
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode || 500,
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      const err = new Error('Cloudflare AI image request timed out');
      err.name = 'TimeoutError';
      req.destroy(err);
    });
    req.on('error', reject);
    req.write(bodyBuffer);
    req.end();
  });

/**
 * Calls Cloudflare Workers AI (@cf/black-forest-labs/flux-2-klein-4b) via multipart/form-data
 * with automatic retry on cold-start hangs, and normalizes output to match the microservice shape.
 */
const callCloudflareFluxKlein = async (endpoint, payload) => {
  const { accountId, apiToken, model } = getCloudflareConfig();
  if (!accountId || !apiToken) {
    const err = new Error('Cloudflare Workers AI credentials are not configured.');
    err.statusCode = 503;
    throw err;
  }

  const startedAt = Date.now();
  const isEdit = endpoint === '/edit';
  const width = snapDimension16(payload.width || (isEdit ? 512 : 1024));
  const height = snapDimension16(payload.height || (isEdit ? 512 : 1024));

  const form = new FormData();
  form.append('prompt', String(payload.prompt || '').trim());
  form.append('width', String(width));
  form.append('height', String(height));

  if (isEdit) {
    const rawInputs = [];
    if (payload.image_base64) rawInputs.push(payload.image_base64);
    if (Array.isArray(payload.reference_images_base64)) {
      rawInputs.push(...payload.reference_images_base64);
    }
    const maxInputs = rawInputs.slice(0, 4);
    for (let i = 0; i < maxInputs.length; i += 1) {
      const prepared = await prepareCloudflareInputImage(maxInputs[i]);
      form.append(
        `input_image_${i}`,
        new Blob([prepared.buffer], { type: prepared.mimeType }),
        prepared.filename
      );
    }
  }

  const serialized = new Response(form);
  const contentType = serialized.headers.get('content-type');
  const bodyBuffer = Buffer.from(await serialized.arrayBuffer());
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`;

  const maxAttempts = 3;
  const attemptTimeoutMs = Number(process.env.CLOUDFLARE_ATTEMPT_TIMEOUT_MS) || 25000;
  let lastError = null;
  let data = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const resp = await postMultipartIpv4(url, {
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': contentType,
        },
        bodyBuffer,
        timeoutMs: attemptTimeoutMs,
      });

      let parsed = {};
      try {
        parsed = JSON.parse(resp.text || '{}');
      } catch (_) {}

      if (resp.status >= 200 && resp.status < 300 && parsed.success !== false && parsed?.result?.image) {
        data = parsed;
        break;
      }

      const msg =
        (Array.isArray(parsed.errors) && parsed.errors[0]?.message) ||
        parsed.message ||
        `Cloudflare Workers AI failed (${resp.status})`;
      const err = new Error(msg);
      err.statusCode = resp.status >= 400 && resp.status < 600 ? resp.status : 502;
      // Do not retry 4xx client/validation errors
      if (resp.status >= 400 && resp.status < 500 && resp.status !== 429) {
        throw err;
      }
      lastError = err;
    } catch (error) {
      if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500 && error.statusCode !== 429) {
        throw error;
      }
      const isTimeout = error.name === 'TimeoutError' || error.name === 'AbortError';
      const err = new Error(
        isTimeout
          ? 'Cloudflare AI image request timed out. Please try again.'
          : error.message || 'Unable to reach Cloudflare Workers AI service.'
      );
      err.statusCode = isTimeout ? 504 : error.statusCode || 503;
      lastError = err;
    }
  }

  if (!data) {
    throw lastError || new Error('Cloudflare Workers AI failed.');
  }

  const imageBase64 = data?.result?.image;
  if (!imageBase64) {
    const err = new Error('Cloudflare Workers AI returned no image data.');
    err.statusCode = 502;
    throw err;
  }

  const outBuf = Buffer.from(imageBase64, 'base64');
  const outMeta = detectImageMeta(outBuf);
  return {
    image_base64: imageBase64,
    mime_type: outMeta.mimeType,
    width: outMeta.width || width,
    height: outMeta.height || height,
    seed: payload.seed ?? null,
    time_taken_ms: Date.now() - startedAt,
  };
};

/**
 * Calls the FLUX.2-klein-4B microservice (or Cloudflare Workers AI) and returns normalized payload.
 */
const callAiImageService = async (endpoint, payload) => {
  const providerMode = getAiImageProviderMode();
  if (providerMode === 'cloudflare') {
    return callCloudflareFluxKlein(endpoint, payload);
  }

  const baseUrl = getAiImageServiceBase();
  let resp;
  try {
    resp = await fetch(`${baseUrl}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(600000),
    });
  } catch (error) {
    if (providerMode === 'auto' && hasCloudflareConfig()) {
      return callCloudflareFluxKlein(endpoint, payload);
    }
    const isTimeout = error.name === 'TimeoutError' || error.name === 'AbortError';
    const err = new Error(
      isTimeout
        ? 'AI image generation timed out. Please try again.'
        : 'AI image service is temporarily unavailable. Ensure flipibook-image-gen is running.'
    );
    err.statusCode = isTimeout ? 504 : 503;
    throw err;
  }

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(data.detail || data.message || 'AI image generation failed');
    err.statusCode = resp.status >= 400 && resp.status < 600 ? resp.status : 502;
    throw err;
  }
  return data;
};

const formatHistoryDto = (doc) => ({
  id: String(doc._id),
  prompt: doc.prompt,
  isEdited: Boolean(doc.isEdited),
  mode: doc.mode || (doc.isEdited ? 'edit' : 'generate'),
  imageUrl: doc.imageUrl,
  sourceImageUrl: doc.sourceImageUrl || null,
  sourceTag: doc.sourceTag || null,
  parentHistoryId: doc.parentHistoryId ? String(doc.parentHistoryId) : null,
  width: doc.width,
  height: doc.height,
  aspectLabel: doc.aspectLabel || null,
  resolutionPreset: doc.resolutionPreset || null,
  seed: doc.seed ?? null,
  timeTakenMs: doc.timeTakenMs ?? null,
  dateKey: doc.dateKey,
  createdAt: doc.createdAt,
});

/**
 * Check availability of the local/VPS FLUX.2-klein-4B image microservice
 * @route GET /api/page-editor/ai-image/status
 */
const getAiImageStatus = async (req, res) => {
  const providerMode = getAiImageProviderMode();
  const cf = getCloudflareConfig();

  if (providerMode === 'cloudflare') {
    const ready = hasCloudflareConfig();
    return res.status(ready ? 200 : 503).json({
      success: ready,
      available: ready,
      provider: 'cloudflare',
      service: 'Cloudflare-Workers-AI',
      model_id: cf.model,
      device: 'cloudflare-workers-ai',
      ...(ready ? {} : { message: 'Cloudflare Workers AI credentials missing' }),
    });
  }

  const baseUrl = getAiImageServiceBase();
  try {
    const resp = await fetch(`${baseUrl}/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(4000),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      if (providerMode === 'auto' && hasCloudflareConfig()) {
        return res.status(200).json({
          success: true,
          available: true,
          provider: 'cloudflare',
          service: 'Cloudflare-Workers-AI',
          model_id: cf.model,
          device: 'cloudflare-workers-ai',
        });
      }
      return res.status(503).json({ success: false, available: false, message: 'AI image service is unavailable' });
    }
    return res.status(200).json({
      success: true,
      available: Boolean(data.local_model_ready || data.model_loaded || data.status === 'healthy'),
      provider: data.backend_mode === 'cloudflare' ? 'cloudflare' : 'microservice',
      ...data,
    });
  } catch (error) {
    if (providerMode === 'auto' && hasCloudflareConfig()) {
      return res.status(200).json({
        success: true,
        available: true,
        provider: 'cloudflare',
        service: 'Cloudflare-Workers-AI',
        model_id: cf.model,
        device: 'cloudflare-workers-ai',
      });
    }
    return res.status(200).json({
      success: true,
      available: false,
      message: 'AI image service is offline',
      error: error.message,
    });
  }
};

/**
 * Generate an image from text prompt, save to disk & persist context in MongoDB
 * @route POST /api/page-editor/ai-image/generate
 */
const generateAiImage = async (req, res) => {
  try {
    const {
      prompt,
      width = 1024,
      height = 1024,
      num_inference_steps = 4,
      guidance_scale = 1.0,
      seed,
      output_format = 'png',
      aspectLabel = null,
      resolutionPreset = null,
      bookId = null,
      pageIndex = null,
      todayKey: clientTodayKey = null,
    } = req.body || {};

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ success: false, message: 'Prompt is required.' });
    }

    const owner = await resolveAiImageOwner(req);
    const { todayKey } = resolveDateKeys(clientTodayKey);

    const data = await callAiImageService('/generate', {
      prompt: prompt.trim(),
      width,
      height,
      num_inference_steps,
      guidance_scale,
      ...(seed !== undefined && seed !== null && seed !== '' ? { seed: Number(seed) } : {}),
      output_format,
    });

    if (!data.image_base64) {
      return res.status(502).json({ success: false, message: 'AI image service returned no image data.' });
    }

    const saved = await saveImageToDisk({
      base64OrDataUri: data.image_base64,
      mimeType: data.mime_type || 'image/png',
      userFolder: owner.storageFolder,
      isSource: false,
    });

    const historyDoc = await AiImageHistory.create({
      userObjectID: owner.userObjectID,
      userID: owner.userID,
      userEmail: owner.emailId,
      prompt: prompt.trim(),
      isEdited: false,
      mode: 'generate',
      imageUrl: saved.imageUrl,
      fileName: saved.fileName,
      mimeType: saved.mimeType,
      width: data.width || width,
      height: data.height || height,
      aspectLabel,
      resolutionPreset,
      seed: data.seed ?? null,
      timeTakenMs: data.time_taken_ms ?? null,
      bookId: bookId ? String(bookId) : null,
      pageIndex: typeof pageIndex === 'number' ? pageIndex : null,
      dateKey: todayKey,
    });

    const historyItem = formatHistoryDto(historyDoc);
    return res.status(200).json({
      success: true,
      imageUrl: saved.imageUrl,
      mime_type: saved.mimeType,
      width: historyItem.width,
      height: historyItem.height,
      seed: historyItem.seed,
      time_taken_ms: historyItem.timeTakenMs,
      historyItem,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'AI image generation failed',
    });
  }
};

/**
 * Edit / correct an existing image using a text prompt, save to disk & persist context in MongoDB
 * @route POST /api/page-editor/ai-image/edit
 */
const editAiImage = async (req, res) => {
  try {
    const {
      prompt,
      image_base64,
      sourceImageUrl = null,
      parentHistoryId = null,
      sourceTag = null,
      reference_images_base64,
      width,
      height,
      num_inference_steps = 4,
      guidance_scale = 1.0,
      seed,
      output_format = 'png',
      aspectLabel = null,
      resolutionPreset = null,
      bookId = null,
      pageIndex = null,
      todayKey: clientTodayKey = null,
    } = req.body || {};

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ success: false, message: 'Correction prompt is required.' });
    }

    const owner = await resolveAiImageOwner(req);
    const { todayKey } = resolveDateKeys(clientTodayKey);

    let effectiveSeed = seed !== undefined && seed !== null && seed !== '' ? Number(seed) : null;
    let validParentId = null;

    if (parentHistoryId && mongoose.Types.ObjectId.isValid(parentHistoryId)) {
      validParentId = new mongoose.Types.ObjectId(parentHistoryId);
      if (effectiveSeed === null || Number.isNaN(effectiveSeed)) {
        const parentDoc = await AiImageHistory.findById(validParentId).select('seed imageUrl').lean();
        if (parentDoc?.seed !== undefined && parentDoc?.seed !== null) {
          effectiveSeed = Number(parentDoc.seed);
        }
      }
    }

    // Resolve input image bytes (either direct base64 upload or already-persisted /storage URL)
    let resolvedInputBase64 = image_base64 || null;
    let persistedSourceUrl = sourceImageUrl || null;

    if (!resolvedInputBase64 && persistedSourceUrl) {
      resolvedInputBase64 = await readStorageUrlAsDataUri(persistedSourceUrl);
    }

    if (!resolvedInputBase64 && (!Array.isArray(reference_images_base64) || reference_images_base64.length === 0)) {
      return res.status(400).json({ success: false, message: 'Source image is required for image correction.' });
    }

    // Persist newly uploaded local reference images to AIGeneratedImages/<userID>/sources/
    if (resolvedInputBase64 && !persistedSourceUrl) {
      try {
        const savedSrc = await saveImageToDisk({
          base64OrDataUri: resolvedInputBase64,
          userFolder: owner.storageFolder,
          isSource: true,
        });
        persistedSourceUrl = savedSrc.imageUrl;
      } catch (_) {}
    }

    const data = await callAiImageService('/edit', {
      prompt: prompt.trim(),
      ...(resolvedInputBase64 ? { image_base64: resolvedInputBase64 } : {}),
      ...(Array.isArray(reference_images_base64) ? { reference_images_base64 } : {}),
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
      num_inference_steps,
      guidance_scale,
      ...(effectiveSeed !== null && !Number.isNaN(effectiveSeed) ? { seed: effectiveSeed } : {}),
      output_format,
    });

    if (!data.image_base64) {
      return res.status(502).json({ success: false, message: 'AI image service returned no edited image data.' });
    }

    const saved = await saveImageToDisk({
      base64OrDataUri: data.image_base64,
      mimeType: data.mime_type || 'image/png',
      userFolder: owner.storageFolder,
      isSource: false,
    });

    const finalSeed = data.seed ?? effectiveSeed ?? null;
    const historyDoc = await AiImageHistory.create({
      userObjectID: owner.userObjectID,
      userID: owner.userID,
      userEmail: owner.emailId,
      prompt: prompt.trim(),
      isEdited: true,
      mode: 'edit',
      imageUrl: saved.imageUrl,
      fileName: saved.fileName,
      mimeType: saved.mimeType,
      width: data.width || width || null,
      height: data.height || height || null,
      aspectLabel,
      resolutionPreset,
      seed: finalSeed,
      timeTakenMs: data.time_taken_ms ?? null,
      parentHistoryId: validParentId,
      sourceImageUrl: persistedSourceUrl,
      sourceTag: sourceTag || null,
      bookId: bookId ? String(bookId) : null,
      pageIndex: typeof pageIndex === 'number' ? pageIndex : null,
      dateKey: todayKey,
    });

    const historyItem = formatHistoryDto(historyDoc);
    return res.status(200).json({
      success: true,
      imageUrl: saved.imageUrl,
      mime_type: saved.mimeType,
      width: historyItem.width,
      height: historyItem.height,
      seed: historyItem.seed,
      time_taken_ms: historyItem.timeTakenMs,
      historyItem,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'AI image correction failed',
    });
  }
};

/**
 * Queries one single day's chunk (<= limit items) plus next older date pointer.
 */
const fetchDayChunk = async ({ ownerQuery, targetDateKey, before = null, limit = 6 }) => {
  const filter = {
    ...ownerQuery,
    dateKey: targetDateKey,
    ...(before ? { createdAt: { $lt: new Date(before) } } : {}),
  };

  const rows = await AiImageHistory.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit + 1)
    .lean();

  const hasMoreInDay = rows.length > limit;
  const pageRows = hasMoreInDay ? rows.slice(0, limit) : rows;
  // Chronological order (oldest -> newest) for chat stream rendering
  const items = pageRows.reverse().map(formatHistoryDto);

  if (hasMoreInDay && items.length > 0) {
    return {
      items,
      hasMore: true,
      nextDateKey: targetDateKey,
      nextBefore: items[0].createdAt,
    };
  }

  const olderDayDoc = await AiImageHistory.findOne({
    ...ownerQuery,
    dateKey: { $lt: targetDateKey },
  })
    .sort({ dateKey: -1 })
    .select('dateKey')
    .lean();

  return {
    items,
    hasMore: Boolean(olderDayDoc?.dateKey),
    nextDateKey: olderDayDoc?.dateKey || null,
    nextBefore: null,
  };
};

/**
 * Day-by-day lightweight paginated AI image history for chat view.
 * - Initial open (`!dateKey`): loads today's data; if today is empty, loads yesterday's data.
 * - Scroll-to-top (`dateKey` provided): loads small chunks day by day going backwards.
 * @route GET /api/page-editor/ai-image/history
 */
const getAiImageHistory = async (req, res) => {
  try {
    const owner = await resolveAiImageOwner(req);
    if (!owner.ownerQuery) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const parsedLimit = Math.min(12, Math.max(1, parseInt(req.query.limit, 10) || 6));
    const { todayKey, yesterdayKey } = resolveDateKeys(req.query.todayKey);
    const requestedDateKey =
      req.query.dateKey && DATE_KEY_RE.test(String(req.query.dateKey).trim())
        ? String(req.query.dateKey).trim()
        : null;
    const before = req.query.before ? String(req.query.before) : null;

    // Incremental scroll-up chunk for a specific older day (or remaining chunk of active day)
    if (requestedDateKey) {
      const chunk = await fetchDayChunk({
        ownerQuery: owner.ownerQuery,
        targetDateKey: requestedDateKey,
        before,
        limit: parsedLimit,
      });
      return res.status(200).json({
        success: true,
        activeDateKey: requestedDateKey,
        ...chunk,
      });
    }

    // Initial open: 1) Check Today
    const todayChunk = await fetchDayChunk({
      ownerQuery: owner.ownerQuery,
      targetDateKey: todayKey,
      limit: parsedLimit,
    });
    if (todayChunk.items.length > 0) {
      return res.status(200).json({
        success: true,
        activeDateKey: todayKey,
        ...todayChunk,
      });
    }

    // Initial open: 2) Today is empty -> Check Yesterday
    const yesterdayChunk = await fetchDayChunk({
      ownerQuery: owner.ownerQuery,
      targetDateKey: yesterdayKey,
      limit: parsedLimit,
    });
    if (yesterdayChunk.items.length > 0) {
      return res.status(200).json({
        success: true,
        activeDateKey: yesterdayKey,
        ...yesterdayChunk,
      });
    }

    // Both today & yesterday empty: return empty initial list + pointer to next older non-empty day (if any)
    return res.status(200).json({
      success: true,
      activeDateKey: null,
      items: [],
      hasMore: yesterdayChunk.hasMore,
      nextDateKey: yesterdayChunk.nextDateKey,
      nextBefore: null,
    });
  } catch (error) {
    console.error('[AI Image History Error]:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to load AI image history',
    });
  }
};

module.exports = {
  getAiImageStatus,
  generateAiImage,
  editAiImage,
  getAiImageHistory,
};
