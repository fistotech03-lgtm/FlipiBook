const mongoose = require('mongoose');

const KEEP_SECONDS = 90 * 24 * 60 * 60;

const personSchema = new mongoose.Schema(
  {
    userId: { type: String, default: '' },
    name: { type: String, default: '' },
    email: { type: String, default: '' }
  },
  { _id: false }
);

/** One record per workflow change of a designer template. */
const templateEventSchema = new mongoose.Schema(
  {
    templateId: { type: mongoose.Schema.Types.ObjectId, required: true },
    bookVId: { type: String, required: true },
    title: { type: String, default: '' },
    templateType: { type: String, default: 'book' },
    action: { type: String, required: true },
    fromState: { type: String, default: '' },
    toState: { type: String, default: '' },
    // Version of the template after this change
    version: { type: Number, required: true },
    actor: { type: personSchema, default: () => ({}) },
    owner: { type: personSchema, default: () => ({}) },
    data: { type: mongoose.Schema.Types.Mixed, default: null },
    createdAt: { type: Date, default: Date.now }
  },
  { collection: 'templateevents', versionKey: false }
);

// A version is reached once, so the same change can't be recorded twice
templateEventSchema.index({ templateId: 1, version: 1 }, { unique: true });
templateEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: KEEP_SECONDS });

module.exports =
  mongoose.models.TemplateEvent || mongoose.model('TemplateEvent', templateEventSchema);
