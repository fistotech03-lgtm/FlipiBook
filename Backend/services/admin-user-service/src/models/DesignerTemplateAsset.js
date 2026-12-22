const mongoose = require('mongoose');
const crypto = require('crypto');

const designerAssetItemSchema = new mongoose.Schema(
  {
    file_v_id: {
      type: String,
      default: () => crypto.randomBytes(6).toString('hex'),
      trim: true
    },
    originalName: {
      type: String,
      required: true,
      trim: true
    },
    filename: {
      type: String,
      required: true,
      trim: true
    },
    subfolder: {
      type: String,
      trim: true,
      default: 'Image'
    },
    page_v_id: {
      type: String,
      trim: true,
      default: 'global'
    },
    url: {
      type: String,
      required: true,
      trim: true
    },
    mimetype: {
      type: String,
      trim: true,
      default: ''
    },
    size: {
      type: Number,
      default: 0
    },
    timestamp: {
      type: Date,
      default: Date.now
    }
  },
  { _id: true }
);

const designerTemplateAssetSchema = new mongoose.Schema(
  {
    bookVId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true
    },
    templateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DesignerTemplate',
      default: null,
      index: true
    },
    templateType: {
      type: String,
      enum: ['book', 'popup'],
      default: 'book',
      index: true
    },
    templateTitle: {
      type: String,
      trim: true,
      default: ''
    },
    folderId: {
      type: String,
      trim: true,
      default: null,
      index: true
    },
    folder_v_id: {
      type: String,
      trim: true,
      default: null
    },
    ownerUserId: {
      type: String,
      trim: true,
      default: '',
      index: true
    },
    ownerEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      index: true
    },
    assets: {
      images: { type: [designerAssetItemSchema], default: [] },
      gif: { type: [designerAssetItemSchema], default: [] },
      video: { type: [designerAssetItemSchema], default: [] },
      audio: { type: [designerAssetItemSchema], default: [] },
      download: { type: [designerAssetItemSchema], default: [] }
    }
  },
  {
    collection: 'designertemplateassets',
    timestamps: true,
    versionKey: false
  }
);

module.exports =
  mongoose.models.DesignerTemplateAsset ||
  mongoose.model('DesignerTemplateAsset', designerTemplateAssetSchema);
