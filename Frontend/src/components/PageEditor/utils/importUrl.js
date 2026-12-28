/**
 * importUrl.js
 * Understands links pasted in "Import via URL": which kind of media they are and how to embed them.
 */
const IMAGE_EXT = /^(jpe?g|png|svg|webp|avif|ico|bmp|gif)$/;
const VIDEO_EXT = /^(mp4|m4v|webm|mov|ogv|ogg|mkv|avi|m3u8|flv|wmv)$/;

const parse = (raw) => {
  try { return new URL(raw); } catch { return null; }
};

/** Adds a missing https:// and returns null for anything that is not a web address. */
export const normalizeImportUrl = (raw) => {
  const text = String(raw || '').trim();
  if (!text) return null;
  if (/^data:image\//i.test(text)) return text;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/:]+\.[^/:]+:\d/.test(text);
  const url = parse(hasScheme ? text : `https://${text.replace(/^\/+/, '')}`);
  if (!url || !/^https?:$/.test(url.protocol)) return null;
  if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
  return url.href;
};

const extensionOf = (url) => (url.pathname.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();

const onHost = (url, ...hosts) => {
  const host = url.hostname.toLowerCase();
  return hosts.some((h) => host === h || host.endsWith(`.${h}`));
};

/** Player address for video sites, or null when the link is not a video page we can embed. */
export const getVideoPageEmbed = (rawUrl) => {
  const url = parse(rawUrl);
  if (!url) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const after = (...names) => {
    const i = parts.findIndex((p) => names.includes(p));
    return i >= 0 ? parts[i + 1] : undefined;
  };

  if (onHost(url, 'youtube.com', 'youtube-nocookie.com', 'youtu.be')) {
    const id = onHost(url, 'youtu.be') ? parts[0] : (url.searchParams.get('v') || after('shorts', 'embed', 'live', 'v'));
    return /^[\w-]{6,}$/.test(id || '')
      ? { site: 'youtube', embedUrl: `https://www.youtube.com/embed/${id}?enablejsapi=1`, portrait: parts[0] === 'shorts' }
      : null;
  }
  if (onHost(url, 'vimeo.com')) {
    const id = parts.find((p) => /^\d+$/.test(p));
    if (!id) return null;
    // Unlisted videos carry a second code that the player needs
    const hash = url.searchParams.get('h') || (/^[0-9a-f]{8,}$/i.test(parts[parts.indexOf(id) + 1] || '') ? parts[parts.indexOf(id) + 1] : '');
    return { site: 'vimeo', embedUrl: `https://player.vimeo.com/video/${id}${hash ? `?h=${hash}` : ''}` };
  }
  if (onHost(url, 'dailymotion.com', 'dai.ly')) {
    const id = onHost(url, 'dai.ly') ? parts[0] : after('video');
    return id ? { site: 'dailymotion', embedUrl: `https://www.dailymotion.com/embed/video/${id}` } : null;
  }
  if (onHost(url, 'loom.com')) {
    const id = after('share', 'embed');
    return id ? { site: 'loom', embedUrl: `https://www.loom.com/embed/${id}` } : null;
  }
  if (onHost(url, 'wistia.com', 'wistia.net')) {
    const id = after('medias', 'iframe');
    return id ? { site: 'wistia', embedUrl: `https://fast.wistia.net/embed/iframe/${id}` } : null;
  }
  if (onHost(url, 'drive.google.com')) {
    const id = after('d') || url.searchParams.get('id');
    return id ? { site: 'drive', embedUrl: `https://drive.google.com/file/d/${id}/preview` } : null;
  }
  if (onHost(url, 'tiktok.com')) {
    const id = after('video', 'v2');
    return /^\d+$/.test(id || '') ? { site: 'tiktok', embedUrl: `https://www.tiktok.com/embed/v2/${id}`, portrait: true } : null;
  }
  return null;
};

/** 'image' | 'gif' | 'video' | 'embed' | 'pdf' | 'unknown' (no file extension: try loading it). */
export const detectImportType = (rawUrl) => {
  if (/^data:image\//i.test(rawUrl)) return /^data:image\/gif/i.test(rawUrl) ? 'gif' : 'image';
  const url = parse(rawUrl);
  if (!url) return 'unknown';
  if (getVideoPageEmbed(rawUrl)) return 'embed';
  const ext = extensionOf(url);
  if (ext === 'gif') return 'gif';
  if (ext === 'pdf') return 'pdf';
  if (IMAGE_EXT.test(ext)) return 'image';
  if (VIDEO_EXT.test(ext)) return 'video';
  return 'unknown';
};

export const isDirectVideoFile = (rawUrl) => {
  const url = parse(rawUrl);
  return Boolean(url) && VIDEO_EXT.test(extensionOf(url)) && !getVideoPageEmbed(rawUrl);
};

const withTimeout = (promise, ms) => Promise.race([promise, new Promise((r) => { setTimeout(() => r(null), ms); })]);

/** Natural size of an image link, or null when it cannot be shown. */
export const probeImage = (src, ms = 15000) => withTimeout(new Promise((resolve) => {
  const img = new Image();
  img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
  img.onerror = () => resolve(null);
  img.src = src;
}), ms);

/** Natural size of a video link, or null when it cannot be played. */
export const probeVideo = (src, ms = 15000) => withTimeout(new Promise((resolve) => {
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.onloadedmetadata = () => resolve({ width: video.videoWidth, height: video.videoHeight });
  video.onerror = () => resolve(null);
  video.src = src;
}), ms);

/** YouTube and Vimeo publish the size of a video; others return null. */
export const fetchEmbedSize = (site, pageUrl, ms = 5000) => {
  const api = {
    youtube: `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(pageUrl)}`,
    vimeo: `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(pageUrl)}`
  }[site];
  if (!api) return Promise.resolve(null);
  return withTimeout(fetch(api)
    .then((res) => res.json())
    .then((data) => (data?.width && data?.height ? { width: data.width, height: data.height } : null))
    .catch(() => null), ms);
};
