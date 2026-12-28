const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const CustomizedSettings = require('../../../../shared/models/CustomizedSettings');
const Flipbook = require('../../../../shared/models/Flipbook');
const VisibilityOtp = require('../models/visibilityOtp');
const { sendEmail } = require('../../../../shared/emailClient');
const { getAuthUser } = require('../utils/userHelper');

async function ownerContext(req) {
  const { objectId, customUserId } = getAuthUser(req);
  const email = (req.user?.emailId || req.user?.email || '').trim().toLowerCase();
  const id = req.body.v_id;
  if (!email || (!objectId && !customUserId) || typeof id !== 'string' || !id.trim()) return null;
  const owner = objectId ? { userObjectID: objectId } : { userID: customUserId };
  // Older clients may supply a share ID or book name in v_id.
  let book = await Flipbook.findOne({ ...owner, v_id: id }).select('_id').lean();
  if (!book) {
    const settings = await CustomizedSettings.findOne({ 'Visibility.shareId': id }).select('v_id').lean();
    const lookup = settings ? { v_id: settings.v_id } : { flipbookName: id };
    book = await Flipbook.findOne({ ...owner, ...lookup }).select('_id').lean();
  }
  if (!book) return null;
  return { email, key: `${objectId || customUserId}:${book._id}` };
}

async function sendVisibilityOtp(req, res) {
  try {
    const owner = await ownerContext(req);
    if (!owner || typeof req.body.emailId !== 'string' || owner.email !== req.body.emailId.trim().toLowerCase()) {
      return res.status(403).json({ success: false, message: 'Flipbook owner verification required' });
    }
    const otp = crypto.randomInt(1000, 10000).toString();
    const hash = await bcrypt.hash(otp, 10);
    const now = Date.now();
    try {
      await VisibilityOtp.updateOne(
        { _id: owner.key, resendAt: { $lte: new Date(now) } },
        { $set: { hash, attempts: 0, resendAt: new Date(now + 23000), expiresAt: new Date(now + 600000) } },
        { upsert: true }
      );
    } catch (error) {
      // An existing challenge inside the cooldown conflicts with the unique _id.
      if (error.code !== 11000) throw error;
      res.setHeader('Retry-After', '23');
      return res.status(429).json({ success: false, code: 'VISIBILITY_OTP_COOLDOWN', message: 'Please wait before requesting another OTP' });
    }
    try {
      await sendEmail('editor', { type: 'visibility', to: owner.email, otp });
    } catch (error) {
      await VisibilityOtp.deleteOne({ _id: owner.key, hash });
      throw error;
    }
    return res.status(200).json({ success: true, message: 'OTP generated and sent to email' });
  } catch {
    console.error('[Customized Editor] Visibility OTP request failed');
    return res.status(500).json({ success: false, message: 'Failed to send OTP' });
  }
}

async function verifyVisibilityOtp(req, res) {
  try {
    const otp = String(req.body.otp || '').trim();
    if (!/^\d{4}$/.test(otp)) {
      return res.status(400).json({ success: false, message: 'Invalid OTP' });
    }
    const owner = await ownerContext(req);
    if (!owner) return res.status(403).json({ success: false, message: 'Flipbook owner verification required' });
    const challenge = await VisibilityOtp.findOneAndUpdate(
      { _id: owner.key, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } },
      { $inc: { attempts: 1 } }
    );
    if (challenge && await bcrypt.compare(otp, challenge.hash)) {
      const result = await VisibilityOtp.deleteOne({
        _id: owner.key, hash: challenge.hash, expiresAt: { $gt: new Date() }
      });
      if (result.deletedCount === 1) {
        return res.status(200).json({ success: true, message: 'OTP verified successfully' });
      }
    }
    return res.status(400).json({ success: false, message: 'Incorrect or expired OTP' });
  } catch {
    console.error('[Customized Editor] Visibility OTP verification failed');
    return res.status(500).json({ success: false, message: 'Server error verifying OTP' });
  }
}

module.exports = { sendVisibilityOtp, verifyVisibilityOtp };
