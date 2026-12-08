import React, { createContext, useContext, useState, useEffect } from 'react';

const STORAGE_KEY = 'flipibook_designer_templates_v2';
const LEGACY_STORAGE_KEY = 'flipibook_designer_templates_v1';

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
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage read errors and start empty
    }
    return [];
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
