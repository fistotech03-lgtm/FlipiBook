import { hexToRgb, rgbToHex } from './colorConversion';

// CSS gradient parsing, interpolation, and serialization utilities

export const getColorAtOffset = (offset, stops) => {
  if (!stops || stops.length === 0) return '#FFFFFF';
  const sorted = [...stops].sort((a, b) => a.offset - b.offset);
  if (offset <= sorted[0].offset) return sorted[0].color;
  if (offset >= sorted[sorted.length - 1].offset) return sorted[sorted.length - 1].color;
  for (let i = 0; i < sorted.length - 1; i++) {
    const s1 = sorted[i];
    const s2 = sorted[i + 1];
    if (offset >= s1.offset && offset <= s2.offset) {
      const ratio = (offset - s1.offset) / (s2.offset - s1.offset);
      const c1 = hexToRgb(s1.color);
      const c2 = hexToRgb(s2.color);
      const r = Math.round(c1.r + (c2.r - c1.r) * ratio);
      const g = Math.round(c1.g + (c2.g - c1.g) * ratio);
      const b = Math.round(c1.b + (c2.b - c1.b) * ratio);
      return rgbToHex(r, g, b);
    }
  }
  return '#FFFFFF';
};

export const generateGradientString = (type, stops, angle = 0, radius = 100) => {
  if (!stops || stops.length < 2) return '';
  const sortedStops = [...stops].sort((a, b) => a.offset - b.offset);

  const stopsStr = (scale = 100) => sortedStops.map(s => {
    const rgb = hexToRgb(s.color);
    const opacity = ((s.opacity ?? 100) / 100) * (rgb.a ?? 1);
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity}) ${s.offset * (scale / 100)}%`;
  }).join(', ');

  switch (type) {
    case 'Radial':
      return `radial-gradient(circle at center, ${stopsStr(radius)})`;
    case 'Angular':
      return `conic-gradient(from ${angle}deg at center, ${stopsStr(100)})`;
    case 'Diamond': {
      const sStr = stopsStr(radius);
      return `
                linear-gradient(to top left, ${sStr}) 0 0/51% 51% no-repeat,
                linear-gradient(to top right, ${sStr}) 100% 0/51% 51% no-repeat,
                linear-gradient(to bottom left, ${sStr}) 0 100%/51% 51% no-repeat,
                linear-gradient(to bottom right, ${sStr}) 100% 100%/51% 51% no-repeat
            `.replace(/\s+/g, ' ').trim();
    }
    default:
      return `linear-gradient(${angle}deg, ${stopsStr(100)})`;
  }
};

export const parseGradient = (gradientStr) => {
  if (!gradientStr || typeof gradientStr !== 'string' || !gradientStr.includes('gradient')) {
    return null;
  }

  const type = gradientStr.includes('radial') ? 'Radial' :
    gradientStr.includes('conic') ? 'Angular' :
      gradientStr.includes('linear-gradient(to top left') ? 'Diamond' : 'Linear';

  // For Diamond, we only want to parse the first gradient's stops
  const parseStr = type === 'Diamond' ? gradientStr.split('no-repeat,')[0] : gradientStr;

  const stops = [];
  const stopRegex = /(rgba?\([\d\s,.]+\)|#[0-9a-fA-F]{3,8})\s+([\d.]+)%/g;
  let match;
  while ((match = stopRegex.exec(parseStr)) !== null) {
    const colorStr = match[1];
    let opacity = 100;
    let hexColor = '#FFFFFF';

    if (colorStr.startsWith('#')) {
      hexColor = colorStr.substring(0, 7).toUpperCase();
      if (colorStr.length === 9) {
        opacity = Math.round((parseInt(colorStr.substring(7, 9), 16) / 255) * 100);
      } else if (colorStr.length === 5) {
        opacity = Math.round((parseInt(colorStr.substring(4, 5) + colorStr.substring(4, 5), 16) / 255) * 100);
      }
    } else {
      const rgbMatch = colorStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (rgbMatch) {
        hexColor = rgbToHex(parseInt(rgbMatch[1], 10), parseInt(rgbMatch[2], 10), parseInt(rgbMatch[3], 10));
        if (rgbMatch[4] !== undefined) {
          opacity = Math.round(parseFloat(rgbMatch[4]) * 100);
        }
      }
    }

    stops.push({
      color: hexColor,
      offset: parseFloat(match[2]),
      opacity
    });
  }

  let angle = 0;
  let radius = 100;

  if (type === 'Linear' || type === 'Angular') {
    const angleMatch = gradientStr.match(/(\d+)deg/);
    if (angleMatch) {
      angle = parseInt(angleMatch[1], 10);
    } else if (gradientStr.includes('to top')) {
      angle = 0;
    } else if (gradientStr.includes('to right')) {
      angle = 90;
    } else if (gradientStr.includes('to bottom')) {
      angle = 180;
    } else if (gradientStr.includes('to left')) {
      angle = 270;
    }
  } else if (type === 'Radial' || type === 'Diamond') {
    const maxPctMatch = [...gradientStr.matchAll(/([\d.]+)%/g)].map(m => parseFloat(m[1]));
    if (maxPctMatch.length > 0) {
      radius = Math.max(...maxPctMatch);
    }
    if (radius > 0 && stops.length > 0) {
      const scale = radius / 100;
      stops.forEach(s => {
        s.offset = Math.min(100, Math.round(s.offset / scale));
      });
    }
  }

  return { type, stops: stops.length > 0 ? stops : null, angle, radius };
};
