/**
 * Color Helper Utilities for CustomizedEditor
 * Generates tint, shade, luminance checks, and contrast-safe text colors.
 */

export const getTint = (hex, weight = 0.8) => {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return hex;
  let r = parseInt(hex.slice(1, 3), 16);
  let g = parseInt(hex.slice(3, 5), 16);
  let b = parseInt(hex.slice(5, 7), 16);
  r = Math.round(r + (255 - r) * weight);
  g = Math.round(g + (255 - g) * weight);
  b = Math.round(b + (255 - b) * weight);
  const toHex = (x) => x.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
};

export const getShade = (hex, weight = 0.6) => {
  if (!hex || hex === 'transparent' || typeof hex !== 'string') return hex;
  let c = hex.startsWith('#') ? hex.substring(1).toUpperCase() : hex.toUpperCase();
  if (c.length === 3) c = c.split('').map((x) => x + x).join('');
  if (c.length !== 6) return hex;
  let r = parseInt(c.slice(0, 2), 16);
  let g = parseInt(c.slice(2, 4), 16);
  let b = parseInt(c.slice(4, 6), 16);
  r = Math.round(r * (1 - weight));
  g = Math.round(g * (1 - weight));
  b = Math.round(b * (1 - weight));
  const toHex = (x) => x.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
};

export const isLightColor = (hex) => {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return false;
  let c = hex.substring(1).toUpperCase();
  if (c.length === 3) c = c.split('').map((x) => x + x).join('');
  if (c.length !== 6) return false;
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.7;
};

export const ensureDarkText = (hex) => {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return hex;
  let c = hex.substring(1).toUpperCase();
  if (c.length === 3) c = c.split('').map((x) => x + x).join('');
  if (c.length !== 6) return hex;
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (luminance > 0.45) return getShade(hex, 0.5);
  return hex;
};

const parseRgb = (color) => {
  if (!color || typeof color !== 'string') return null;
  const s = color.trim();
  if (s.startsWith('#')) {
    let c = s.slice(1);
    if (c.length === 3) c = c.split('').map((x) => x + x).join('');
    if (c.length !== 6) return null;
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r, g, b];
  }
  const m = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  const parts = s.split(',').map((p) => Number(p.trim()));
  if (parts.length >= 3 && parts.slice(0, 3).every((n) => !Number.isNaN(n))) {
    return parts.slice(0, 3);
  }
  return null;
};

const isLightColorAny = (color) => {
  const rgb = parseRgb(color);
  if (!rgb) return false;
  return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255 > 0.7;
};

/**
 * Resolves the radial thumbnail ring color & opacities.
 * When popup colors are flipped (dropdown-bg is light/white), switches the ring
 * to the contrasting dark/accent popup color with higher opacity so the ring
 * stays clearly colored instead of looking transparent on white pages.
 */
export const resolveRadialRingTheme = ({ dropdownBg, dropdownText, toolbarBg } = {}) => {
  if (!isLightColorAny(dropdownBg)) {
    return {
      isFlipped: false,
      colorId: 'dropdown-bg',
      defaultColor: '#555555',
      defaultRgb: '85, 85, 85',
      fillOpacity: 0.2,
    };
  }

  if (dropdownText && !isLightColorAny(dropdownText)) {
    return {
      isFlipped: true,
      colorId: 'dropdown-text',
      defaultColor: '#000000',
      defaultRgb: '0, 0, 0',
      fillOpacity: 0.2,
    };
  }

  if (toolbarBg && !isLightColorAny(toolbarBg)) {
    return {
      isFlipped: true,
      colorId: 'toolbar-bg',
      defaultColor: '#555555',
      defaultRgb: '85, 85, 85',
      fillOpacity: 0.2,
    };
  }

  return {
    isFlipped: true,
    colorId: null,
    defaultColor: '#555555',
    defaultRgb: '85, 85, 85',
    fillOpacity: 0.2,
  };
};
