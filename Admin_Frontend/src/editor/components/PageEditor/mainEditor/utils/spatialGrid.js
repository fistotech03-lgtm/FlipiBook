/**
 * Uniform-grid spatial index for axis-aligned rects (screen space).
 *
 * Built once (e.g. when a marquee drag starts); each query only visits the grid cells that the
 * query box overlaps instead of every item, i.e. O(cells + hits) instead of O(n) per pointermove.
 * Results keep the original item order, so callers that depend on order (primary selection =
 * last hit) behave exactly as with a linear scan.
 */
export const buildSpatialGrid = (items, cellSize = 96) => {
  const cells = new Map(); // "cx,cy" -> number[] (item indices, ascending)
  const key = (cx, cy) => `${cx},${cy}`;
  items.forEach((item, idx) => {
    const r = item?.rect;
    if (!r || (r.width === 0 && r.height === 0)) return;
    const x0 = Math.floor(r.left / cellSize), x1 = Math.floor(r.right / cellSize);
    const y0 = Math.floor(r.top / cellSize), y1 = Math.floor(r.bottom / cellSize);
    // Very large items (e.g. full-page backgrounds) would fill many cells: keep them in a list
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 256) {
      const big = cells.get('big') || [];
      big.push(idx);
      cells.set('big', big);
      return;
    }
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const k = key(cx, cy);
        const arr = cells.get(k);
        if (arr) arr.push(idx); else cells.set(k, [idx]);
      }
    }
  });
  return { cells, cellSize, items };
};

/** Items whose rect intersects [minX,maxX]x[minY,maxY], in original order. */
export const querySpatialGrid = (grid, minX, minY, maxX, maxY) => {
  const { cells, cellSize, items } = grid;
  const x0 = Math.floor(minX / cellSize), x1 = Math.floor(maxX / cellSize);
  const y0 = Math.floor(minY / cellSize), y1 = Math.floor(maxY / cellSize);
  const seen = new Set();
  const visit = (arr) => { if (arr) for (const i of arr) seen.add(i); };
  const cellCount = (x1 - x0 + 1) * (y1 - y0 + 1);
  if (cellCount > cells.size) {
    // Query bigger than the populated grid: walking populated cells is cheaper
    cells.forEach((arr) => visit(arr));
  } else {
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) visit(cells.get(`${cx},${cy}`));
    visit(cells.get('big'));
  }
  const out = [];
  Array.from(seen).sort((a, b) => a - b).forEach((i) => {
    const r = items[i].rect;
    if (!(minX > r.right || maxX < r.left || minY > r.bottom || maxY < r.top)) out.push(items[i]);
  });
  return out;
};
