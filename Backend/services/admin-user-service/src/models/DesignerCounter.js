const mongoose = require('mongoose');

const designerCounterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 }
});

module.exports =
  mongoose.models.DesignerCounter ||
  mongoose.model('DesignerCounter', designerCounterSchema, 'designer_counters');
