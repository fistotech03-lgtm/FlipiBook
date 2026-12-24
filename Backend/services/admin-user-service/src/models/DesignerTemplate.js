const mongoose = require('mongoose');
const crypto = require('crypto');

const pageSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    v_id: { type: String, default: '' },
    name: { type: String, default: 'Page' },
    html: { type: String, default: '' },
    layers: { type: [mongoose.Schema.Types.Mixed], default: [] }
  },
  { _id: false }
);

const actorSchema = new mongoose.Schema(
  {
    adminId: { type: String, default: '' },
    userId: { type: String, default: '' },
    name: { type: String, default: '' },
    email: { type: String, default: '' }
  },
  { _id: false }
);

const correctionReferenceSchema = new mongoose.Schema(
  {
    name: { type: String, default: '' },
    url: { type: String, default: '' },
    type: { type: String, default: '' }
  },
  { _id: false }
);

const correctionItemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    label: { type: String, default: 'A' },
    text: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: ['Pending', 'Completed', 'Resolved'],
      default: 'Pending'
    },
    pageIndex: { type: Number, default: 0 },
    pageLabel: { type: String, default: '' },
    references: { type: [correctionReferenceSchema], default: [] },
    annotation: { type: mongoose.Schema.Types.Mixed, default: null },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const designerTemplateSchema = new mongoose.Schema(
  {
    bookVId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
      default: () => crypto.randomBytes(8).toString('hex')
    },
    templateCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      index: true
    },
    title: {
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
    category: {
      type: String,
      trim: true,
      default: 'Product Based'
    },
    description: {
      type: String,
      trim: true,
      default: ''
    },
    pages: {
      type: Number,
      default: 20,
      min: 1
    },
    pageSize: {
      type: String,
      trim: true,
      default: 'A4 (210 × 297 mm)'
    },
    orientation: {
      type: String,
      enum: ['Portrait', 'Landscape'],
      default: 'Portrait'
    },
    accentColor: {
      type: String,
      trim: true,
      default: '#EC5137'
    },
    thumbnailUrl: {
      type: String,
      trim: true,
      default: ''
    },
    storagePath: {
      type: String,
      trim: true,
      default: ''
    },
    pagesData: {
      type: [pageSchema],
      default: []
    },
    activePageIndex: {
      type: Number,
      default: 0,
      min: 0
    },
    editorWidth: {
      type: Number,
      default: 210
    },
    editorHeight: {
      type: Number,
      default: 297
    },
    status: {
      type: String,
      enum: ['Draft', 'Under Review', 'Admin Approved', 'Approved', 'Rejected'],
      default: 'Draft',
      index: true
    },
    // Goes up by one on every workflow or correction change
    version: {
      type: Number,
      default: 0
    },
    adminApprovedBy: {
      adminId: { type: String, default: '' },
      userId: { type: String, default: '' },
      name: { type: String, default: '' },
      email: { type: String, default: '' }
    },
    adminApprovedAt: {
      type: Date,
      default: null
    },
    superAdminApprovedBy: {
      adminId: { type: String, default: '' },
      userId: { type: String, default: '' },
      name: { type: String, default: '' },
      email: { type: String, default: '' }
    },
    superAdminApprovedAt: {
      type: Date,
      default: null
    },
    rejectionNote: {
      type: String,
      trim: true,
      default: ''
    },
    hasCorrections: {
      type: Boolean,
      default: false,
      index: true
    },
    correctionResubmitted: {
      type: Boolean,
      default: false
    },
    editedAfterApproval: {
      type: Boolean,
      default: false
    },
    correctionNote: {
      type: String,
      trim: true,
      default: ''
    },
    corrections: {
      type: [correctionItemSchema],
      default: []
    },
    downloads: {
      type: Number,
      default: 0,
      min: 0
    },
    createdBy: {
      type: actorSchema,
      default: () => ({})
    },
    submittedAt: {
      type: Date,
      default: null
    },
    reviewedBy: {
      type: actorSchema,
      default: null
    },
    reviewedAt: {
      type: Date,
      default: null
    },
    approvedAt: {
      type: Date,
      default: null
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
    folderId: {
      type: String,
      trim: true,
      default: null,
      index: true
    },
    folder_v_id: {
      type: String,
      trim: true,
      default: null,
      index: true
    },
    folderName: {
      type: String,
      trim: true,
      default: ''
    }
  },
  {
    collection: 'designertemplates',
    timestamps: true,
    versionKey: false
  }
);

module.exports =
  mongoose.models.DesignerTemplate ||
  mongoose.model('DesignerTemplate', designerTemplateSchema);
