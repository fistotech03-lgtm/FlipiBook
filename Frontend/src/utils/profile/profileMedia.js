import { resolveUploadsPath } from '../assets/assetUtils';

/**
 * Shared profile media helpers (avatar + banner), used by the Profile settings page,
 * ProfileModal (header dropdown) and CreatorProfileModal.
 *
 * Crops are NON-DESTRUCTIVE: the original image is stored and only the framing
 * { zoom, rotation, x, y } is saved (user.pictureCrop / bannerBg.crop).
 */

/** True when the avatar is an actual image (not empty / 'color_only' / 'null'). */
export const hasAvatarImage = (picture) =>
  typeof picture === 'string' && picture !== '' && picture !== 'color_only' && picture !== 'null';

/** Resolve a stored media path to a usable src (blob:/data: are used as-is). */
export const resolveMediaSrc = (raw) => {
  if (!raw || typeof raw !== 'string') return '';
  return raw.startsWith('blob:') || raw.startsWith('data:') ? raw : resolveUploadsPath(raw);
};

/** Avatar image src for a user's `picture`, or '' when there is no image. */
export const getAvatarSrc = (picture) => (hasAvatarImage(picture) ? resolveMediaSrc(picture) : '');

/** Strip the CSS `url(...)` wrapper from a bannerBg value. */
export const stripCssUrl = (value) =>
  typeof value === 'string' ? value.replace(/^url\(['"]?/, '').replace(/['"]?\)$/, '') : '';

/** True when the banner is an uploaded/preset image (rendered with its crop). */
export const isImageBanner = (bannerBg) =>
  !!bannerBg && (bannerBg.type === 'image' || bannerBg.type === 'media') && !!bannerBg.value;

/** Resolved image src for an image banner, or '' otherwise. */
export const getBannerSrc = (bannerBg) => (isImageBanner(bannerBg) ? resolveMediaSrc(stripCssUrl(bannerBg.value)) : '');

/** True when the source is a freshly picked File/Blob (not yet uploaded). */
export const isLocalFile = (src) =>
  (typeof File !== 'undefined' && src instanceof File) || (typeof Blob !== 'undefined' && src instanceof Blob);

/** Copy of bannerBg that is safe to send as JSON (drops the local File object). */
export const toSerializableBanner = (bannerBg) => {
  if (!bannerBg || typeof bannerBg !== 'object') return bannerBg;
  const { file: _file, ...rest } = bannerBg;
  return rest;
};

/**
 * True when a content author (forum post/reply, ticket requester) is the logged-in user.
 * Matches by userID first; falls back to email only for legacy records without a userID.
 */
export const isSameUser = (author, currentUser) => {
  if (!author || !currentUser) return false;
  const authorId = String(author.userID || '').trim();
  const myId = String(currentUser.userID || '').trim();
  if (authorId) return Boolean(myId) && authorId === myId;
  const authorEmail = String(author.email || '').trim().toLowerCase();
  const myEmail = String(currentUser.emailId || currentUser.email || '').trim().toLowerCase();
  return Boolean(authorEmail) && authorEmail === myEmail;
};

/**
 * Avatar { picture, pictureCrop } for a content author (forum post/reply, ticket message).
 * Uses the author's own avatar; falls back to the logged-in user's avatar when the author
 * is the current user. The crop always comes from the same source as the picture.
 */
export const resolveAuthorAvatar = (author, currentUser, isCurrentUser = false) => {
  if (hasAvatarImage(author?.picture)) {
    return { picture: author.picture, pictureCrop: author.pictureCrop || null };
  }
  if (isCurrentUser && hasAvatarImage(currentUser?.picture)) {
    return { picture: currentUser.picture, pictureCrop: currentUser.pictureCrop || null };
  }
  return { picture: null, pictureCrop: null };
};

/** Avatar background palette (used when the user has no custom colour). */
export const AVATAR_COLORS = [
  '#4c5add', '#2563eb', '#059669', '#d97706', '#dc2626',
  '#7c3aed', '#db2777', '#0891b2', '#8a4419', '#597810'
];

/** Placeholder/neutral values that mean "no custom colour chosen". */
const NEUTRAL_AVATAR_COLORS = new Set(['#e8d4c8', '#ffffff', '#fff', 'transparent', '']);

/**
 * Avatar colour: the saved custom colour, otherwise a stable colour derived from
 * `identifier` (name or email), so the same user gets the same colour everywhere.
 */
export const getAvatarColor = (identifier, customColor) => {
  if (customColor && !NEUTRAL_AVATAR_COLORS.has(String(customColor).trim().toLowerCase())) {
    return customColor;
  }
  if (!identifier) return AVATAR_COLORS[0];
  let hash = 0;
  for (let i = 0; i < identifier.length; i++) {
    hash = identifier.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
};

/** Avatar colour for a user/profile object (real saved colour first, then name/email based). */
export const getUserAvatarColor = (user) =>
  getAvatarColor(
    user?.name || user?.fullName || user?.displayName || user?.emailId || user?.email || 'User',
    user?.avatarBgColor || user?.avatarColor
  );

/** Default banner for users who never picked one (same everywhere). */
export const DEFAULT_BANNER = Object.freeze({
  type: 'gradient',
  value: 'linear-gradient(to bottom right, #c1e8d7, #85d8c3, #60bba3)'
});

/** The user's saved banner, or the shared default when none is saved. */
export const resolveBanner = (bannerBg) =>
  bannerBg && typeof bannerBg === 'object' && bannerBg.value ? bannerBg : DEFAULT_BANNER;

/**
 * Inline style for a banner's colour layer (solid / gradient). Image banners render
 * through <ProfileBannerImage> on top, so they get no background here.
 */
export const getBannerStyle = (bannerBg) => {
  const b = resolveBanner(bannerBg);
  return {
    background: b.type === 'solid' ? b.value : undefined,
    backgroundImage: b.type === 'gradient' ? b.value : undefined,
    backgroundSize: 'cover',
    backgroundPosition: 'center'
  };
};
