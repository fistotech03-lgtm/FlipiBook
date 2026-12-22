const mongoose = require('mongoose');
const crypto = require('crypto');

const designerFolderSchema = new mongoose.Schema(
  {
    fol_v_id: {
      type: String,
      trim: true,
      default: () => crypto.randomBytes(6).toString('hex'),
      index: true
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    templateType: {
      type: String,
      enum: ['book', 'popup'],
      default: 'book',
      index: true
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
    isDefault: {
      type: Boolean,
      default: false
    }
  },
  {
    collection: 'designerfolders',
    timestamps: true,
    versionKey: false
  }
);

designerFolderSchema.index({ ownerUserId: 1, templateType: 1, name: 1 });

module.exports =
  mongoose.models.DesignerFolder ||
  mongoose.model('DesignerFolder', designerFolderSchema);
