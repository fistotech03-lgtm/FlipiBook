const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../../../.env') });
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });

const dns = require('dns');
const mongoose = require('mongoose');
const AdminUser = require('../models/AdminUser');
const { getPasswordError } = require('../../../../shared/utils/adminPassword');

// Configure reliable public DNS servers for Atlas SRV resolution
try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (_) {}

const SUPER_ADMIN_CONFIG = {
  userId: process.env.SUPER_ADMIN_USER_ID || 'FLIP_ADMIN01',
  name: process.env.SUPER_ADMIN_NAME || 'Super Admin',
  designation: 'Super Admin',
  email: (process.env.SUPER_ADMIN_EMAIL || 'adminflipibook2026@gmail.com').toLowerCase(),
  status: 'Active',
  isSuperAdmin: true,
  Access: [
    { 'Dashboard': 1 },
    { '3D Editor Assets': 1 },
    { 'User Management': 1 },
    { 'User Pricing': 1 },
    { 'Custom Plan Requests': 1 },
    { 'Template Management': 1 },
    { 'Forum & Feedback': 1 },
    { 'Support Tickets': 1 },
    { 'Designer': 1 },
    { 'Management - Role Access': 1 },
    { 'Management - User': 1 }
  ]
};

/**
 * Seeds the default Super Admin user in the `adminusers` collection if not already present.
 */
async function seedSuperAdmin() {
  const existing = await AdminUser.findOne({
    $or: [
      { userId: SUPER_ADMIN_CONFIG.userId.toUpperCase() },
      { email: SUPER_ADMIN_CONFIG.email }
    ]
  });

  if (existing) {
    console.log(`[Seed] Super Admin already exists: ${existing.userId} (${existing.email})`);
    return existing;
  }

  const password = process.env.SUPER_ADMIN_PASSWORD;
  const passwordError = getPasswordError(password);
  if (passwordError) {
    throw new Error(`Set a strong SUPER_ADMIN_PASSWORD before seeding. ${passwordError}`);
  }

  const superAdmin = await AdminUser.create({
    ...SUPER_ADMIN_CONFIG,
    password
  });

  console.log(`[Seed] Super Admin created successfully: ${superAdmin.userId} (${superAdmin.email})`);
  return superAdmin;
}

// Run directly as CLI script: `node src/seed/seedAdminUser.js`
if (require.main === module) {
  (async () => {
    const mongoURI = process.env.MONGO_URI;
    if (!mongoURI) {
      console.error('[Seed] Error: MONGO_URI environment variable is not set.');
      process.exit(1);
    }

    try {
      await mongoose.connect(mongoURI, {
        serverSelectionTimeoutMS: 15000,
        connectTimeoutMS: 15000
      });
      console.log(`[Seed] Connected to MongoDB: ${mongoose.connection.host}`);

      await seedSuperAdmin();
      await mongoose.disconnect();
      console.log('[Seed] Done. Disconnected from MongoDB.');
      process.exit(0);
    } catch (err) {
      console.error('[Seed] Failed to seed Super Admin:', err.message);
      await mongoose.disconnect().catch(() => {});
      process.exit(1);
    }
  })();
}

module.exports = { seedSuperAdmin, SUPER_ADMIN_CONFIG };
