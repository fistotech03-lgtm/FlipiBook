import {
  getDesignerTemplate,
  saveDesignerTemplatePages,
  getDesignerTemplateSummary,
  updateDesignerCorrectionStatus,
  uploadDesignerTemplateAsset,
} from '../../services/api/designerApi';
import { resolveUploadsPath } from './assets/assetUtils';

export const isDesignerEditorRoute = () => {
  if (typeof window === 'undefined') return false;
  return (
    window.location.pathname.startsWith('/designer/editor') ||
    window.location.pathname.startsWith('/preview')
  );
};

export const resolveDesignerBookVId = (explicitVId = '') => {
  if (explicitVId && typeof explicitVId === 'string' && explicitVId.trim()) {
    return explicitVId.trim();
  }
  if (typeof window !== 'undefined') {
    const match = window.location.pathname.match(/\/designer\/editor\/[^/]+\/([^/?#]+)/);
    if (match?.[1]) return decodeURIComponent(match[1]);
    const searchVId = new URLSearchParams(window.location.search).get('v_id');
    if (searchVId) return searchVId;
  }
  return 'default';
};

export const fetchDesignerTemplateByVId = async (bookVId) => {
  const targetVId = resolveDesignerBookVId(bookVId);
  const res = await getDesignerTemplate(targetVId);
  return res?.template || null;
};

export const fetchDesignerTemplateSummary = (bookVId) =>
  getDesignerTemplateSummary(resolveDesignerBookVId(bookVId));

export const persistDesignerCorrectionStatus = async (bookVId, correctionId, status) => {
  const res = await updateDesignerCorrectionStatus(resolveDesignerBookVId(bookVId), correctionId, status);
  return { status: res?.correction?.status || status, version: Number(res?.version) || 0 };
};

export const persistDesignerTemplatePages = async (bookVId, payload) => {
  const targetVId = resolveDesignerBookVId(bookVId);
  return await saveDesignerTemplatePages(targetVId, payload);
};

export const uploadDesignerAsset = async (bookVId, file, assetType = '') => {
  const targetVId = resolveDesignerBookVId(bookVId);
  const res = await uploadDesignerTemplateAsset(targetVId, file, assetType);
  const rawUrl = res?.url || res?.file?.url || '';
  const resolvedUrl = rawUrl ? resolveUploadsPath(rawUrl) : '';
  return {
    success: Boolean(res?.success && rawUrl),
    url: resolvedUrl,
    rawUrl,
    serverUrl: resolvedUrl,
    storageUrl: resolvedUrl,
    filename: res?.file?.filename || '',
    file_v_id: res?.file?.filename || '',
  };
};
