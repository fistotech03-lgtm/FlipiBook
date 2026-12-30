import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAdmin } from './AdminContext';
import {
  getDesignerFolders,
  createDesignerFolder,
  renameDesignerFolder,
  deleteDesignerFolder,
  moveDesignerTemplate,
  getDesignerTemplates,
  getDesignerTemplate,
  getDesignerTemplateSummary,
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
import { subscribeAdminLive } from '../services/adminLive';
import { validateInteractions } from '../editor/components/PageEditor/Interaction/interactionValidation';
import { isSubmittedTemplate } from '../utils/templateStatus';
import { applyTemplateToList, mergeTemplateList, pickNewer } from '../utils/templateLive';

const LIVE_GROUP_MS = 150;
const LIVE_MAX_SINGLE_LOADS = 5;
const NO_TEMPLATES = [];

// Template Management shows everyone's submitted templates, every other page only your own
const getListScope = (pathname) => (pathname.startsWith('/templates') ? 'management' : 'mine');

const isSamePerson = (a, b) => Boolean(a) && String(a).toLowerCase() === String(b || '').toLowerCase();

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
    item.id === updated.id || item.bookVId === updated.bookVId ? pickNewer(item, updated) : item
  );
};

/**
 * Provides stateful CRUD and review workflow operations for Designer templates
 * backed by `/api/admin/designer/*`.
 */
