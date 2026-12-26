/**
 * Keeps the fill of video and GIF groups in step with their `data-fill-color`.
 * The fill is a rect behind the media; it shows wherever the picture leaves empty space.
 */
export const DEFAULT_MEDIA_FILL = '#FFFFFF';

const GEOMETRY = ['x', 'y', 'width', 'height', 'transform'];

const copyGeometry = (from, to) => {
  GEOMETRY.forEach((attr) => {
    const value = from.getAttribute(attr);
    if (value === null) {
      if (to.hasAttribute(attr)) to.removeAttribute(attr);
    } else if (to.getAttribute(attr) !== value) {
      to.setAttribute(attr, value);
    }
  });
};

const isFilled = (color) => Boolean(color) && color !== 'none' && color !== 'transparent';

const createLayer = (className, group, color) => {
  const layer = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  layer.setAttribute('class', className);
  layer.setAttribute('data-name', 'Fill Color');
  layer.style.pointerEvents = 'none';
  layer.setAttribute('stroke', 'none'); // never inherit the group's stroke
  layer.setAttribute('fill', color.includes('gradient') ? 'none' : color);
  layer.setAttribute('fill-opacity', group.getAttribute('data-fill-opacity') || '1');
  return layer;
};

export const syncVideoFillLayer = (group) => {
  const fo = group?.querySelector?.('foreignObject');
  if (!fo) return null;

  // Shapeless layers left by the image fill code: no colour, and they stretch the selection box to 0,0
  group.querySelectorAll('.image-fill-layer').forEach((el) => el.remove());
  group.querySelectorAll('.video-damage-rect').forEach((el) => copyGeometry(fo, el));

  const color = group.getAttribute('data-fill-color');
  const hasFill = isFilled(color);
  const box = fo.querySelector('.video-container');
  let layer = group.querySelector('.video-fill-layer');

  if (!hasFill) {
    layer?.remove();
    if (box && box.style.backgroundColor === 'transparent') box.style.background = '#000000';
    return null;
  }

  if (!layer) {
    layer = createLayer('video-fill-layer', group, color);
    fo.parentNode.insertBefore(layer, fo);
  }
  copyGeometry(fo, layer);
  if (layer.getAttribute('stroke') !== 'none') layer.setAttribute('stroke', 'none');
  // The wrapper's black backdrop would hide the fill
  if (box && box.style.backgroundColor !== 'transparent') box.style.background = 'transparent';
  return layer;
};

/** GIF groups: the image fill code leaves an empty <path> here, which has no size and no colour. */
export const syncGifFillLayer = (group) => {
  const picture = group?.querySelector?.('image, foreignObject');
  if (!picture) return null;

  group.querySelectorAll('.image-fill-layer, .gif-fill-layer').forEach((el) => {
    if (el.tagName.toLowerCase() !== 'rect' || !el.classList.contains('gif-fill-layer')) el.remove();
  });

  const color = group.getAttribute('data-fill-color');
  let layer = group.querySelector('.gif-fill-layer');
  if (!isFilled(color)) {
    layer?.remove();
    return null;
  }

  if (!layer) {
    layer = createLayer('gif-fill-layer', group, color);
    const clip = picture.style.getPropertyValue('clip-path');
    if (clip) layer.style.setProperty('clip-path', clip, 'important'); // rounded corners / crop
    let content = picture;
    while (content.parentNode !== group) content = content.parentNode;
    group.insertBefore(layer, content);
  }
  copyGeometry(picture, layer);
  if (layer.getAttribute('stroke') !== 'none') layer.setAttribute('stroke', 'none');
  return layer;
};

export const isFillableMediaGroup = (el) =>
  el?.getAttribute?.('data-is-video-group') === 'true' || el?.getAttribute?.('data-is-gif-group') === 'true';

export const syncMediaFillLayer = (group) =>
  (group.getAttribute('data-is-gif-group') === 'true' ? syncGifFillLayer(group) : syncVideoFillLayer(group));
