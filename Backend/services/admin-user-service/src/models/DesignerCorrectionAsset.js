const mongoose = require('mongoose');

const correctionRefItemSchema = new mongoose.Schema(
  {
    file_v_id: { type: String, default: '' },
    correctionId: { type: String, default: '' },
    originalName: { type: String, default: '' },
    filename: { type: String, required: true },
    url: { type: String, required: true },
    mimetype: { type: String, default: '' },
    size: { type: Number, default: 0 },
    uploadedBy: {
      userId: { type: String, default: '' },
      email: { type: String, default: '' },
      name: { type: String, default: '' }
    },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const designerCorrectionAssetSchema = new mongoose.Schema(
  {
    bookVId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true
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
      default: ''
    },
    ownerUserId: {
      type: String,
      default: '',
      index: true
    },
    ownerEmail: {
      type: String,
      default: '',
      index: true
    },
    references: {
      type: [correctionRefItemSchema],
      default: []
    }
  },
  {
    timestamps: true,
    collection: 'designercorrectionassets'
  }
);

module.exports =
  mongoose.models.DesignerCorrectionAsset ||
  mongoose.model('DesignerCorrectionAsset', designerCorrectionAssetSchema);
