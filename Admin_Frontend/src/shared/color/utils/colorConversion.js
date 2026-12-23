// Color format conversion and normalization utilities

export const rgbToHex = (r, g, b) => {
  return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase();
};

let _colorParserCtx = null;

export const cssColorToHex = (c) => {
  if (!c) return '';
  const str = String(c).trim();
  const m = str.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (m) {
    return '#' + [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  if (/^#[0-9a-f]{6}$/i.test(str)) return str.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(str)) {
    const [, r, g, b] = str.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const lower = str.toLowerCase();
  if (lower !== 'none' && lower !== 'transparent' && !lower.startsWith('url(') && typeof document !== 'undefined') {
    if (!_colorParserCtx) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      _colorParserCtx = canvas.getContext('2d');
    }
    if (_colorParserCtx) {
      _colorParserCtx.fillStyle = '#010203';
      _colorParserCtx.fillStyle = str;
      const out = _colorParserCtx.fillStyle;
      if (/^#[0-9a-f]{6}$/i.test(out)) return out.toUpperCase();
      const om = out.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
      if (om) {
        return '#' + [om[1], om[2], om[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase();
      }
    }
  }
  return str.toUpperCase();
};

export const hexToRgb = (hex) => {
  if (!hex) return { r: 255, g: 255, b: 255, a: 1 };
  let normalized = hex.replace('#', '');
  if (normalized.length === 3 || normalized.length === 4) {
    normalized = normalized.split('').map(char => char + char).join('');
  }
  const result = /^([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})?$/i.exec(normalized);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16),
    a: result[4] ? parseInt(result[4], 16) / 255 : 1
  } : { r: 255, g: 255, b: 255, a: 1 };
};

export const normalizeColorForMatch = (c) => {
  if (!c) return '';
  const str = String(c).trim();
  const lower = str.toLowerCase();
  if (lower === 'none' || lower === 'transparent' || lower === '#') return 'none';
  const m = str.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (m) {
    return '#' + [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('').toLowerCase();
  }
  if (str.startsWith('#')) {
    const hex = str.slice(1).toLowerCase();
    if (hex.length === 3 || hex.length === 4) {
      return '#' + hex.slice(0, 3).split('').map(ch => ch + ch).join('');
    }
    if (hex.length >= 6) {
      return '#' + hex.slice(0, 6);
    }
  }
  return lower;
};

export const hexToHsv = (hex) => {
  if (!hex || hex === "transparent" || hex.includes("gradient")) return { h: 0, s: 0, v: 100 };
  let color = normalizeColorForMatch(hex);
  if (!color.startsWith("#")) return { h: 0, s: 0, v: 100 };
  color = color.substring(1);
  if (color.length === 3)
    color = color.split("").map((c) => c + c).join("");
  if (color.length < 6) return { h: 0, s: 0, v: 100 };
  const r = parseInt(color.substring(0, 2), 16) / 255;
  const g = parseInt(color.substring(2, 4), 16) / 255;
  const b = parseInt(color.substring(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const s = max === 0 ? 0 : d / max;
  const v = max;
  let h = 0;

  if (max !== min) {
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return { h: h * 360, s: s * 100, v: v * 100 };
};

export const hsvToHex = ({ h, s, v }) => {
  const normH = ((Number(h) || 0) % 360 + 360) % 360;
  const normS = Math.min(Math.max(Number(s) || 0, 0), 100) / 100;
  const normV = Math.min(Math.max(Number(v) || 0, 0), 100) / 100;
  const c = normV * normS;
  const x = c * (1 - Math.abs(((normH / 60) % 2) - 1));
  const m = normV - c;
  let r = 0, g = 0, b = 0;
  if (0 <= normH && normH < 60) { r = c; g = x; b = 0; }
  else if (60 <= normH && normH < 120) { r = x; g = c; b = 0; }
  else if (120 <= normH && normH < 180) { r = 0; g = c; b = x; }
  else if (180 <= normH && normH < 240) { r = 0; g = x; b = c; }
  else if (240 <= normH && normH < 300) { r = x; g = 0; b = c; }
  else if (300 <= normH && normH < 360) { r = c; g = 0; b = x; }

  const toHex = (n) => Math.round((n + m) * 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
};
