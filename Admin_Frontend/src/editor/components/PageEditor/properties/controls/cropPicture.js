// Draws the full picture from an <image> that is already on the page: nothing to download again.
// Rejects when that isn't possible (still loading, or a picture without its own size).
const drawLoadedPicture = async (imgEl) => {
  const bitmap = await window.createImageBitmap(imgEl);
  const natural = { w: bitmap.width, h: bitmap.height };
  const k = Math.min(1, 4096 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * k));
  canvas.height = Math.max(1, Math.round(bitmap.height * k));
  canvas.style.cssText = 'display: block;';
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
  node.setAttribute('width', canvas.width);
  node.setAttribute('height', canvas.height);
  node.appendChild(canvas);
  return { node, natural };
};

const loadPicture = (src) => new Promise((resolve, reject) => {
  const probe = new window.Image();
  probe.onload = () => {
    const natural = probe.naturalWidth > 0 && probe.naturalHeight > 0 ? { w: probe.naturalWidth, h: probe.naturalHeight } : null;
    const node = document.createElementNS('http://www.w3.org/2000/svg', 'image');
    node.setAttribute('href', src);
    resolve({ node, natural });
  };
  probe.onerror = reject;
  probe.src = src;
});

// Puts the picture in its box. A drawn one keeps its own pixel size and is scaled into place:
// sized directly, the browser rounds it to whole pixels, which shows as a strip at high page zoom.
export const placeCropPicture = (node, { x, y, w, h }, turn = '') => {
  const isDrawn = node.tagName.toLowerCase() === 'foreignobject';
  if (!isDrawn) Object.entries({ x, y, width: w, height: h }).forEach(([name, v]) => node.setAttribute(name, Math.max(0, v)));
  const fit = isDrawn ? `translate(${x} ${y}) scale(${w / node.getAttribute('width')} ${h / node.getAttribute('height')})` : '';
  node.setAttribute('transform', `${turn} ${fit}`.trim());
};

// The full picture for the crop preview: { node, natural } (natural = real size, or null)
export const getCropPicture = (imgEl) => {
  const src = imgEl.getAttribute('href') || imgEl.getAttribute('xlink:href') || '';
  return drawLoadedPicture(imgEl).catch(() => loadPicture(src));
};
