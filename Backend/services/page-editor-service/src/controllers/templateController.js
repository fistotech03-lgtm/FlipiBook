const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { Template } = require("../../../../shared/models");
const { getStorageRoot } = require("../utils/storageHelper");

const sortPageFiles = (files) =>
  files
    .filter((f) => f.toLowerCase().endsWith(".svg"))
    .sort(
      (a, b) =>
        (parseInt(a.replace(/\D/g, ""), 10) || 0) -
        (parseInt(b.replace(/\D/g, ""), 10) || 0),
    );

let hasSyncedBooks = false;
let hasSyncedPopups = false;

/**
 * Sync template folders from <storageRoot>/templates/{bookTemplates,popupTemplates}
 * into the MongoDB `templates` collection if not yet registered.
 */
async function syncTemplatesFromStorage({ force = false, only = null } = {}) {
  const storageRoot = getStorageRoot();
  const bookTemplatesDir = path.join(storageRoot, "templates", "bookTemplates");
  const popupTemplatesDir = path.join(
    storageRoot,
    "templates",
    "popupTemplates",
  );

  if (
    (!only || only === "book") &&
    (!hasSyncedBooks || force) &&
    fs.existsSync(bookTemplatesDir)
  ) {
    const entries = await fs.promises.readdir(bookTemplatesDir, {
      withFileTypes: true,
    });
    const dirs = entries.filter((e) => e.isDirectory());

    const existingCount = force
      ? 0
      : await Template.countDocuments({ type: "book", isActive: true });
    if (force || existingCount === 0 || existingCount < dirs.length) {
      for (const dir of dirs) {
        const dirName = dir.name;
        const isObjId =
          mongoose.Types.ObjectId.isValid(dirName) &&
          String(new mongoose.Types.ObjectId(dirName)) === dirName;

        let existing = null;
        if (isObjId) {
          existing = await Template.findById(dirName);
        }
        if (!existing) {
          existing = await Template.findOne({
            type: "book",
            $or: [{ folder: dirName }, { slug: dirName.toLowerCase() }],
          });
        }
        if (existing && !force) continue;

        const folderPath = path.join(bookTemplatesDir, dirName);
        const files = await fs.promises.readdir(folderPath);
        const svgFiles = sortPageFiles(files);
        if (svgFiles.length === 0) continue;

        const docId =
          existing?._id ||
          (isObjId
            ? new mongoose.Types.ObjectId(dirName)
            : new mongoose.Types.ObjectId());
        const targetFolderName = docId.toString();
        const targetFolderPath = path.join(bookTemplatesDir, targetFolderName);

        // Normalize folder name to the template's ObjectId
        if (dirName !== targetFolderName && !fs.existsSync(targetFolderPath)) {
          await fs.promises.rename(folderPath, targetFolderPath);
        }

        const activeFolderPath = fs.existsSync(targetFolderPath)
          ? targetFolderPath
          : folderPath;
        const activeFolderName = fs.existsSync(targetFolderPath)
          ? targetFolderName
          : dirName;

        let totalSize = 0;
        const pages = [];
        for (let i = 0; i < svgFiles.length; i++) {
          const fileName = svgFiles[i];
          const stat = await fs.promises
            .stat(path.join(activeFolderPath, fileName))
            .catch(() => null);
          const size = stat ? stat.size : 0;
          totalSize += size;
          pages.push({
            pageNumber: i + 1,
            fileName,
            size,
            url: `/storage/templates/bookTemplates/${encodeURIComponent(activeFolderName)}/${encodeURIComponent(fileName)}`,
          });
        }

        const slug = dirName.toLowerCase();

        if (existing) {
          existing.folder = activeFolderName;
          existing.storagePath = `templates/bookTemplates/${activeFolderName}`;
          existing.pagesCount = pages.length;
          existing.pages = pages;
          existing.totalSize = totalSize;
          existing.thumbnail = pages[0]?.url || "";
          existing.isMultiPageBook = pages.length > 1;
          await existing.save();
        } else {
          await Template.create({
            _id: docId,
            name: dirName.replace(/_/g, " "),
            slug,
            type: "book",
            folder: activeFolderName,
            storagePath: `templates/bookTemplates/${activeFolderName}`,
            category: "Product Catalog",
            badge: `${pages.length} Pages Book`,
            formatId: "corporate",
            formatLabel: "A4",
            dim: "A4 (Portrait)",
            width: 210,
            height: 297,
            description: `Full ${pages.length} page template book.`,
            pagesCount: pages.length,
            pages,
            totalSize,
            thumbnail: pages[0]?.url || "",
            popular: true,
            popularity: 50,
            isMultiPageBook: pages.length > 1,
            isActive: true,
          });
        }
      }
    }
    hasSyncedBooks = true;
  }

  if (
    (!only || only === "popup") &&
    (!hasSyncedPopups || force) &&
    fs.existsSync(popupTemplatesDir)
  ) {
    const files = await fs.promises.readdir(popupTemplatesDir);
    const svgFiles = files
      .filter((f) => f.toLowerCase().endsWith(".svg"))
      .sort();
    const existingPopups = force
      ? 0
      : await Template.countDocuments({ type: "popup", isActive: true });
    if (force || existingPopups === 0 || existingPopups < svgFiles.length) {
      for (let i = 0; i < svgFiles.length; i++) {
        const fileName = svgFiles[i];
        const slug = path.basename(fileName, ".svg").toLowerCase();
        const existing = await Template.findOne({ type: "popup", slug });
        if (existing && !force) continue;

        const stat = await fs.promises
          .stat(path.join(popupTemplatesDir, fileName))
          .catch(() => null);
        const size = stat ? stat.size : 0;
        const url = `/storage/templates/popupTemplates/${encodeURIComponent(fileName)}`;

        if (existing) {
          existing.totalSize = size;
          existing.thumbnail = url;
          existing.pages = [{ pageNumber: 1, fileName, size, url }];
          await existing.save();
        } else {
          await Template.create({
            name: path
              .basename(fileName, ".svg")
              .replace(/([a-z])([A-Z0-9])/g, "$1 $2"),
            slug,
            type: "popup",
            folder: "popupTemplates",
            storagePath: `templates/popupTemplates/${fileName}`,
            category: "Popup",
            badge: "Popup",
            pagesCount: 1,
            pages: [{ pageNumber: 1, fileName, size, url }],
            totalSize: size,
            thumbnail: url,
            popular: true,
            popularity: 100 - i,
            isMultiPageBook: false,
            isActive: true,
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
    category: t.category || "Product Catalog",
    badge: t.badge || t.category || `${t.pagesCount || 1} Pages Book`,
    formatId: t.formatId || "corporate",
    formatLabel: t.formatLabel || "A4",
    dim: t.dim || "A4 (Portrait)",
    width: t.width || 210,
    height: t.height || 297,
    desc: t.description || "",
    description: t.description || "",
    pagesCount: t.pagesCount || (t.pages ? t.pages.length : 0),
    totalSize: t.totalSize || 0,
    planTier: t.planTier || "Free",
    thumbnail: t.thumbnail || t.pages?.[0]?.url || "",
    pages: (t.pages || []).map((p) => p.url),
    pageDetails: t.pages || [],
    popular: t.popular ?? true,
    popularity: t.popularity ?? 0,
    isMultiPageBook: t.isMultiPageBook ?? (t.pages?.length || 0) > 1,
    isPublished: Boolean(t.isPublished),
    type: t.type || "book",
    createdAt: t.createdAt,
  };
};

exports.getBookTemplates = async (req, res) => {
  try {
    const force = req.query.sync === "1" || req.query.sync === "true";
    await syncTemplatesFromStorage({ force, only: "book" });

    const templates = await Template.find({
      type: "book",
      isActive: true,
      isPublished: true,
    })
      .sort({ popularity: -1, createdAt: -1 })
      .lean();

    const books = templates.map(formatBookResponse);
    return res.status(200).json({ success: true, books });
  } catch (error) {
    console.error(
      "[Template Controller] Error fetching book templates:",
      error,
    );
    return res.status(500).json({
      success: false,
      message: "Failed to fetch book templates",
      error: error.message,
    });
  }
};

exports.getPopupTemplates = async (req, res) => {
  try {
    const force = req.query.sync === "1" || req.query.sync === "true";
    await syncTemplatesFromStorage({ force, only: "popup" });

    const templates = await Template.find({
      type: "popup",
      isActive: true,
      isPublished: true,
    })
      .sort({ popularity: -1, name: 1 })
      .lean();

    const popups = templates.map((t) => ({
      id: t._id.toString(),
      _id: t._id.toString(),
      objectId: t._id.toString(),
      slug: t.slug,
      name: t.name,
      fileName: t.pages?.[0]?.fileName || path.basename(t.storagePath || ""),
      totalSize: t.totalSize || 0,
      url: t.thumbnail || t.pages?.[0]?.url || "",
      thumbnail: t.thumbnail || t.pages?.[0]?.url || "",
    }));

    return res.status(200).json({ success: true, popups });
  } catch (error) {
    console.error(
      "[Template Controller] Error fetching popup templates:",
      error,
    );
    return res.status(500).json({
      success: false,
      message: "Failed to fetch popup templates",
      error: error.message,
    });
  }
};

exports.getTemplateById = async (req, res) => {
  try {
    const { id } = req.params;
    const query = mongoose.Types.ObjectId.isValid(id)
      ? { _id: id, isActive: true }
      : {
          $or: [{ folder: id }, { slug: String(id).toLowerCase() }],
          isActive: true,
        };

    const template = await Template.findOne(query).lean();
    if (!template) {
      return res
        .status(404)
        .json({ success: false, message: "Template not found" });
    }

    return res.status(200).json({
      success: true,
      template:
        template.type === "book" ? formatBookResponse(template) : template,
    });
  } catch (error) {
    console.error(
      "[Template Controller] Error fetching template by id:",
      error,
    );
    return res.status(500).json({
      success: false,
      message: "Failed to fetch template",
      error: error.message,
    });
  }
};

exports.getAllAdminTemplates = async (req, res) => {
  try {
    const force = req.query.sync === "1" || req.query.sync === "true";
    await syncTemplatesFromStorage({ force });

    const templates = await Template.find({ isActive: true })
      .sort({ createdAt: -1 })
      .lean();

    const formatted = templates.map((t) => ({
      ...formatBookResponse(t),
      type: t.type || "book",
      isPublished: Boolean(t.isPublished),
    }));

    return res.status(200).json({ success: true, templates: formatted });
  } catch (error) {
    console.error(
      "[Template Controller] Error fetching admin templates:",
      error,
    );
    return res.status(500).json({
      success: false,
      message: "Failed to fetch admin templates",
      error: error.message,
    });
  }
};

exports.uploadTemplate = async (req, res) => {
  const uploadedFiles = Array.isArray(req.files) ? req.files : [];
  try {
    const svgFiles = uploadedFiles.filter(
      (f) => /\.svg$/i.test(f.originalname) || f.mimetype === "image/svg+xml",
    );

    if (svgFiles.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one valid SVG (.svg) file is required",
      });
    }

    const {
      name,
      type = "book",
      category = "Business",
      badge = "",
      formatId = "corporate",
      formatLabel = "A4",
      dim = "A4 (Portrait)",
      width = 210,
      height = 297,
      description = "",
      popular = "true",
      isPublished = "false",
    } = req.body || {};

    const cleanName = String(name || "").trim();
    if (!cleanName) {
      return res
        .status(400)
        .json({ success: false, message: "Template name is required" });
    }

    const cleanType = type === "popup" ? "popup" : "book";
    const docId = new mongoose.Types.ObjectId();
    const folderName = docId.toString();
    const storageRoot = getStorageRoot();
    const slug =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") || folderName;

    // Sort SVG files naturally by numeric suffix if present
    svgFiles.sort(
      (a, b) =>
        (parseInt(a.originalname.replace(/\D/g, ""), 10) || 0) -
        (parseInt(b.originalname.replace(/\D/g, ""), 10) || 0),
    );

    let storagePath = "";
    const pages = [];
    let totalSize = 0;

    if (cleanType === "popup") {
      const popupDir = path.join(storageRoot, "templates", "popupTemplates");
      await fs.promises.mkdir(popupDir, { recursive: true });

      const firstFile = svgFiles[0];
      const safeName = `${folderName}_${path.basename(firstFile.originalname).replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const destPath = path.join(popupDir, safeName);
      await fs.promises.rename(firstFile.path, destPath);

      const stat = await fs.promises.stat(destPath).catch(() => null);
      const size = stat ? stat.size : firstFile.size || 0;
      totalSize = size;
      storagePath = `templates/popupTemplates/${safeName}`;
      pages.push({
        pageNumber: 1,
        fileName: safeName,
        size,
        url: `/storage/templates/popupTemplates/${encodeURIComponent(safeName)}`,
      });
    } else {
      const bookDir = path.join(
        storageRoot,
        "templates",
        "bookTemplates",
        folderName,
      );
      await fs.promises.mkdir(bookDir, { recursive: true });
      storagePath = `templates/bookTemplates/${folderName}`;

      for (let i = 0; i < svgFiles.length; i++) {
        const file = svgFiles[i];
        const baseName = path
          .basename(file.originalname)
          .replace(/[^a-zA-Z0-9._-]/g, "_");
        const destPath = path.join(bookDir, baseName);
        await fs.promises.rename(file.path, destPath);

        const stat = await fs.promises.stat(destPath).catch(() => null);
        const size = stat ? stat.size : file.size || 0;
        totalSize += size;
        pages.push({
          pageNumber: i + 1,
          fileName: baseName,
          size,
          url: `/storage/templates/bookTemplates/${encodeURIComponent(folderName)}/${encodeURIComponent(baseName)}`,
        });
      }
    }

    // Clean up any non-SVG temp files
    for (const f of uploadedFiles) {
      if (f.path && fs.existsSync(f.path)) {
        await fs.promises.unlink(f.path).catch(() => {});
      }
    }

    const created = await Template.create({
      _id: docId,
      name: cleanName,
      slug,
      type: cleanType,
      folder: folderName,
      storagePath,
      category: String(category || "Business").trim(),
      badge: String(badge || "").trim(),
      formatId: String(formatId || "corporate").trim(),
      formatLabel: String(formatLabel || "A4").trim(),
      dim: String(dim || "A4 (Portrait)").trim(),
      width: Number(width) || 210,
      height: Number(height) || 297,
      description: String(description || "").trim(),
      pagesCount: pages.length,
      pages,
      totalSize,
      thumbnail: pages[0]?.url || "",
      popular: popular === true || popular === "true",
      popularity: 50,
      isMultiPageBook: pages.length > 1,
      isActive: true,
      isPublished: isPublished === true || isPublished === "true",
    });

    return res.status(201).json({
      success: true,
      template: formatBookResponse(created),
    });
  } catch (error) {
    for (const f of uploadedFiles) {
      if (f.path && fs.existsSync(f.path)) {
        await fs.promises.unlink(f.path).catch(() => {});
      }
    }
    console.error("[Template Controller] Error uploading template:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to upload template",
      error: error.message,
    });
  }
};

exports.togglePublishTemplate = async (req, res) => {
  try {
    const { id } = req.params;
    const { isPublished, name, category, description, badge, popular, planTier } =
      req.body || {};

    const query = mongoose.Types.ObjectId.isValid(id)
      ? { _id: id, isActive: true }
      : {
          $or: [{ folder: id }, { slug: String(id).toLowerCase() }],
          isActive: true,
        };

    const update = {};
    if (typeof isPublished === "boolean") update.isPublished = isPublished;
    if (typeof name === "string" && name.trim()) update.name = name.trim();
    if (typeof category === "string" && category.trim())
      update.category = category.trim();
    if (typeof description === "string")
      update.description = description.trim();
    if (typeof badge === "string") update.badge = badge.trim();
    if (typeof popular === "boolean") update.popular = popular;
    if (typeof planTier === "string" && ["Free", "Silver", "Gold", "Diamond"].includes(planTier.trim())) {
      update.planTier = planTier.trim();
    }

    const updated = await Template.findOneAndUpdate(
      query,
      { $set: update },
      { new: true },
    ).lean();
    if (!updated) {
      return res
        .status(404)
        .json({ success: false, message: "Template not found" });
    }

    return res.status(200).json({
      success: true,
      template: formatBookResponse(updated),
    });
  } catch (error) {
    console.error(
      "[Template Controller] Error updating template publish status:",
      error,
    );
    return res.status(500).json({
      success: false,
      message: "Failed to update template",
      error: error.message,
    });
  }
};

exports.deleteTemplate = async (req, res) => {
  try {
    const { id } = req.params;
    const query = mongoose.Types.ObjectId.isValid(id)
      ? { _id: id }
      : { $or: [{ folder: id }, { slug: String(id).toLowerCase() }] };

    const deleted = await Template.findOneAndDelete(query).lean();
    if (!deleted) {
      return res
        .status(404)
        .json({ success: false, message: "Template not found" });
    }

    if (deleted.folder) {
      const storageRoot = getStorageRoot();
      const subDir =
        deleted.type === "popup" ? "popupTemplates" : "bookTemplates";
      const baseDir = path.resolve(storageRoot, "templates", subDir);
      const targetDir = path.resolve(baseDir, path.basename(deleted.folder));
      if (
        targetDir.startsWith(baseDir + path.sep) &&
        fs.existsSync(targetDir)
      ) {
        await fs.promises.rm(targetDir, { recursive: true, force: true });
      }
    }

    return res.status(200).json({
      success: true,
      message: "Template deleted successfully",
    });
  } catch (error) {
    console.error("[Template Controller] Error deleting template:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to delete template",
      error: error.message,
    });
  }
};

exports.syncTemplatesFromStorage = syncTemplatesFromStorage;
