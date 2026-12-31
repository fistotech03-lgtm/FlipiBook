/**
 * Whether an element shows the interaction / animation badge. It follows the main selection, which
 * is also what the right panel shows. The multi-selection counts only when it holds several
 * elements: a single id in it can be left over from an element that is no longer selected.
 */
export const isBadgeSelected = (id, selectedLayerId, multiSelectedIds) =>
  Boolean(id) && (id === selectedLayerId || (multiSelectedIds?.size > 1 && multiSelectedIds.has(id)));
