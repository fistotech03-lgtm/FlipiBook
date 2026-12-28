/**
 * cloneLayer.js
 * Copies of a layer must not share clips, masks, gradients or filters with the original: editing or
 * deleting one would change the other. Every way of duplicating a layer goes through here.
 */
const URL_REF = /url\((["']?)#([^)"']+)\1\)/g;
const byId = (root, id) => {
  try { return root?.querySelector?.(`[id="${CSS.escape(id)}"]`) || null; } catch { return null; }
};

/**
 * Point everything inside a copy at its own parts.
 * @param {Element} clone  the copy, already carrying its new ids
 * @param {Map<string,string>} ids  original id -> new id
 * @param {Element} svg  page the copy is going to
 */
export const relinkClone = (clone, ids, svg) => {
  const doc = clone.ownerDocument;
  const stamp = Math.random().toString(36).slice(2, 7);
  const copied = new Map();

  const copyDef = (ref) => {
    if (copied.has(ref)) return copied.get(ref);
    const def = byId(svg, ref) || byId(document, ref);
    if (!def || !def.closest('defs')) return null;
    // Panels find their own clip / filter by the layer id in its name, so keep that pattern
    const owner = [...ids.keys()].filter((id) => ref.includes(id)).sort((a, b) => b.length - a.length)[0];
    let newId = owner ? ref.replace(owner, ids.get(owner)) : `${ref}-${stamp}`;
    if (byId(svg, newId)) newId = `${newId}-${stamp}`;
    copied.set(ref, newId);

    const copy = doc.importNode(def, true);
    copy.querySelectorAll('[id]').forEach((n) => {
      const next = `${n.id}-${stamp}`;
      copied.set(n.id, next);
      n.id = next;
    });
    copy.id = newId;
    let defs = def.ownerDocument === doc && svg?.contains(def) ? def.parentNode : svg?.querySelector('defs');
    if (!defs && svg) {
      defs = doc.createElementNS('http://www.w3.org/2000/svg', 'defs');
      svg.insertBefore(defs, svg.firstChild);
    }
    defs?.appendChild(copy);
    relinkTree(copy);
    return newId;
  };

  const relinkTree = (root) => {
    [root, ...root.querySelectorAll('*')].forEach((node) => {
      Array.from(node.attributes).forEach(({ name, value }) => {
        if (name === 'id' || value.length > 100000) return;
        let next = value;
        if (value.includes('url(')) {
          next = value.replace(URL_REF, (all, quote, ref) => {
            const to = ids.get(ref) || copyDef(ref);
            return to ? `url(${quote}#${to}${quote})` : all;
          });
        } else if (/^(xlink:)?href$/.test(name) && value.startsWith('#')) {
          const to = ids.get(value.slice(1)) || copyDef(value.slice(1));
          if (to) next = `#${to}`;
        } else if (name.startsWith('data-') && (ids.has(value) || copied.has(value))) {
          next = ids.get(value) || copied.get(value);
        }
        if (next !== value) node.setAttribute(name, next);
      });
    });
  };

  // Border overlays are drawn again for the copy
  clone.querySelectorAll('.svg-shape-stroke-overlay').forEach((n) => n.remove());
  relinkTree(clone);
  return clone;
};

/** Deep copy of a layer with new ids everywhere. `newId(oldId, isRoot)` makes the ids. */
export const cloneLayer = (el, newId, svg = el.closest('.page-svg-container svg') || el.ownerSVGElement) => {
  const clone = el.cloneNode(true);
  const ids = new Map();
  [clone, ...clone.querySelectorAll('[id]')].forEach((node, i) => {
    const old = node.id;
    node.id = newId(old, i === 0);
    if (old) ids.set(old, node.id);
  });
  ['data-dragging', 'data-selected', 'data-child-selected', 'data-hovered', 'data-child-hovered']
    .forEach((attr) => clone.removeAttribute(attr));
  let page = svg;
  for (let n = el; n; n = n.parentElement) if (n.tagName?.toLowerCase() === 'svg') page = n;
  return relinkClone(clone, ids, page);
};
