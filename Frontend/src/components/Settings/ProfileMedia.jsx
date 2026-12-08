import React, { useEffect, useState } from 'react';
import CroppedImage from './CroppedImage';
import { getAvatarSrc, getBannerSrc } from '../../utils/profile/profileMedia';

/**
 * Shared avatar / banner image renderers. They fill their parent box and apply the
 * saved non-destructive crop. Parents keep their own size, shape and fallbacks.
 */

/**
 * Avatar image (original + saved `pictureCrop`). Renders `fallback` (default: nothing)
 * when there is no image or it fails to load, so a broken-image icon never shows.
 * Failures are retried once (with a cache-buster) because remote avatars such as
 * Google's are rate-limited and often fail transiently.
 */
export const ProfileAvatarImage = ({ picture, crop, alt = 'Profile Avatar', onError, className, fallback = null }) => {
  const src = getAvatarSrc(picture);
  const [attempt, setAttempt] = useState(0); // 0 = first try, 1 = retried, 2 = failed
  useEffect(() => { setAttempt(0); }, [src]);

  if (!src || attempt >= 2) return fallback;

  const finalSrc = attempt === 1 && /^https?:/i.test(src)
    ? `${src}${src.includes('?') ? '&' : '?'}r=${Date.now() % 100000}`
    : src;

  return (
    <CroppedImage
      key={finalSrc}
      src={finalSrc}
      crop={crop}
      alt={alt}
      className={className}
      referrerPolicy="no-referrer"
      onError={(e) => {
        const willRetry = attempt === 0 && /^https?:/i.test(src);
        setAttempt(willRetry ? 1 : 2);
        if (!willRetry && onError) onError(e);
      }}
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
