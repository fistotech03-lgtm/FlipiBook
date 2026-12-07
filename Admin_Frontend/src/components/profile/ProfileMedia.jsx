import React from 'react';
import CroppedImage from './CroppedImage';
import { getAvatarSrc, getBannerSrc } from '../../utils/profile/profileMedia';

/**
 * Shared avatar / banner image renderers. They fill their parent box and apply the
 * saved non-destructive crop. Parents keep their own size, shape and fallbacks.
 */

/** Avatar image (original + saved `pictureCrop`). Renders nothing when there is no image. */
export const ProfileAvatarImage = ({ picture, crop, alt = 'Profile Avatar', onError, className }) => {
  const src = getAvatarSrc(picture);
  if (!src) return null;
  return (
    <CroppedImage
      src={src}
      crop={crop}
      alt={alt}
      className={className}
      referrerPolicy="no-referrer"
      onError={onError || ((e) => { e.target.style.display = 'none'; })}
    />
  );
};

/** Banner image layer (original + saved `bannerBg.crop`). Renders nothing for solid/gradient banners. */
export const ProfileBannerImage = ({ bannerBg, alt = 'Profile banner', className = 'absolute inset-0 w-full h-full' }) => {
  const src = getBannerSrc(bannerBg);
  if (!src) return null;
  return (
    <div className={className}>
      <CroppedImage src={src} crop={bannerBg?.crop} alt={alt} />
    </div>
  );
};
