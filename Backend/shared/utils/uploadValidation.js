const path = require('node:path');
const fs = require('node:fs/promises');

const documents = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'odt', 'odp'];
const media = ['png', 'jpg', 'gif', 'webp', 'bmp', 'avif', 'mp4', 'webm', 'ogv', 'mov', 'avi',
  'mp3', 'wav', 'aac', 'ogg', 'flac', 'm4a', 'woff', 'woff2', 'ttf', 'otf'];
const aliases = { jpeg: 'jpg', oga: 'ogg', jfif: 'jpg' };
const invalid = () => Object.assign(new Error('Unsupported file or file contents do not match the filename'),
  { statusCode: 415, code: 'INVALID_UPLOAD' });

async function validateUpload(file, kind) {
  const extension = path.extname(file.originalname || '').slice(1).toLowerCase();
  const ext = aliases[extension] || extension;
  if (kind === 'document' && !documents.includes(ext)) throw invalid();
  if (kind === 'asset' && ![...media, ...documents, 'svg', 'glb', 'gltf'].includes(ext)) throw invalid();
  if (kind === 'page' && ext !== 'webp') throw invalid();
  if (kind === 'model' && !['glb', 'gltf', 'obj', 'fbx', 'stl', 'usdz', 'zip'].includes(ext)) throw invalid();
  if (ext === 'svg' || ext === 'gltf' || ext === 'obj') {
    if (file.size > 32 * 1024 * 1024) throw invalid();
    const source = (file.buffer || await fs.readFile(file.path)).toString('utf8');
    if (ext === 'svg' && /<svg[\s>]/i.test(source) &&
        !/<(?:\w+:)?(?:script|foreignObject|iframe|embed|object|html)\b|<!DOCTYPE|<!ENTITY|\bon\w+\s*=|javascript:|data:text\/html/i.test(source)) return;
    if (ext === 'obj' && /^v\s+[-.\d]/m.test(source) && !source.includes('\0')) return;
    if (ext === 'gltf') {
      try { if (JSON.parse(source)?.asset?.version === '2.0') return; } catch {}
    }
    throw invalid();
  }
  if (['glb', 'fbx', 'stl'].includes(ext)) {
    const handle = !file.buffer && await fs.open(file.path, 'r');
    try {
      const bytes = file.buffer || (await handle.read(Buffer.alloc(84), 0, 84, 0)).buffer;
      const header = bytes.subarray(0, 80).toString('ascii');
      if (ext === 'glb' && header.startsWith('glTF') && bytes.length >= 12 && bytes.readUInt32LE(8) === file.size) return;
      if (ext === 'fbx' && /^(Kaydara FBX Binary|; FBX)/.test(header)) return;
      if (ext === 'stl' && (/^solid\s/.test(header) || (bytes.length >= 84 && 84 + 50 * bytes.readUInt32LE(80) === file.size))) return;
    } finally { if (handle) await handle.close(); }
    throw invalid();
  }
  if (![...documents, ...media, 'usdz', 'zip'].includes(ext)) throw invalid();
  const { fileTypeFromFile, fileTypeFromBuffer } = await import('file-type');
  let detected;
  try {
    detected = file.buffer ? await fileTypeFromBuffer(file.buffer) : await fileTypeFromFile(file.path);
  } catch { throw invalid(); }
  if (detected?.ext === ext) return;
  if (detected?.ext === 'cfb' && ['doc', 'ppt', 'xls'].includes(ext)) return;
  if (detected?.ext === 'zip' && ext === 'usdz') return;
  if (ext === 'ogg' && ['oga', 'opus'].includes(detected?.ext)) return;
  throw invalid();
}

const checkUpload = kind => async (req, res, next) => {
  const files = req.file ? [req.file] : Object.values(req.files || {}).flat();
  try {
    for (const file of files) await validateUpload(file, kind);
  } catch (error) {
    await Promise.all(files.filter(file => file.path).map(file => fs.unlink(file.path).catch(() => {})));
    return res.status(error.statusCode || 503).json({ success: false, code: error.code || 'UPLOAD_UNAVAILABLE',
      message: error.statusCode ? error.message : 'File validation unavailable' });
  }
  return next();
};

module.exports = { validateUpload, checkUpload };
