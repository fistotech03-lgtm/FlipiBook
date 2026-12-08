/**
 * Shared avatar lookup for content authors (forum posts/replies, support tickets).
 *
 * Avatars are cropped NON-DESTRUCTIVELY: the original image lives in `picture` and the
 * framing in `pictureCrop` ({ zoom, rotation, x, y }). The Profile is the source of truth;
 * the User record is a fallback (picture only). Picture and crop always come from the
 * same source so a framing is never applied to a different image.
 */
const Profile = require('../models/Profile');
const User = require('../models/User');

const norm = (e) => (e ? String(e).trim().toLowerCase() : '');
const isImage = (p) => typeof p === 'string' && p !== '' && p !== 'color_only' && p !== 'null';
const NEUTRAL_COLORS = new Set(['#e8d4c8', '#ffffff', '#fff', 'transparent', '']);
const realColor = (c) => {
  const v = String(c || '').trim();
  return NEUTRAL_COLORS.has(v.toLowerCase()) ? '' : v;
};

/**
 * Build a resolver for a set of emails (2 batched queries).
 * @returns {Promise<(email: string, storedPicture?: string|null) => { picture, pictureCrop, avatarBgColor }>}
 * avatarBgColor is the user's saved Profile colour ('' when none chosen; clients derive one from the name).
 */
const buildAvatarResolver = async (emailList = []) => {
  const emails = Array.from(new Set(emailList.map(norm).filter(Boolean)));
  const liveMap = new Map();
  const userPicMap = new Map();
  const colorMap = new Map();

  if (emails.length > 0) {
    try {
      const profiles = await Profile.find({ emailId: { $in: emails } }).select('emailId picture pictureCrop avatarBgColor').lean();
      profiles.forEach((pr) => {
        if (pr?.emailId) colorMap.set(norm(pr.emailId), realColor(pr.avatarBgColor));
        if (pr?.emailId && isImage(pr.picture)) {
          liveMap.set(norm(pr.emailId), { picture: pr.picture, pictureCrop: pr.pictureCrop || null });
        }
      });
    } catch (e) {
      console.warn('[profileAvatar] Profile lookup failed:', e.message);
    }
    try {
      const users = await User.find({ $or: [{ emailId: { $in: emails } }, { email: { $in: emails } }] })
        .select('email emailId picture').lean();
      users.forEach((u) => {
        if (!isImage(u?.picture)) return;
        if (u.emailId) userPicMap.set(norm(u.emailId), u.picture);
        if (u.email) userPicMap.set(norm(u.email), u.picture);
      });
    } catch (e) {
      console.warn('[profileAvatar] User lookup failed:', e.message);
    }
  }

  return (email, storedPicture = null) => {
    const key = norm(email);
    const avatarBgColor = (key && colorMap.get(key)) || '';
    const live = key ? liveMap.get(key) : null;
    if (live) return { ...live, avatarBgColor };
    return { picture: storedPicture || (key ? userPicMap.get(key) : null) || null, pictureCrop: null, avatarBgColor };
  };
};

module.exports = { buildAvatarResolver };
