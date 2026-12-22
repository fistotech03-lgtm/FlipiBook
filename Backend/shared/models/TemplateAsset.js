const mongoose = global.mongoose || require('mongoose');
const crypto = require('crypto');

const templateAssetItemSchema = new mongoose.Schema(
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

const templateAssetSchema = new mongoose.Schema(
  {
    templateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Template',
      default: null,
      index: true
    },
    bookVId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true
    },
    slug: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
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
    assets: {
      images: { type: [templateAssetItemSchema], default: [] },
      gif: { type: [templateAssetItemSchema], default: [] },
      video: { type: [templateAssetItemSchema], default: [] },
      audio: { type: [templateAssetItemSchema], default: [] },
      download: { type: [templateAssetItemSchema], default: [] }
    }
  },
  {
    collection: 'templateassets',
    timestamps: true,
    versionKey: false
  }
);

module.exports =
  mongoose.models.TemplateAsset ||
  mongoose.model('TemplateAsset', templateAssetSchema);
