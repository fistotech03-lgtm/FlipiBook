const PAPER_SIZE_MAP = {
  'A4 (210 × 297 mm)': { templateId: 'corporate', width: 210, height: 297 },
  'A3 (297 × 420 mm)': { templateId: 'large_catalogue', width: 297, height: 420 },
  'A5 (148 × 210 mm)': { templateId: 'mini', width: 148, height: 210 },
  'Letter (216 × 279 mm)': { templateId: 'letter', width: 216, height: 279 },
  'US Letter (216 × 279 mm)': { templateId: 'letter', width: 216, height: 279 },
  'Legal (216 × 356 mm)': { templateId: 'legal', width: 216, height: 356 },
  'DL (99 × 210 mm)': { templateId: 'dl', width: 99, height: 210 },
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
 * Generates a unique 16-char hex book identifier when a template doesn't have one yet.
 */
export function generateTemplateBookVId() {
  return Array.from({ length: 8 }, () =>
    Math.floor(Math.random() * 256)
      .toString(16)
      .padStart(2, '0')
  ).join('');
}

/**
 * Builds the in-app Admin (/designer/editor/...) route path and router state
 * so PageEditor opens directly on port 5174 without leaving the tab or origin.
 */
export function buildDesignerEditorTarget(template, { isNew = true } = {}) {
  const bookVId = template?.bookVId || generateTemplateBookVId();
  const setup = resolvePageSetup(template?.pageSize, template?.orientation);
  const path = `/designer/editor/default/${encodeURIComponent(bookVId)}`;

  const state = {
    v_id: bookVId,
    folderName: 'default',
    folder_v_id: 'default',
    flipbookName: template?.title || 'Untitled Template',
    pageCount: Math.max(1, Number(template?.pages) || 20),
    width: setup.width,
    height: setup.height,
    orientation: setup.orientation,
    templateId: setup.templateId,
    templateName: template?.title || '',
    bookType: 'template',
    isTemplate: true,
    localTemplateOnly: true,
    ...(isNew ? { isNewBook: true } : {}),
  };

  return { path, state, bookVId };
}

/**
 * Navigates to the embedded PageEditor on the same port (5174) in the same tab.
 * Falls back to same-origin location change if called without a React Router navigate fn.
 */
export function openFrontendPageEditor(template, { isNew = true, navigate = null } = {}) {
  const { path, state } = buildDesignerEditorTarget(template, { isNew });

  if (typeof navigate === 'function') {
    navigate(path, { state });
    return;
  }

  window.location.href = path;
}
