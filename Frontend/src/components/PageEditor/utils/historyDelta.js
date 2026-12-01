/**
 * historyDelta.js — Phase 3: delta-encoded undo snapshots.
 *
 * Each undo step used to keep the full markup of the edited page (often 100s of KB – MBs).
 * Consecutive versions differ by a tiny region (one attribute, one node), so an older step can
 * be stored as   prefix-length + changed-middle + suffix-length   relative to the NEXT NEWER
 * step's markup. Memory per step goes from O(page size) to O(change size).
 *
 * Invariant kept by useHistoryManager: the TOP history entry is always full; an encoded entry is
 * relative to the entry directly above it, and is decoded (made full) when it becomes the top.
 */

const MIN_ENCODE_LENGTH = 16 * 1024; // small pages aren't worth encoding
const CHUNK = 64 * 1024;

/** Length of the common prefix of a and b (chunked native compares, then char refine). */
const commonPrefix = (a, b) => {
  const max = Math.min(a.length, b.length);
  let i = 0;
  let step = CHUNK;
  while (step >= 1) {
    while (i + step <= max && a.slice(i, i + step) === b.slice(i, i + step)) i += step;
    step = step >> 2;
  }
  return i;
};

/** Length of the common suffix of a and b not overlapping the first `skip` chars. */
const commonSuffix = (a, b, skip) => {
  const max = Math.min(a.length, b.length) - skip;
  let i = 0;
  let step = CHUNK;
  while (step >= 1) {
    while (
      i + step <= max &&
      a.slice(a.length - i - step, a.length - i) === b.slice(b.length - i - step, b.length - i)
    ) i += step;
    step = step >> 2;
  }
  return i;
};

/** Encode `older` relative to `base` (the newer string). Returns null if not worthwhile. */
export const encodeStringDelta = (older, base) => {
  if (typeof older !== 'string' || typeof base !== 'string') return null;
  if (older === base) return { eq: true };
  if (older.length < MIN_ENCODE_LENGTH) return null;
  const p = commonPrefix(older, base);
  const s = commonSuffix(older, base, p);
  const mid = older.slice(p, older.length - s);
  // Only worth it when the delta is much smaller than the string
  if (mid.length > older.length / 2) return null;
  // Copy `mid` out of `older` so the old full string can be garbage-collected
  return { p, s, mid: mid.length ? (' ' + mid).slice(1) : '' };
};

export const decodeStringDelta = (delta, base) => {
  if (!delta) return null;
  if (delta.eq) return base;
  return base.slice(0, delta.p) + delta.mid + base.slice(base.length - delta.s);
};

const isEncoded = (snap) => Boolean(snap && snap.__deltaEncoded);

/**
 * Return a NEW snapshot whose page markup is delta-encoded against `newerSnap`.
 * Pages that can't be paired (added/removed/reordered) stay full.
 */
export const encodeSnapshot = (snap, newerSnap) => {
  if (!snap || !newerSnap || isEncoded(snap) || isEncoded(newerSnap)) return snap;
  if (!Array.isArray(snap.pages) || !Array.isArray(newerSnap.pages)) return snap;
  let changed = false;
  const pages = snap.pages.map((page, i) => {
    const newer = newerSnap.pages[i];
    if (!page || !newer || page.id !== newer.id || typeof page.html !== 'string') return page;
    const delta = encodeStringDelta(page.html, newer.html);
    if (!delta) return page;
    changed = true;
    // eslint-disable-next-line no-unused-vars
    const { html, ...rest } = page;
    return { ...rest, __htmlDelta: delta };
  });
  if (!changed) return snap;
  return { ...snap, pages, __deltaEncoded: true };
};

/** Return a full snapshot from an encoded one, given the (full) snapshot directly above it. */
export const decodeSnapshot = (snap, newerSnap) => {
  if (!isEncoded(snap)) return snap;
  const pages = snap.pages.map((page, i) => {
    if (!page || !page.__htmlDelta) return page;
    const base = newerSnap?.pages?.[i]?.html;
    const { __htmlDelta, ...rest } = page;
    return { ...rest, html: typeof base === 'string' ? decodeStringDelta(__htmlDelta, base) : '' };
  });
  // eslint-disable-next-line no-unused-vars
  const { __deltaEncoded, ...rest } = snap;
  return { ...rest, pages };
};

export const isSnapshotEncoded = isEncoded;
