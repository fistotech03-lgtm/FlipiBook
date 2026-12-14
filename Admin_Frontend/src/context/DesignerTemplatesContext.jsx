import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAdmin } from './AdminContext';
import {
  getDesignerTemplates,
  createDesignerTemplate,
  updateDesignerTemplate,
  duplicateDesignerTemplate,
  deleteDesignerTemplate,
  submitDesignerTemplate,
  sendDesignerTemplateToCorrection,
  approveDesignerTemplate,
  adminApproveDesignerTemplate,
  rejectDesignerTemplate,
} from '../services/api/designerApi';

const DesignerTemplatesContext =
  globalThis.__DESIGNER_TEMPLATES_CONTEXT__ || createContext(null);
globalThis.__DESIGNER_TEMPLATES_CONTEXT__ = DesignerTemplatesContext;

export const useDesignerTemplates = () => {
  const ctx = useContext(DesignerTemplatesContext);
  if (!ctx) {
    throw new Error('useDesignerTemplates must be used within DesignerTemplatesProvider');
  }
  return ctx;
};

const computeNextCode = (list) => {
  const maxNum = list.reduce((max, item) => {
    const m = String(item?.templateCode || '').trim().match(/^DESIG-TP(\d+)$/i);
    return m ? Math.max(max, parseInt(m[1], 10)) : max;
  }, 0);
  return `DESIG-TP${String(maxNum + 1).padStart(2, '0')}`;
};

const mergeUpdatedTemplate = (prev, updated) => {
  if (!updated) return prev;
  return prev.map((item) =>
    item.id === updated.id || item.bookVId === updated.bookVId ? updated : item
  );
};

/**
 * Provides stateful CRUD and review workflow operations for Designer templates
 * backed by `/api/admin/designer/*`.
 */
export function DesignerTemplatesProvider({ children }) {
  const { adminUser, isValidatingSession, hasPermission } = useAdmin();
  const [templates, setTemplates] = useState([]);
  const [nextTemplateCode, setNextTemplateCode] = useState('DESIG-TP01');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const canAccessDesigner = Boolean(
    adminUser &&
      (adminUser.isSuperAdmin ||
        hasPermission('Designer') ||
        hasPermission('Template Management'))
  );

  const refreshTemplates = useCallback(
    async (params = {}) => {
      if (!adminUser || !canAccessDesigner) {
        setTemplates([]);
        setNextTemplateCode('DESIG-TP01');
        setError(null);
        return [];
      }

      setIsLoading(true);
      setError(null);
      try {
        const res = await getDesignerTemplates(params);
        const list = Array.isArray(res?.templates) ? res.templates : [];
        setTemplates(list);
        setNextTemplateCode(res?.nextTemplateCode || computeNextCode(list));
        return list;
      } catch (err) {
        const message =
          err?.response?.data?.message || err?.message || 'Failed to load designer templates.';
        setError(message);
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    [adminUser, canAccessDesigner]
  );

  useEffect(() => {
    if (isValidatingSession) return;
    if (!adminUser || !canAccessDesigner) {
      setTemplates([]);
      setNextTemplateCode('DESIG-TP01');
      setError(null);
      return;
    }
    refreshTemplates();
  }, [isValidatingSession, adminUser, canAccessDesigner, refreshTemplates]);

  const createTemplate = async (payload) => {
    const res = await createDesignerTemplate(payload);
    const created = res?.template;
    if (created) {
      setTemplates((prev) => {
        const next = [created, ...prev];
        setNextTemplateCode(computeNextCode(next));
        return next;
      });
    }
    return created;
  };

  const updateTemplate = async (idOrVId, updates) => {
    const res = await updateDesignerTemplate(idOrVId, updates);
    const updated = res?.template;
    if (updated) {
      setTemplates((prev) => mergeUpdatedTemplate(prev, updated));
    }
    return updated;
  };

  const duplicateTemplate = async (idOrVId) => {
    const res = await duplicateDesignerTemplate(idOrVId);
    const copy = res?.template;
    if (copy) {
      setTemplates((prev) => {
        const next = [copy, ...prev];
        setNextTemplateCode(computeNextCode(next));
        return next;
      });
    }
    return copy;
  };

  const deleteTemplate = async (idOrVId) => {
    await deleteDesignerTemplate(idOrVId);
    setTemplates((prev) =>
      prev.filter((item) => item.id !== idOrVId && item.bookVId !== idOrVId)
    );
  };

  const submitTemplate = async (idOrVId, payload = {}) => {
    const res = await submitDesignerTemplate(idOrVId, payload);
    const updated = res?.template;
    if (updated) {
      setTemplates((prev) => mergeUpdatedTemplate(prev, updated));
    }
    return updated;
  };

  const sendToCorrection = async (idOrVId, payloadOrNote = '') => {
    const res = await sendDesignerTemplateToCorrection(idOrVId, payloadOrNote);
    const updated = res?.template;
    if (updated) {
      setTemplates((prev) => mergeUpdatedTemplate(prev, updated));
    }
    return updated;
  };

  const approveTemplate = async (idOrVId) => {
    const res = await approveDesignerTemplate(idOrVId);
    const updated = res?.template;
    if (updated) {
      setTemplates((prev) => mergeUpdatedTemplate(prev, updated));
    }
    return updated;
  };

  const adminApproveTemplate = async (idOrVId) => {
    const res = await adminApproveDesignerTemplate(idOrVId);
    const updated = res?.template;
    if (updated) {
      setTemplates((prev) => mergeUpdatedTemplate(prev, updated));
    }
    return updated;
  };

  const rejectTemplate = async (idOrVId, reason = '') => {
    const res = await rejectDesignerTemplate(idOrVId, reason);
    const updated = res?.template;
    if (updated) {
      setTemplates((prev) => mergeUpdatedTemplate(prev, updated));
    }
    return updated;
  };

  return (
    <DesignerTemplatesContext.Provider
      value={{
        templates,
        nextTemplateCode,
        isLoading,
        error,
        refreshTemplates,
        createTemplate,
        updateTemplate,
        duplicateTemplate,
        deleteTemplate,
        submitTemplate,
        sendToCorrection,
        approveTemplate,
        adminApproveTemplate,
        rejectTemplate,
      }}
    >
      {children}
    </DesignerTemplatesContext.Provider>
  );
}
