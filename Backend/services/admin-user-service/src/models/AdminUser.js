const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { getDefaultAccessList } = require('../config/adminmodules');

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
    designation: {
      type: String,
      trim: true,
      default: ''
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
    password: {
      type: String,
      required: true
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
    versionKey: false
  }
);

const isDesignerDesignation = (val) => {
  const clean = String(val || '').trim().toLowerCase();
  return clean === 'design' || clean.includes('designer');
};

// Pre-save hook: auto-generate userId (DESIGN001 for Designer, FLIP_AD0001 for other staff)
adminUserSchema.pre('save', async function () {
  // Auto-generate userId if not present
  if (!this.userId) {
    const isDesigner = isDesignerDesignation(this.designation);
    const prefix = isDesigner ? 'DESIGN' : 'FLIP_AD';
    const padLen = isDesigner ? 3 : 4;
    const regex = isDesigner ? /^DESIGN(\d+)$/i : /^FLIP_AD(\d+)$/i;

    try {
      const allStaff = await this.constructor.find({
        $or: [{ userId: regex }, { userid: regex }]
      }).select('userId userid').lean();

      let maxNum = 0;
      allStaff.forEach((doc) => {
        const idVal = String(doc.userId || doc.userid || '').trim();
        const match = idVal.match(regex);
        if (match) {
          const n = parseInt(match[1], 10);
          if (n > maxNum) maxNum = n;
        }
      });

      this.userId = `${prefix}${String(maxNum + 1).padStart(padLen, '0')}`;
    } catch (err) {
      this.userId = `${prefix}${Date.now().toString().slice(-padLen)}`;
    }
  }

  // Ensure default password is set if empty
  if (!this.password) {
    this.password = 'Admin@123';
  }
});

// Helper instance method to compare passwords (supports plain-text and legacy bcrypt hashes)
adminUserSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password || !candidatePassword) return false;
  if (this.password === candidatePassword) return true;
  if (typeof this.password === 'string' && this.password.startsWith('$2b$')) {
    return bcrypt.compare(candidatePassword, this.password);
  }
  return false;
};

module.exports = mongoose.models.AdminUser || mongoose.model('AdminUser', adminUserSchema);
