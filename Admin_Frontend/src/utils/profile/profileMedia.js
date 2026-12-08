import { resolveUploadsPath } from '../../editor/utils/assets/assetUtils';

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
