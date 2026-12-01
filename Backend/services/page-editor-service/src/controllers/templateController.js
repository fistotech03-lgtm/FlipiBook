const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { Template } = require('../../../../shared/models');
const { getStorageRoot } = require('../utils/storageHelper');

const LEGACY_METADATA = {
  interior_book: {
    name: 'Corporate Modern',
    category: 'Industrial',
    badge: 'Industrial',
    formatId: 'corporate',
    formatLabel: 'A4',
    dim: 'A4 (Portrait)',
    width: 210,
    height: 297,
    description: 'A clean and professional template perfect for company profiles, business presentations and corporate brochures.',
    popular: true,
    popularity: 100
  },
  mobile_book: {
    name: 'Mobile App & Tech Showcase',
    category: 'Product Catalog',
    badge: 'Product Catalog',
    formatId: 'corporate',
    formatLabel: 'A4',
    dim: 'A4 (Portrait)',
    width: 210,
    height: 297,
    description: 'Full 12-page digital mobile app, tech device showcase and modern product catalog booklet.',
    popular: true,
    popularity: 99
  }
};

const sortPageFiles = (files) =>
  files
    .filter((f) => f.toLowerCase().endsWith('.svg'))
    .sort((a, b) => (parseInt(a.replace(/\D/g, ''), 10) || 0) - (parseInt(b.replace(/\D/g, ''), 10) || 0));

let hasSyncedBooks = false;
let hasSyncedPopups = false;

/**
 * Sync template folders from <storageRoot>/templates/{bookTemplates,popupTemplates}
 * into the MongoDB `templates` collection if not yet registered.
 */
async function syncTemplatesFromStorage({ force = false, only = null } = {}) {
  const storageRoot = getStorageRoot();
  const bookTemplatesDir = path.join(storageRoot, 'templates', 'bookTemplates');
  const popupTemplatesDir = path.join(storageRoot, 'templates', 'popupTemplates');

  if ((!only || only === 'book') && (!hasSyncedBooks || force) && fs.existsSync(bookTemplatesDir)) {
    const entries = await fs.promises.readdir(bookTemplatesDir, { withFileTypes: true });
    const dirs = entries.filter((e) => e.isDirectory());

    const existingCount = force ? 0 : await Template.countDocuments({ type: 'book', isActive: true });
    if (force || existingCount === 0 || existingCount < dirs.length) {
      for (const dir of dirs) {
        const dirName = dir.name;
        const isObjId = mongoose.Types.ObjectId.isValid(dirName) && String(new mongoose.Types.ObjectId(dirName)) === dirName;

        let existing = null;
        if (isObjId) {
          existing = await Template.findById(dirName);
        }
        if (!existing) {
          existing = await Template.findOne({ type: 'book', $or: [{ folder: dirName }, { slug: dirName.toLowerCase() }] });
        }
        if (existing && !force) continue;

        const folderPath = path.join(bookTemplatesDir, dirName);
        const files = await fs.promises.readdir(folderPath);
        const svgFiles = sortPageFiles(files);
        if (svgFiles.length === 0) continue;

        const docId = existing?._id || (isObjId ? new mongoose.Types.ObjectId(dirName) : new mongoose.Types.ObjectId());
        const targetFolderName = docId.toString();
        const targetFolderPath = path.join(bookTemplatesDir, targetFolderName);

        // Normalize folder name to the template's ObjectId
        if (dirName !== targetFolderName && !fs.existsSync(targetFolderPath)) {
          await fs.promises.rename(folderPath, targetFolderPath);
        }

        const activeFolderPath = fs.existsSync(targetFolderPath) ? targetFolderPath : folderPath;
        const activeFolderName = fs.existsSync(targetFolderPath) ? targetFolderName : dirName;

        let totalSize = 0;
        const pages = [];
        for (let i = 0; i < svgFiles.length; i++) {
          const fileName = svgFiles[i];
          const stat = await fs.promises.stat(path.join(activeFolderPath, fileName)).catch(() => null);
          const size = stat ? stat.size : 0;
          totalSize += size;
          pages.push({
            pageNumber: i + 1,
            fileName,
            size,
            url: `/storage/templates/bookTemplates/${encodeURIComponent(activeFolderName)}/${encodeURIComponent(fileName)}`
          });
        }

        const slug = dirName.toLowerCase();
        const meta = LEGACY_METADATA[slug] || {};

        if (existing) {
          existing.folder = activeFolderName;
          existing.storagePath = `templates/bookTemplates/${activeFolderName}`;
          existing.pagesCount = pages.length;
          existing.pages = pages;
          existing.totalSize = totalSize;
          existing.thumbnail = pages[0]?.url || '';
          existing.isMultiPageBook = pages.length > 1;
          await existing.save();
        } else {
          await Template.create({
            _id: docId,
            name: meta.name || dirName.replace(/_/g, ' '),
            slug,
            type: 'book',
            folder: activeFolderName,
            storagePath: `templates/bookTemplates/${activeFolderName}`,
            category: meta.category || 'Product Catalog',
            badge: meta.badge || meta.category || `${pages.length} Pages Book`,
            formatId: meta.formatId || 'corporate',
            formatLabel: meta.formatLabel || 'A4',
            dim: meta.dim || 'A4 (Portrait)',
            width: meta.width || 210,
            height: meta.height || 297,
            description: meta.description || `Full ${pages.length} page template book.`,
            pagesCount: pages.length,
            pages,
            totalSize,
            thumbnail: pages[0]?.url || '',
            popular: meta.popular ?? true,
            popularity: meta.popularity ?? 50,
            isMultiPageBook: pages.length > 1,
            isActive: true
          });
        }
      }
    }
    hasSyncedBooks = true;
  }

  if ((!only || only === 'popup') && (!hasSyncedPopups || force) && fs.existsSync(popupTemplatesDir)) {
    const files = await fs.promises.readdir(popupTemplatesDir);
    const svgFiles = files.filter((f) => f.toLowerCase().endsWith('.svg')).sort();
    const existingPopups = force ? 0 : await Template.countDocuments({ type: 'popup', isActive: true });
    if (force || existingPopups === 0 || existingPopups < svgFiles.length) {
      for (let i = 0; i < svgFiles.length; i++) {
        const fileName = svgFiles[i];
        const slug = path.basename(fileName, '.svg').toLowerCase();
        const existing = await Template.findOne({ type: 'popup', slug });
        if (existing && !force) continue;

        const stat = await fs.promises.stat(path.join(popupTemplatesDir, fileName)).catch(() => null);
        const size = stat ? stat.size : 0;
        const url = `/storage/templates/popupTemplates/${encodeURIComponent(fileName)}`;

        if (existing) {
          existing.totalSize = size;
          existing.thumbnail = url;
          existing.pages = [{ pageNumber: 1, fileName, size, url }];
          await existing.save();
        } else {
          await Template.create({
            name: path.basename(fileName, '.svg').replace(/([a-z])([A-Z0-9])/g, '$1 $2'),
            slug,
            type: 'popup',
            folder: 'popupTemplates',
            storagePath: `templates/popupTemplates/${fileName}`,
            category: 'Popup',
            badge: 'Popup',
            pagesCount: 1,
            pages: [{ pageNumber: 1, fileName, size, url }],
            totalSize: size,
            thumbnail: url,
            popular: true,
            popularity: 100 - i,
            isMultiPageBook: false,
            isActive: true
          });
        }
      }
    }
    hasSyncedPopups = true;
  }
}

