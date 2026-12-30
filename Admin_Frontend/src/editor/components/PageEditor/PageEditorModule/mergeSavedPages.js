/**
 * Merges a finished save back into the pages on screen.
 *
 * `snapshot` is the exact pages array the save was made from. A page object is replaced on every
 * edit, so a page still in `snapshot` was not edited while the save was running and can take the
 * saved markup. Any other page is newer than the save and is kept as it is.
 *
 * `isClean` is true only when nothing at all changed since the save started.
 */
export const mergeSavedPages = (
  prevPages,
  { snapshot = [], savedPages = [], backendPages = [], bookVId, resolveHtml = (html) => html },
) => {
  if (!prevPages || prevPages.length === 0) {
    return {
      pages: savedPages.map((p) => ({ ...p, html: resolveHtml(p.html) })),
      isClean: true,
    };
  }

  const idOf = (p) => p?.v_id || p?.id;
  let hasMerged = false;
  const pages = prevPages.map((page) => {
    const sentIndex = snapshot.indexOf(page);
    const index = sentIndex >= 0 ? sentIndex : snapshot.findIndex((p) => idOf(p) && idOf(p) === idOf(page));
    if (index < 0) return page;

    const savedHtml = sentIndex >= 0 ? resolveHtml(savedPages[index]?.html) : null;
    const backendVId = backendPages[index]?.v_id;
    const newVId = backendVId && backendVId !== bookVId && !page.v_id ? backendVId : null;
    if (!savedHtml && !newVId) return page;

    hasMerged = true;
    return {
      ...page,
      ...(savedHtml ? { html: savedHtml } : {}),
      ...(newVId ? { v_id: newVId } : {}),
    };
  });

  return { pages: hasMerged ? pages : prevPages, isClean: prevPages === snapshot };
};
