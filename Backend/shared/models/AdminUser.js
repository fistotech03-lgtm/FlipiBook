const mongoose = global.mongoose || require('mongoose');
const bcrypt = require('bcryptjs');

const adminUserSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      index: true
      // e.g. 'FLIP_AD0001'
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true
    },
    password: {
      type: String,
      required: true
    },
    rawPassword: {
      type: String,
      default: '' // Initial plain password or userId for display in admin dashboard table
    },
    designation: {
      type: String,
      required: true,
      trim: true,
      // e.g. 'Admin', 'SBU', 'Project Head', 'Software Developer', 'UI/UX', etc.
      index: true
    },
    roleId: {
      type: String,
      ref: 'AdminRole',
      default: 'R_ID01'
    },
    teamHead: {
      type: Boolean,
      default: false
    },
    permissions: {
      type: Array,
      default: []
    },
    status: {
      type: String,
      enum: ['Active', 'Inactive', 'Suspended'],
      default: 'Active',
      index: true
    },
    avatar: {
      type: String,
      default: ''
    },
    phone: {
      type: String,
      trim: true,
      default: ''
    },
    lastLoginAt: {
      type: Date,
      default: null
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true
    }
  },
  {
    timestamps: true
  }
);

// Passwords are stored as plain text; comparePassword supports both plain text and legacy bcrypt hashes
adminUserSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password || !candidatePassword) return false;
  if (this.password === candidatePassword) return true;
  if (typeof this.password === 'string' && this.password.startsWith('$2b$')) {
    return bcrypt.compare(candidatePassword, this.password);
  }
  return false;
};

module.exports = mongoose.models.AdminUser || mongoose.model('AdminUser', adminUserSchema);
