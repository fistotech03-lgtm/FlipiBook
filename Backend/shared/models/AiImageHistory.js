const mongoose = require('mongoose');

const aiImageHistorySchema = new mongoose.Schema(
  {
    userObjectID: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
      default: null,
    },
    userID: {
      type: String,
      trim: true,
      index: true,
      default: null,
    },
    userEmail: {
      type: String,
      trim: true,
      lowercase: true,
      index: true,
      default: null,
    },
    prompt: {
      type: String,
      required: true,
      trim: true,
    },
    isEdited: {
      type: Boolean,
      default: false,
      index: true,
    },
    mode: {
      type: String,
      enum: ['generate', 'edit'],
      default: 'generate',
    },
    imageUrl: {
      type: String,
      required: true,
      trim: true,
    },
    fileName: {
      type: String,
      trim: true,
      default: null,
    },
    mimeType: {
      type: String,
      default: 'image/png',
    },
    width: {
      type: Number,
      default: null,
    },
    height: {
      type: Number,
      default: null,
    },
    aspectLabel: {
      type: String,
      trim: true,
      default: null,
    },
    resolutionPreset: {
      type: String,
      trim: true,
      default: null,
    },
    seed: {
      type: Number,
      default: null,
    },
    timeTakenMs: {
      type: Number,
      default: null,
    },
    parentHistoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AiImageHistory',
      default: null,
    },
    sourceImageUrl: {
      type: String,
      trim: true,
      default: null,
    },
    sourceTag: {
      type: String,
      trim: true,
      default: null,
    },
    bookId: {
      type: String,
      trim: true,
      index: true,
      default: null,
    },
    pageIndex: {
      type: Number,
      default: null,
    },
    dateKey: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
  },
  {
    timestamps: true,
    collection: 'aiimagehistories',
  }
);

aiImageHistorySchema.index({ userID: 1, dateKey: -1, createdAt: -1 });
aiImageHistorySchema.index({ userObjectID: 1, dateKey: -1, createdAt: -1 });
aiImageHistorySchema.index({ userEmail: 1, dateKey: -1, createdAt: -1 });

module.exports = mongoose.model('AiImageHistory', aiImageHistorySchema);
