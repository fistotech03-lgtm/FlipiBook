import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAdmin } from './AdminContext';
import {
  getDesignerFolders,
  createDesignerFolder,
  renameDesignerFolder,
  deleteDesignerFolder,
  moveDesignerTemplate,
  getDesignerTemplates,
  createDesignerTemplate,
  updateDesignerTemplate,
  duplicateDesignerTemplate,
  deleteDesignerTemplate,
  submitDesignerTemplate,
  revokeDesignerTemplateSubmission,
  sendDesignerTemplateToCorrection,
  approveDesignerTemplate,
  publishDesignerTemplate,
  reopenDesignerTemplateForCorrection,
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
  const [folders, setFolders] = useState([]);
  const [activeTemplateType, setActiveTemplateType] = useState('book'); // 'book' | 'popup'
  const [activeFolderId, setActiveFolderId] = useState(null); // null = All Templates, 'recent' = Recent, or folderId
  const [nextTemplateCode, setNextTemplateCode] = useState('DESIG-TP01');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const latestReqIdRef = React.useRef(0);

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

      const reqId = ++latestReqIdRef.current;
      const isMgmtRoute =
        typeof window !== 'undefined' &&
        window.location.pathname.startsWith('/templates');
      const effectiveScope = params?.scope || (isMgmtRoute ? 'management' : undefined);

      setIsLoading(true);
      setError(null);
      try {
        const templatesPromise = getDesignerTemplates({
          mineOnly: effectiveScope === 'management' ? 'false' : 'true',
          ...params,
          ...(effectiveScope ? { scope: effectiveScope } : {}),
        });
        const foldersPromise =
          effectiveScope === 'management'
            ? Promise.resolve(null)
            : getDesignerFolders().catch(() => ({ folders: [] }));

        const [res, folderRes] = await Promise.all([templatesPromise, foldersPromise]);
        if (reqId !== latestReqIdRef.current) return [];
        const list = Array.isArray(res?.templates) ? res.templates : [];
        setTemplates(list);
        if (folderRes) {
          setFolders(Array.isArray(folderRes?.folders) ? folderRes.folders : []);
        }
        setNextTemplateCode(res?.nextTemplateCode || computeNextCode(list));
        return list;
      } catch (err) {
        const message =
          err?.response?.data?.message || err?.message || 'Failed to load designer templates.';
        setError(message);
        return [];
      } finally {
        if (reqId === latestReqIdRef.current) {
          setIsLoading(false);
        }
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
    const isMgmtRoute =
      typeof window !== 'undefined' &&
      window.location.pathname.startsWith('/templates');
    refreshTemplates(isMgmtRoute ? { scope: 'management' } : {});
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

  const revokeSubmitTemplate = async (idOrVId) => {
    const res = await revokeDesignerTemplateSubmission(idOrVId);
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

  const togglePublishTemplate = async (idOrVId, isPublished) => {
    const res = await publishDesignerTemplate(idOrVId, isPublished);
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

  const reopenForCorrection = async (idOrVId) => {
    const res = await reopenDesignerTemplateForCorrection(idOrVId);
    const updated = res?.template;
    if (updated) {
      setTemplates((prev) => mergeUpdatedTemplate(prev, updated));
    }
    return updated;
  };

  const createFolder = async (name, templateType = activeTemplateType) => {
    const res = await createDesignerFolder(name, templateType);
    if (res?.folder) {
      setFolders((prev) => [...prev, res.folder]);
    }
    return res?.folder;
  };

  const renameFolder = async (folderId, name) => {
    const res = await renameDesignerFolder(folderId, name);
    if (res?.folder) {
      setFolders((prev) => prev.map((f) => (f.id === folderId ? res.folder : f)));
      setTemplates((prev) =>
        prev.map((t) => (t.folderId === folderId ? { ...t, folderName: res.folder.name } : t))
      );
    }
    return res?.folder;
  };

  const deleteFolder = async (folderId) => {
    await deleteDesignerFolder(folderId);
    setFolders((prev) => prev.filter((f) => f.id !== folderId));
    setTemplates((prev) => prev.filter((t) => t.folderId !== folderId));
  };

  const moveTemplateToFolder = async (idOrVId, folderId) => {
    const res = await moveDesignerTemplate(idOrVId, folderId);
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
        folders,
        activeTemplateType,
        setActiveTemplateType,
        activeFolderId,
        setActiveFolderId,
        nextTemplateCode,
        isLoading,
        error,
        refreshTemplates,
        createFolder,
        renameFolder,
        deleteFolder,
        moveTemplateToFolder,
        createTemplate,
        updateTemplate,
        duplicateTemplate,
        deleteTemplate,
        submitTemplate,
        revokeSubmitTemplate,
        sendToCorrection,
        reopenForCorrection,
        approveTemplate,
        togglePublishTemplate,
        adminApproveTemplate,
        rejectTemplate,
      }}
    >
      {children}
    </DesignerTemplatesContext.Provider>
  );
}