const formatBookResponse = (t) => {
  const id = t._id.toString();
  return {
    id,
    _id: id,
    objectId: id,
    slug: t.slug || id,
    folder: t.folder,
    name: t.name,
    title: t.name,
    category: t.category || 'Product Catalog',
    badge: t.badge || t.category || `${t.pagesCount || 1} Pages Book`,
    formatId: t.formatId || 'corporate',
    formatLabel: t.formatLabel || 'A4',
    dim: t.dim || 'A4 (Portrait)',
    width: t.width || 210,
    height: t.height || 297,
    desc: t.description || '',
    description: t.description || '',
    pagesCount: t.pagesCount || (t.pages ? t.pages.length : 0),
    totalSize: t.totalSize || 0,
    thumbnail: t.thumbnail || (t.pages?.[0]?.url || ''),
    pages: (t.pages || []).map((p) => p.url),
    pageDetails: t.pages || [],
    popular: t.popular ?? true,
    popularity: t.popularity ?? 0,
    isMultiPageBook: t.isMultiPageBook ?? ((t.pages?.length || 0) > 1),
    createdAt: t.createdAt
  };
};

exports.getBookTemplates = async (req, res) => {
  try {
    const force = req.query.sync === '1' || req.query.sync === 'true';
    await syncTemplatesFromStorage({ force, only: 'book' });

    const templates = await Template.find({ type: 'book', isActive: true })
      .sort({ popularity: -1, createdAt: -1 })
      .lean();

    const books = templates.map(formatBookResponse);
    return res.status(200).json({ success: true, books });
  } catch (error) {
    console.error('[Template Controller] Error fetching book templates:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch book templates',
      error: error.message
    });
  }
};

exports.getPopupTemplates = async (req, res) => {
  try {
    const force = req.query.sync === '1' || req.query.sync === 'true';
    await syncTemplatesFromStorage({ force, only: 'popup' });

    const templates = await Template.find({ type: 'popup', isActive: true })
      .sort({ popularity: -1, name: 1 })
      .lean();

    const popups = templates.map((t) => ({
      id: t._id.toString(),
      _id: t._id.toString(),
      objectId: t._id.toString(),
      slug: t.slug,
      name: t.name,
      fileName: t.pages?.[0]?.fileName || path.basename(t.storagePath || ''),
      totalSize: t.totalSize || 0,
      url: t.thumbnail || t.pages?.[0]?.url || '',
      thumbnail: t.thumbnail || t.pages?.[0]?.url || ''
    }));

    return res.status(200).json({ success: true, popups });
  } catch (error) {
    console.error('[Template Controller] Error fetching popup templates:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch popup templates',
      error: error.message
    });
  }
};

exports.getTemplateById = async (req, res) => {
  try {
    const { id } = req.params;
    const query = mongoose.Types.ObjectId.isValid(id)
      ? { _id: id, isActive: true }
      : { $or: [{ folder: id }, { slug: String(id).toLowerCase() }], isActive: true };

    const template = await Template.findOne(query).lean();
    if (!template) {
      return res.status(404).json({ success: false, message: 'Template not found' });
    }

    return res.status(200).json({
      success: true,
      template: template.type === 'book' ? formatBookResponse(template) : template
    });
  } catch (error) {
    console.error('[Template Controller] Error fetching template by id:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch template',
      error: error.message
    });
  }
};

exports.syncTemplatesFromStorage = syncTemplatesFromStorage;
