const mongoose = global.mongoose || require('mongoose');
const { getDefaultAccessList } = require('../utils/adminmodules');
const { nextStaffId } = require('../utils/staffIds');
const { hashPassword, matchesStoredPassword } = require('../utils/adminPassword');

const adminUserSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      trim: true,
      uppercase: true,
      unique: true,
      sparse: true,
      index: true
      // e.g. 'FLIP_AD0001'
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    // Name of the role, kept in step with roleId
    designation: {
      type: String,
      trim: true,
      default: ''
    },
    // Database ID of the AdminRole
    roleId: {
      type: String,
      default: ''
    },
    // The only Super Admin rule. No default: a missing value means the record is not migrated yet
    isSuperAdmin: {
      type: Boolean
    },
    // Access was set for this person and differs from their role
    customAccess: {
      type: Boolean,
      default: false
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
      index: true
    },
    // bcrypt hash. Left out of queries unless asked for with .select('+password')
    password: {
      type: String,
      required: true,
      select: false
    },
    // Set when someone else chose the password or it was stored as readable text. Settings
    // then recommends a new one; nothing is blocked
    mustChangePassword: {
      type: Boolean,
      default: false
    },
    createddate: {
      type: Date,
      default: Date.now
    },
    status: {
      type: String,
      enum: ['Active', 'De-Active'],
      default: 'Active'
    },
    // Access: Array [{"Access module name": 0 or 1}]
    Access: {
      type: Array,
      default: () => getDefaultAccessList(false)
    }
  },
  {
    versionKey: false,
    toJSON: {
      transform: (_doc, json) => {
        delete json.password;
        return json;
      }
    }
  }
);

adminUserSchema.pre('save', async function () {
  if (!this.userId) {
    const staff = await this.constructor.find({}).select('userId').lean();
    this.userId = nextStaffId(this.designation, staff.map((person) => person.userId));
  }

  if (this.isModified('password')) {
    this.password = await hashPassword(this.password);
  }
});

// Requires a document loaded with .select('+password')
adminUserSchema.methods.comparePassword = function (candidatePassword) {
  return matchesStoredPassword(candidatePassword, this.password);
};

module.exports = mongoose.models.AdminUser || mongoose.model('AdminUser', adminUserSchema);
