const mongoose = global.mongoose || require('mongoose');

const templatePageSchema = new mongoose.Schema(
  {
    pageNumber: { type: Number, required: true },
    fileName: { type: String, required: true },
    size: { type: Number, default: 0 },
    url: { type: String, default: '' }
  },
  { _id: false }
);

const templateSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    bookVId: {
      type: String,
      trim: true,
      default: '',
      index: true
    },
    slug: {
      type: String,
      trim: true,
      lowercase: true,
      index: true
    },
    type: {
      type: String,
      enum: ['book', 'popup'],
      default: 'book',
      index: true
    },
    folder: {
      type: String,
      required: true,
      trim: true
    },
    storagePath: {
      type: String,
      required: true,
      trim: true
    },
    category: {
      type: String,
      default: 'Product Catalog',
      trim: true
    },
    badge: {
      type: String,
      default: '',
      trim: true
    },
    formatId: {
      type: String,
      default: 'corporate',
      trim: true
    },
    formatLabel: {
      type: String,
      default: 'A4',
      trim: true
    },
    dim: {
      type: String,
      default: 'A4 (Portrait)',
      trim: true
    },
    width: {
      type: Number,
      default: 210
    },
    height: {
      type: Number,
      default: 297
    },
    description: {
      type: String,
      default: '',
      trim: true
    },
    pagesCount: {
      type: Number,
      default: 1
    },
    pages: {
      type: [templatePageSchema],
      default: []
    },
    totalSize: {
      type: Number,
      default: 0
    },
    thumbnail: {
      type: String,
      default: '',
      trim: true
    },
    popular: {
      type: Boolean,
      default: true
    },
    popularity: {
      type: Number,
      default: 0
    },
    isMultiPageBook: {
      type: Boolean,
      default: false
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true
    },
    isPublished: {
      type: Boolean,
      default: false,
      index: true
    },
    publishedAt: {
      type: Date,
      default: null
    },
    planTier: {
      type: String,
      enum: ['Free', 'Silver', 'Gold', 'Diamond'],
      default: 'Free',
      index: true
    }
  },
  {
    timestamps: true,
    collection: 'templates'
  }
);

module.exports = mongoose.model('Template', templateSchema);
