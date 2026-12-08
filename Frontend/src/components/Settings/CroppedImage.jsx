import React, { useLayoutEffect, useRef, useState } from 'react';

/**
 * CroppedImage
 * Renders the ORIGINAL image inside its parent box using saved crop settings
 * (non-destructive crop). The math mirrors ImageCropModal's preview exactly:
 *   - the image is scaled to "cover" the box (rotation aware), then * zoom
 *   - it is offset by (x * boxWidth, y * boxHeight) and rotated about its center
 *
 * crop = { zoom: number, rotation: 0|90|180|270, x: number, y: number }
 * (x / y are fractions of the box width / height, so they work at any size)
 * Without a crop it behaves like a plain `object-cover` image.
 */
export const hasCrop = (crop) =>
  !!crop && (
    (Number(crop.zoom) || 1) !== 1 ||
    (Number(crop.rotation) || 0) % 360 !== 0 ||
    (Number(crop.x) || 0) !== 0 ||
    (Number(crop.y) || 0) !== 0
  );

const CroppedImage = ({
  src,
  crop,
  alt = '',
  className = '',
  style,
  referrerPolicy,
  onError
}) => {
  const boxRef = useRef(null);
  const [box, setBox] = useState(null);
  const [natural, setNatural] = useState(null);
  const active = hasCrop(crop);

  useLayoutEffect(() => {
    if (!active) return undefined;
    const el = boxRef.current;
    if (!el) return undefined;
    const update = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    update();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [active]);

  // Reset natural size when the source changes
  useLayoutEffect(() => { setNatural(null); }, [src]);

  if (!active) {
    return (
      <img
        src={src}
        alt={alt}
        className={`w-full h-full object-cover ${className}`}
        style={style}
        referrerPolicy={referrerPolicy}
        onError={onError}
        draggable={false}
      />
    );
  }

  const zoom = Number(crop.zoom) || 1;
  const rotation = ((Number(crop.rotation) || 0) % 360 + 360) % 360;
  const x = Number(crop.x) || 0;
  const y = Number(crop.y) || 0;

  let imgStyle = { opacity: 0 };
  if (box && natural && box.w > 0 && box.h > 0) {
    const rotated = rotation % 180 !== 0;
    const nw = rotated ? natural.h : natural.w;
    const nh = rotated ? natural.w : natural.h;
    const base = Math.max(box.w / nw, box.h / nh);
    const w = natural.w * base * zoom;
    const h = natural.h * base * zoom;
    imgStyle = {
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: `${w}px`,
      height: `${h}px`,
      maxWidth: 'none',
      transform: `translate(-50%, -50%) translate(${x * box.w}px, ${y * box.h}px) rotate(${rotation}deg)`,
      transformOrigin: 'center center'
    };
  }

  return (
    <div ref={boxRef} className={`relative w-full h-full overflow-hidden ${className}`} style={style}>
      <img
        ref={(el) => {
          // Cached images may already be complete before onLoad is attached
          if (el && el.complete && el.naturalWidth && !natural) {
            setNatural({ w: el.naturalWidth, h: el.naturalHeight });
          }
        }}
        src={src}
        alt={alt}
        referrerPolicy={referrerPolicy}
        draggable={false}
        onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
        onError={onError}
        style={{ ...imgStyle, position: 'absolute' }}
      />
    </div>
  );
};

export default CroppedImage;
