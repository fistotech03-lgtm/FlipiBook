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

// Each ID and each name once, whatever its letter case
adminRoleSchema.index(
  { roleId: 1 },
  { unique: true, name: 'roleId_unique', partialFilterExpression: { roleId: { $gt: '' } } }
);
adminRoleSchema.index(
  { Role: 1 },
  { unique: true, name: 'Role_any_case', collation: { locale: 'en', strength: 2 } }
);

module.exports = mongoose.models.AdminRole || mongoose.model('AdminRole', adminRoleSchema);
