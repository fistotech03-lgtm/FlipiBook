const mongoose = global.mongoose || require('mongoose');

const adminRoleSchema = new mongoose.Schema(
  {
    roleId: {
      type: String,
      trim: true,
      default: ''
    },
    Role: {
      type: String,
      required: true,
      trim: true,
      unique: true
    },
    Access: {
      type: Array,
      default: []
    },
    createdDate: {
      type: Date,
      default: Date.now
    }
  },
  {
    versionKey: false
  }
);

module.exports = mongoose.models.AdminRole || mongoose.model('AdminRole', adminRoleSchema);
