import { createContext, useContext } from 'react';

export const BookColorsContext = createContext(null);

export const useBookColors = () => useContext(BookColorsContext);

const toHex6 = (raw) => {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  if (!s || s === 'none' || s === 'transparent' || s.includes('url(') || s.includes('gradient')) return null;

  if (s.startsWith('rgb')) {
    const m = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (!m) return null;
    const r = Math.min(255, Math.max(0, parseInt(m[1], 10)));
    const g = Math.min(255, Math.max(0, parseInt(m[2], 10)));
    const b = Math.min(255, Math.max(0, parseInt(m[3], 10)));
    return (
      '#' +
      [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase()
    );
  }

  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (/^[0-9a-f]{3,4}$/i.test(hex)) {
      return (
        '#' +
        hex
          .slice(0, 3)
          .split('')
          .map((c) => c + c)
          .join('')
          .toUpperCase()
      );
    }
    if (/^[0-9a-f]{6,8}$/i.test(hex)) {
      return '#' + hex.slice(0, 6).toUpperCase();
    }
  }

  return null;
};

const COLOR_ATTR_REGEX = /(?:fill|stroke|stop-color|color|background-color|background|border-color|data-[a-z-]*color|data-bg-fill)\s*[:=]\s*["']?[^"';>]*?(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\))/gi;
const RAW_COLOR_REGEX = /(#[0-9a-fA-F]{3,8}|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\))/gi;

/**
 * Extracts all unique solid colors across all pages of the book,
 * ordered by frequency (most commonly used colors first).
 */
export const extractColorsFromPages = (pages = []) => {
  if (!Array.isArray(pages) || pages.length === 0) return [];

  const counts = new Map();
  for (const page of pages) {
    const html = page?.html;
    if (!html || typeof html !== 'string') continue;
    COLOR_ATTR_REGEX.lastIndex = 0;
    let match;
    while ((match = COLOR_ATTR_REGEX.exec(html)) !== null) {
      RAW_COLOR_REGEX.lastIndex = 0;
      let inner;
      while ((inner = RAW_COLOR_REGEX.exec(match[0])) !== null) {
        const hex = toHex6(inner[1]);
        if (hex) {
          counts.set(hex, (counts.get(hex) || 0) + 1);
        }
      }
    }
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([hex]) => hex);
};
