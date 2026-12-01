const PAPER_SIZE_MAP = {
  'A4 (210 × 297 mm)': { templateId: 'corporate', width: 210, height: 297 },
  'A5 (148 × 210 mm)': { templateId: 'mini', width: 148, height: 210 },
  'US Letter (216 × 279 mm)': { templateId: 'letter', width: 216, height: 279 },
  'Square (210 × 210 mm)': { templateId: 'square', width: 210, height: 210 },
};

/**
 * Resolves the Frontend application origin (port 5173 locally unless configured via VITE_FRONTEND_URL).
 */
export function getFrontendBaseUrl() {
  const configured = (import.meta.env.VITE_FRONTEND_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;

  if (typeof window !== 'undefined') {
    const { protocol, hostname, port, origin } = window.location;
    if (port === '5174' || hostname === 'localhost' || hostname === '127.0.0.1') {
      return `${protocol}//${hostname}:5173`;
    }
    return origin;
  }

  return 'http://localhost:5173';
}

/**
 * Maps Designer modal page size and orientation to Frontend PageEditor dimensions.
 */
export function resolvePageSetup(pageSize, orientation = 'Portrait') {
  const base = PAPER_SIZE_MAP[pageSize] || PAPER_SIZE_MAP['A4 (210 × 297 mm)'];
  const lowerOri = String(orientation || 'Portrait').toLowerCase();

  if (base.templateId === 'square') {
    return {
      templateId: 'square',
      orientation: 'square',
      width: 210,
      height: 210,
    };
  }

  const isLandscape = lowerOri === 'landscape';
  return {
    templateId: base.templateId,
    orientation: isLandscape ? 'landscape' : 'portrait',
    width: isLandscape ? base.height : base.width,
    height: isLandscape ? base.width : base.height,
  };
}

/**
 * Navigates to the existing PageEditor in Frontend for a created or existing template.
 */
export function openFrontendPageEditor(template, { isNew = true } = {}) {
  const baseUrl = getFrontendBaseUrl();
  const bookVId =
    template?.bookVId ||
    Array.from({ length: 8 }, () =>
      Math.floor(Math.random() * 256)
        .toString(16)
        .padStart(2, '0')
    ).join('');

  if (!isNew && template?.bookVId) {
    window.location.href = `${baseUrl}/editor/default/${encodeURIComponent(bookVId)}`;
    return;
  }

  const setup = resolvePageSetup(template?.pageSize, template?.orientation);
  const params = new URLSearchParams({
    isNewBook: '1',
    flipbookName: template?.title || 'Untitled Template',
    pageCount: String(Math.max(1, Number(template?.pages) || 20)),
    width: String(setup.width),
    height: String(setup.height),
    orientation: setup.orientation,
    templateId: setup.templateId,
    templateName: template?.title || '',
    bookType: 'template',
    isTemplate: '1',
  });

  window.location.href = `${baseUrl}/editor/default/${encodeURIComponent(bookVId)}?${params.toString()}`;
}