export function DesignerTemplatesProvider({ children }) {
  const { adminUser, isValidatingSession, hasPermission } = useAdmin();
  const routeScope = getListScope(useLocation().pathname);
  const [loadedTemplates, setTemplates] = useState(NO_TEMPLATES);
  const [listScope, setListScope] = useState(null); // which list `loadedTemplates` is
  const [folders, setFolders] = useState([]);
  const [activeTemplateType, setActiveTemplateType] = useState('book'); // 'book' | 'popup'
  const [activeFolderId, setActiveFolderId] = useState(null); // null = All Templates, 'recent' = Recent, or folderId
  const [nextTemplateCode, setNextTemplateCode] = useState('DESIG-TP01');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const latestReqIdRef = React.useRef(0);
  const inFlightRef = React.useRef(null); // { scope, promise } of the running list request
  const listScopeRef = React.useRef(null);
  listScopeRef.current = listScope;
  const deletedIdsRef = React.useRef(new Set());

  const canAccessDesigner = Boolean(
    adminUser &&
    (adminUser.isSuperAdmin ||
      hasPermission('Designer') ||
      hasPermission('Template Management'))
  );

  // Never show one page the list that was loaded for the other
  const isOtherList = listScope !== routeScope;
  const templates = isOtherList ? NO_TEMPLATES : loadedTemplates;

  const refreshTemplates = useCallback(
    // shareInFlight: for page loads, where provider and page ask for the same list at the same moment.
    // Refreshes after a change must not use it (the running request may predate the change).
    // silent: live refresh behind an existing list, without loading state or error message.
    async (params = {}, { shareInFlight = false, silent = false } = {}) => {
      if (!adminUser || !canAccessDesigner) {
        setTemplates([]);
        setNextTemplateCode('DESIG-TP01');
        setError(null);
        return [];
      }

      const effectiveScope = params?.scope || getListScope(window.location.pathname);

      if (shareInFlight && inFlightRef.current && inFlightRef.current.scope === effectiveScope) {
        return inFlightRef.current.promise;
      }

      const reqId = ++latestReqIdRef.current;
      const load = async () => {
        if (!silent) setIsLoading(true);
        setError(null);
        // Folders fill the sidebar on their own: the table does not wait for them
        if (effectiveScope !== 'management') {
          getDesignerFolders()
            .catch(() => ({ folders: [] }))
            .then((folderRes) => {
              if (reqId !== latestReqIdRef.current) return;
              setFolders(Array.isArray(folderRes?.folders) ? folderRes.folders : []);
            });
        }
        try {
          const res = await getDesignerTemplates({
            mineOnly: effectiveScope === 'management' ? 'false' : 'true',
            ...params,
            ...(effectiveScope === 'management' ? { scope: effectiveScope } : { scope: undefined }),
          });
          if (reqId !== latestReqIdRef.current) return [];
          const list = Array.isArray(res?.templates) ? res.templates : [];
          setListScope(effectiveScope);
          setTemplates((prev) => mergeTemplateList(prev, list, deletedIdsRef.current));
          setNextTemplateCode(res?.nextTemplateCode || computeNextCode(list));
          return list;
        } catch (err) {
          if (reqId !== latestReqIdRef.current) return [];
          const message =
            err?.response?.data?.message || err?.message || 'Failed to load designer templates.';
          if (!silent) {
            setError(message);
            if (listScopeRef.current !== effectiveScope) {
              setTemplates([]);
              setListScope(effectiveScope);
            }
          }
          return [];
        } finally {
          if (reqId === latestReqIdRef.current) {
            inFlightRef.current = null;
            setIsLoading(false);
          }
        }
      };

      const promise = load();
      inFlightRef.current = { scope: effectiveScope, promise };
      return promise;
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
    refreshTemplates({ scope: routeScope }, { shareInFlight: true });
  }, [isValidatingSession, adminUser, canAccessDesigner, refreshTemplates, routeScope]);

  // Live updates: only the changed row is loaded, the rest of the table stays as it is
  useEffect(() => {
    if (!adminUser || !canAccessDesigner) return undefined;
    const pendingIds = new Set();
    let timer = null;
    let isStale = false;
    let stopped = false;

    const belongsToList = (template) => {
      if (listScopeRef.current === 'management') {
        return isSubmittedTemplate(template);
      }
      const owner = template.createdBy;
      return (
        isSamePerson(adminUser.userId, owner?.userId) || isSamePerson(adminUser.email, owner?.email)
      );
    };

    const loadOne = async (id) => {
      try {
        const template = await getDesignerTemplateSummary(id);
        if (stopped || !template || deletedIdsRef.current.has(template.id)) return;
        setTemplates((prev) =>
          applyTemplateToList(prev, template, { belongs: belongsToList(template) })
        );
      } catch (err) {
        // Taken back by the designer or deleted: not visible for this person any more
        if (!stopped && [403, 404].includes(err?.response?.status)) {
          setTemplates((prev) => prev.filter((t) => t.id !== id));
        }
      }
    };

    const flush = async () => {
      // A list request that is still running could be older than this change: let it finish first
      await inFlightRef.current?.promise;
      if (stopped) return;
      const ids = [...pendingIds];
      pendingIds.clear();
      if (ids.length > LIVE_MAX_SINGLE_LOADS) refreshTemplates({}, { silent: true });
      else ids.forEach(loadOne);
    };

    const unsubscribe = subscribeAdminLive((message) => {
      if (message.resource === 'designer_template' && message.action === 'delete') {
        const ids = message.deletedIds || [message.templateId];
        ids.forEach((id) => deletedIdsRef.current.add(id));
        setTemplates((prev) => prev.filter((t) => !deletedIdsRef.current.has(t.id)));
      } else if (document.visibilityState !== 'visible') {
        if (message.resource !== 'admin_notifications') isStale = true;
      } else if (message.resource === 'designer_template') {
        pendingIds.add(message.templateId);
        clearTimeout(timer);
        timer = setTimeout(flush, LIVE_GROUP_MS);
      } else if (message.resource === 'resync') {
        refreshTemplates({}, { silent: true, shareInFlight: true });
      }
    });

    const handleVisible = () => {
      if (!isStale || document.visibilityState !== 'visible') return;
      isStale = false;
      refreshTemplates({}, { silent: true });
    };
    document.addEventListener('visibilitychange', handleVisible);

    return () => {
      stopped = true;
      clearTimeout(timer);
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisible);
    };
  }, [adminUser, canAccessDesigner, refreshTemplates]);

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

  // Drafts can be saved with unfinished links, so check them here for submits outside the editor
  const submitTemplate = async (idOrVId, payload = {}, { linksChecked = false } = {}) => {
    if (!linksChecked) {
      const saved = await getDesignerTemplate(idOrVId);
      const check = validateInteractions(saved?.template?.pagesData, -1);
      if (!check.isValid) {
        const message = `${check.message} before you submit.`;
        throw Object.assign(new Error(message), { response: { data: { message } } });
      }
    }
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

  const approveTemplate = async (idOrVId, expectedVersion) => {
    const res = await approveDesignerTemplate(idOrVId, expectedVersion);
    const updated = res?.template;
    if (updated) {
      setTemplates((prev) => mergeUpdatedTemplate(prev, updated));
    }
    return updated;
  };

  const togglePublishTemplate = async (idOrVId, isPublished, expectedVersion) => {
    const res = await publishDesignerTemplate(idOrVId, isPublished, expectedVersion);
    const updated = res?.template;
    if (updated) {
      setTemplates((prev) => mergeUpdatedTemplate(prev, updated));
    }
    return updated;
  };

  const adminApproveTemplate = async (idOrVId, expectedVersion) => {
    const res = await adminApproveDesignerTemplate(idOrVId, expectedVersion);
    const updated = res?.template;
    if (updated) {
      setTemplates((prev) => mergeUpdatedTemplate(prev, updated));
    }
    return updated;
  };

  const rejectTemplate = async (idOrVId, reason = '', expectedVersion) => {
    const res = await rejectDesignerTemplate(idOrVId, reason, expectedVersion);
    const updated = res?.template;
    if (updated) {
      setTemplates((prev) => mergeUpdatedTemplate(prev, updated));
    }
    return updated;
  };

  const reopenForCorrection = async (idOrVId, expectedVersion) => {
    const res = await reopenDesignerTemplateForCorrection(idOrVId, expectedVersion);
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
        isLoading: isLoading || (canAccessDesigner && isOtherList),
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
