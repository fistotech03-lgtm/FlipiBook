const mongoose = require('mongoose');

const designerFolderSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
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

designerFolderSchema.index({ ownerUserId: 1, name: 1 });

module.exports =
  mongoose.models.DesignerFolder ||
  mongoose.model('DesignerFolder', designerFolderSchema);
