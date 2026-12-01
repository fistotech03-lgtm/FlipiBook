/**
 * O(1) scoped element lookup.
 *
 * `root.querySelector('[id="x"]')` walks the whole subtree on every call (O(n)), and the editor
 * did that inside pointer-move / drag / overlay code. The browser already keeps an id -> element
 * index for getElementById; use it, and only fall back to the subtree scan when the first match
 * lives outside `root` (duplicate ids across pages of a two-page spread).
 */
export const findByIdIn = (root, id) => {
  if (!root || id === undefined || id === null || id === '') return null;
  const key = String(id);
  const doc = root.ownerDocument || (root.nodeType === 9 ? root : document);
  const el = typeof doc.getElementById === 'function' ? doc.getElementById(key) : null;
  if (el && (el === root || root === doc || root.contains(el))) return el;
  try {
    return root.querySelector(`[id="${CSS.escape(key)}"]`);
  } catch {
    return null;
  }
};
