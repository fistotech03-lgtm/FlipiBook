import React, { createContext, useContext, useState, useEffect } from 'react';

const STORAGE_KEY = 'flipibook_designer_templates_v1';

const INITIAL_DESIGNER_TEMPLATES = [
  {
    id: 'tpl-1',
    templateCode: 'FB-BK-001',
    title: 'Product Catalogue 2026',
    category: 'Product Catalogue',
    pages: 24,
    status: 'Under Review',
    hasCorrections: false,
    correctionNote: '',
    description:
      'Modern product catalogue template with clean editorial grids, pricing callouts, and interactive showcase spreads.',
    accentColor: '#EC5137',
    thumbnailUrl: '',
    createdAt: '2026-11-14T10:00:00.000Z',
    updatedAt: '2026-11-14T10:00:00.000Z',
    createdLabel: '14 Nov 2026',
    updatedLabel: '14 Nov 2026',
  },
  {
    id: 'tpl-2',
    templateCode: 'FB-BK-002',
    title: 'Product Catalogue 2026',
    category: 'Product Catalogue',
    pages: 24,
    status: 'Draft',
    hasCorrections: false,
    correctionNote: '',
    description:
      'Draft seasonal product catalogue layout designed for retail and e-commerce product launches.',
    accentColor: '#EC5137',
    thumbnailUrl: '',
    createdAt: '2026-11-14T09:30:00.000Z',
    updatedAt: '2026-11-14T09:30:00.000Z',
    createdLabel: '14 Nov 2026',
    updatedLabel: '14 Nov 2026',
  },
  {
    id: 'tpl-3',
    templateCode: 'FB-BK-003',
    title: 'Product Catalogue 2026',
    category: 'Product Catalogue',
    pages: 24,
    status: 'Under Review',
    hasCorrections: true,
    correctionNote: 'Please increase contrast on page 4 pricing cards and align footer margins.',
    description:
      'Interactive showcase catalogue with multi-column specs and call-to-action badges.',
    accentColor: '#EC5137',
    thumbnailUrl: '',
    createdAt: '2026-11-14T09:00:00.000Z',
    updatedAt: '2026-11-14T09:00:00.000Z',
    createdLabel: '14 Nov 2026',
    updatedLabel: '14 Nov 2026',
  },
  {
    id: 'tpl-4',
    templateCode: 'FB-BK-004',
    title: 'Product Catalogue 2026',
    category: 'Product Catalogue',
    pages: 24,
    status: 'Draft',
    hasCorrections: false,
    correctionNote: '',
    description:
      'Minimalist product lookbook template with full-bleed photography slots.',
    accentColor: '#EC5137',
    thumbnailUrl: '',
    createdAt: '2026-11-14T08:30:00.000Z',
    updatedAt: '2026-11-14T08:30:00.000Z',
    createdLabel: '14 Nov 2026',
    updatedLabel: '14 Nov 2026',
  },
  {
    id: 'tpl-5',
    templateCode: 'FB-BK-005',
    title: 'Corporate Annual Report',
    category: 'Business',
    pages: 32,
    status: 'Approved',
    hasCorrections: false,
    correctionNote: '',
    description:
      'Executive annual report layout featuring KPI dashboards, financial highlights, and leadership pages.',
    accentColor: '#2563EB',
    thumbnailUrl: '',
    createdAt: '2026-11-10T11:15:00.000Z',
    updatedAt: '2026-11-12T15:20:00.000Z',
    createdLabel: '10 Nov 2026',
    updatedLabel: '12 Nov 2026',
    approvedLabel: '13 Nov 2026',
    downloads: 142,
  },
  {
    id: 'tpl-6',
    templateCode: 'FB-BK-006',
    title: 'Creative Studio Portfolio',
    category: 'Portfolio',
    pages: 18,
    status: 'Approved',
    hasCorrections: false,
    correctionNote: '',
    description:
      'Bold agency portfolio flipbook with case study spreads and visual galleries.',
    accentColor: '#0F766E',
    thumbnailUrl: '',
    createdAt: '2026-11-05T14:00:00.000Z',
    updatedAt: '2026-11-08T16:10:00.000Z',
    createdLabel: '05 Nov 2026',
    updatedLabel: '08 Nov 2026',
    approvedLabel: '09 Nov 2026',
    downloads: 98,
  },
];

