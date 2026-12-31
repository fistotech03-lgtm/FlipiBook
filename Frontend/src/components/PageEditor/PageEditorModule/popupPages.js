/** The page the open canvas shows, or -1 when it shows a popup: its markup must never go into a book page. */
export const getCanvasPageIndex = (pages, activePageIndex, isPopupEditing) =>
  !isPopupEditing && typeof activePageIndex === "number" && pages?.[activePageIndex] ? activePageIndex : -1;

/** Applies `update` to the book pages kept behind an open popup. Without a popup nothing changes. */
export const updatePagesBehindPopup = (popupContext, update) => {
  if (!popupContext) return popupContext;
  const pages = update(popupContext.backup.pages);
  if (pages === popupContext.backup.pages) return popupContext;
  return { ...popupContext, backup: { ...popupContext.backup, pages } };
};
