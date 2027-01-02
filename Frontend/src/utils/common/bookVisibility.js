/**
 * Resolve the normalized visibility mode string from a flipbook object across
 * EditorLayout, PublishModal, PageEditor, and CustomizedEditor shapes.
 */
export const getBookVisibilityAccess = (book) => {
  if (!book) return 'Public';
  return (
    book?.Customized_Settings?.Visibility?.access ||
    book?.Customized_Settings?.Visibility?.type ||
    book?.Visibility?.access ||
    book?.Visibility?.type ||
    book?.share?.access ||
    book?.share?.type ||
    book?.settings?.visibility?.access ||
    book?.settings?.visibility?.type ||
    book?.settings?.Visibility?.access ||
    book?.settings?.Visibility?.type ||
    book?.access ||
    book?.type ||
    book?.shareAccess ||
    'Public'
  );
};

/**
 * Return true when the flipbook's saved visibility is Private.
 */
export const isBookPrivateVisibility = (book) => {
  return String(getBookVisibilityAccess(book) || '')
    .toLowerCase()
    .trim()
    .includes('private');
};
