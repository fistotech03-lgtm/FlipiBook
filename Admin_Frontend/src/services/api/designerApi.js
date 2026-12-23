import api from '../apiClient';

const BASE = '/api/admin/designer';

export const getDesignerFolders = async (type) => {
  const params = type ? { type } : undefined;
  const res = await api.get(`${BASE}/folders`, { params });
  return res.data;
};

export const createDesignerFolder = async (name, templateType = 'book') => {
  const res = await api.post(`${BASE}/folders`, { name, templateType });
  return res.data;
};

export const renameDesignerFolder = async (folderId, name) => {
  const res = await api.patch(`${BASE}/folders/${encodeURIComponent(folderId)}`, { name });
  return res.data;
};

export const deleteDesignerFolder = async (folderId) => {
  const res = await api.delete(`${BASE}/folders/${encodeURIComponent(folderId)}`);
  return res.data;
};

export const moveDesignerTemplate = async (idOrVId, folderId) => {
  const res = await api.post(`${BASE}/templates/${encodeURIComponent(idOrVId)}/move`, { folderId });
  return res.data;
};

export const getDesignerTemplates = async (params = {}) => {
  const res = await api.get(`${BASE}/templates`, { params });
  return res.data;
};

export const createDesignerTemplate = async (payload) => {
  const res = await api.post(`${BASE}/templates`, payload);
  return res.data;
};

export const getDesignerTemplate = async (idOrVId) => {
  const res = await api.get(`${BASE}/templates/${encodeURIComponent(idOrVId)}`);
  return res.data;
};

export const updateDesignerTemplate = async (idOrVId, payload) => {
  const res = await api.patch(`${BASE}/templates/${encodeURIComponent(idOrVId)}`, payload);
  return res.data;
};

export const duplicateDesignerTemplate = async (idOrVId) => {
  const res = await api.post(`${BASE}/templates/${encodeURIComponent(idOrVId)}/duplicate`);
  return res.data;
};

export const deleteDesignerTemplate = async (idOrVId) => {
  const res = await api.delete(`${BASE}/templates/${encodeURIComponent(idOrVId)}`);
  return res.data;
};

export const submitDesignerTemplate = async (idOrVId, payload = {}) => {
  const res = await api.post(`${BASE}/templates/${encodeURIComponent(idOrVId)}/submit`, payload);
  return res.data;
};

export const revokeDesignerTemplateSubmission = async (idOrVId) => {
  const res = await api.post(`${BASE}/templates/${encodeURIComponent(idOrVId)}/revoke-submit`);
  return res.data;
};

export const sendDesignerTemplateToCorrection = async (idOrVId, payloadOrNote = '') => {
  const body =
    typeof payloadOrNote === 'object' && payloadOrNote !== null
      ? {
          correctionNote: payloadOrNote.correctionNote || '',
          corrections: Array.isArray(payloadOrNote.corrections) ? payloadOrNote.corrections : undefined,
        }
      : { correctionNote: payloadOrNote };
  const res = await api.post(`${BASE}/templates/${encodeURIComponent(idOrVId)}/correction`, body);
  return res.data;
};

export const approveDesignerTemplate = async (idOrVId) => {
  const res = await api.post(`${BASE}/templates/${encodeURIComponent(idOrVId)}/approve`);
  return res.data;
};

export const publishDesignerTemplate = async (idOrVId, isPublished) => {
  const res = await api.patch(`${BASE}/templates/${encodeURIComponent(idOrVId)}/publish`, { isPublished });
  return res.data;
};

export const reopenDesignerTemplateForCorrection = async (idOrVId) => {
  const res = await api.post(`${BASE}/templates/${encodeURIComponent(idOrVId)}/reopen-correction`);
  return res.data;
};

export const adminApproveDesignerTemplate = async (idOrVId) => {
  const res = await api.post(`${BASE}/templates/${encodeURIComponent(idOrVId)}/admin-approve`);
  return res.data;
};

export const rejectDesignerTemplate = async (idOrVId, reason = '') => {
  const res = await api.post(`${BASE}/templates/${encodeURIComponent(idOrVId)}/reject`, { reason });
  return res.data;
};

export const saveDesignerTemplatePages = async (bookVId, payload) => {
  const res = await api.put(`${BASE}/templates/${encodeURIComponent(bookVId)}/pages`, payload);
  return res.data;
};

export const uploadDesignerTemplateAsset = async (bookVId, file, assetType = '') => {
  const formData = file instanceof FormData ? file : new FormData();
  if (!(file instanceof FormData)) {
    if (assetType) {
      formData.append('type', assetType);
    }
    formData.append('file', file);
  }
  const query = assetType ? `?type=${encodeURIComponent(assetType)}` : '';
  const res = await api.post(
    `${BASE}/templates/${encodeURIComponent(bookVId)}/assets${query}`,
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
    }
  );
  return res.data;
};

export const uploadCorrectionReferenceAsset = async (bookVId, file) => {
  const formData = file instanceof FormData ? file : new FormData();
  if (!(file instanceof FormData)) {
    formData.append('file', file);
  }
  const res = await api.post(
    `${BASE}/templates/${encodeURIComponent(bookVId)}/correction-references`,
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
    }
  );
  return res.data;
};