const formatDisplayDate = (date = new Date()) => {
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const DesignerTemplatesContext = createContext(null);

export const useDesignerTemplates = () => {
  const ctx = useContext(DesignerTemplatesContext);
  if (!ctx) {
    throw new Error('useDesignerTemplates must be used within DesignerTemplatesProvider');
  }
  return ctx;
};

/**
 * Provides stateful CRUD operations for Designer templates with localStorage persistence.
 */
export function DesignerTemplatesProvider({ children }) {
  const [templates, setTemplates] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage read errors and fall back to seed data
    }
    return INITIAL_DESIGNER_TEMPLATES;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(templates));
    } catch {
      // Ignore quota errors
    }
  }, [templates]);

  const generateNextCode = (list) => {
    const maxNum = list.reduce((max, item) => {
      const m = String(item.templateCode || '').match(/(\d+)$/);
      return m ? Math.max(max, parseInt(m[1], 10)) : max;
    }, 0);
    return `TP-FB-${String(maxNum + 1).padStart(3, '0')}`;
  };

  const nextTemplateCode = generateNextCode(templates);

  const generateBookVId = () =>
    Array.from({ length: 8 }, () =>
      Math.floor(Math.random() * 256)
        .toString(16)
        .padStart(2, '0')
    ).join('');

  const createTemplate = (payload) => {
    const now = new Date();
    const label = formatDisplayDate(now);
    const nextCode = payload.templateCode?.trim() || generateNextCode(templates);
    const bookVId = payload.bookVId || generateBookVId();

    const createdItem = {
      id: `tpl-${Date.now()}`,
      bookVId,
      templateCode: nextCode,
      title: payload.title.trim(),
      category: payload.category || 'Product Based',
      pages: Number(payload.pages) || 20,
      pageSize: payload.pageSize || 'A4 (210 × 297 mm)',
      orientation: payload.orientation || 'Portrait',
      status: payload.status || 'Draft',
      hasCorrections: false,
      correctionNote: '',
      description: payload.description?.trim() || '',
      accentColor: payload.accentColor || '#EC5137',
      thumbnailUrl: payload.thumbnailUrl || '',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      createdLabel: label,
      updatedLabel: label,
      downloads: 0,
    };

    setTemplates((prev) => [createdItem, ...prev]);
    return createdItem;
  };

  const updateTemplate = (id, updates) => {
    const now = new Date();
    const label = formatDisplayDate(now);
    setTemplates((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              ...updates,
              updatedAt: now.toISOString(),
              updatedLabel: label,
            }
          : item
      )
    );
  };

  const duplicateTemplate = (id) => {
    const now = new Date();
    const label = formatDisplayDate(now);
    setTemplates((prev) => {
      const source = prev.find((t) => t.id === id);
      if (!source) return prev;
      const copy = {
        ...source,
        id: `tpl-${Date.now()}`,
        templateCode: generateNextCode(prev),
        title: `${source.title} (Copy)`,
        status: 'Draft',
        hasCorrections: false,
        correctionNote: '',
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        createdLabel: label,
        updatedLabel: label,
        downloads: 0,
      };
      return [copy, ...prev];
    });
  };

  const deleteTemplate = (id) => {
    setTemplates((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <DesignerTemplatesContext.Provider
      value={{
        templates,
        nextTemplateCode,
        createTemplate,
        updateTemplate,
        duplicateTemplate,
        deleteTemplate,
      }}
    >
      {children}
    </DesignerTemplatesContext.Provider>
  );
}
