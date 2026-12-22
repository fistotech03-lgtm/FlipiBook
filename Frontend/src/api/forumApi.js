// Frontend/src/api/forumApi.js
import { apiFetch } from '../utils/auth/tokenRefreshCoordinator';

export const getBackendUrl = () => {
  const envUrl = (import.meta.env.VITE_BACKEND_URL || '').trim().replace(/\/+$/, '');
  if (!envUrl || envUrl.includes('localhost:5000') || envUrl.includes('127.0.0.1:5000')) {
    return '';
  }
  return envUrl;
};

export const getAuthHeaders = (userOrEmail) => {
  const headers = { 'Content-Type': 'application/json' };
  const email = typeof userOrEmail === 'string'
    ? userOrEmail
    : (userOrEmail?.email || userOrEmail?.emailId || '');
  if (email) {
    headers['x-user-email'] = email;
  }
  return headers;
};

/**
 * Fetch all discussions with query filters
 */
export const fetchForumPosts = async (params = {}) => {
  const query = new URLSearchParams();
  if (params.area) query.append('area', params.area);
  if (params.moduleId && params.moduleId !== 'all') query.append('moduleId', params.moduleId);
  if (params.status && params.status !== 'all') query.append('status', params.status);
  if (params.postType && params.postType !== 'all') query.append('postType', params.postType);
  if (params.search) query.append('search', params.search);
  if (params.sort) query.append('sort', params.sort);
  if (params.userEmail) query.append('userEmail', params.userEmail);

  const res = await fetch(`${getBackendUrl()}/api/forum?${query.toString()}`, {
    headers: getAuthHeaders(params.userEmail),
    credentials: 'include'
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to fetch discussions');
  return data;
};

/**
 * Fetch a single discussion by ID
 */
export const fetchPostById = async (id, userOrEmail, options = {}) => {
  const query = new URLSearchParams();
  if (options?.poll) query.append('poll', '1');
  const qs = query.toString();
  const res = await fetch(`${getBackendUrl()}/api/forum/${id}${qs ? `?${qs}` : ''}`, {
    headers: getAuthHeaders(userOrEmail),
    credentials: 'include'
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to fetch discussion post');
  return data.post;
};

/**
 * Create a new discussion post
 */
export const createPostApi = async (postData) => {
  const userEmail = postData?.author?.email || postData?.userEmail || '';
  const res = await apiFetch(`${getBackendUrl()}/api/forum`, {
    method: 'POST',
    headers: getAuthHeaders(userEmail),
    credentials: 'include',
    body: JSON.stringify(postData)
  }, { backendUrl: getBackendUrl() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to create discussion');
  return data.post;
};

/**
 * Toggle "I have this question too" vote
 */
export const toggleVoteApi = async (postId, user) => {
  const userEmail = typeof user === 'string' ? user : (user?.email || user?.emailId || '');
  const res = await apiFetch(`${getBackendUrl()}/api/forum/${postId}/vote`, {
    method: 'POST',
    headers: getAuthHeaders(userEmail),
    credentials: 'include',
    body: JSON.stringify({ user, userEmail })
  }, { backendUrl: getBackendUrl() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to toggle vote');
  return data;
};

/**
 * Toggle Save / Bookmark on a discussion post
 */
export const toggleSaveApi = async (postId, user) => {
  const userEmail = typeof user === 'string' ? user : (user?.email || user?.emailId || '');
  const res = await apiFetch(`${getBackendUrl()}/api/forum/${postId}/save`, {
    method: 'POST',
    headers: getAuthHeaders(userEmail),
    credentials: 'include',
    body: JSON.stringify({ user, userEmail })
  }, { backendUrl: getBackendUrl() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to save discussion');
  return data;
};

/**
 * Add community user comment
 */
export const addCommentApi = async (postId, { content, author }) => {
  const userEmail = author?.email || '';
  const res = await apiFetch(`${getBackendUrl()}/api/forum/${postId}/comments`, {
    method: 'POST',
    headers: getAuthHeaders(userEmail),
    credentials: 'include',
    body: JSON.stringify({ content, author })
  }, { backendUrl: getBackendUrl() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to post comment');
  return data;
};

/**
 * Add author follow-up question
 */
export const addFollowUpApi = async (postId, { question, author }) => {
  const userEmail = author?.email || '';
  const res = await apiFetch(`${getBackendUrl()}/api/forum/${postId}/follow-up`, {
    method: 'POST',
    headers: getAuthHeaders(userEmail),
    credentials: 'include',
    body: JSON.stringify({ question, author })
  }, { backendUrl: getBackendUrl() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to submit follow-up');
  return data;
};

/**
 * Submit official admin reply & update status
 */
export const addAdminReplyApi = async (postId, { content, status, author }) => {
  const userEmail = author?.email || '';
  const res = await apiFetch(`${getBackendUrl()}/api/forum/${postId}/admin-reply`, {
    method: 'POST',
    headers: getAuthHeaders(userEmail),
    credentials: 'include',
    body: JSON.stringify({ content, status, author })
  }, { backendUrl: getBackendUrl() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to publish official reply');
  return data;
};

/**
 * Reply directly to author follow-up (Admin)
 */
export const replyToFollowUpApi = async (postId, followUpId, { content, author }) => {
  const userEmail = author?.email || '';
  const res = await apiFetch(`${getBackendUrl()}/api/forum/${postId}/follow-up/${followUpId}/admin-reply`, {
    method: 'POST',
    headers: getAuthHeaders(userEmail),
    credentials: 'include',
    body: JSON.stringify({ content, author })
  }, { backendUrl: getBackendUrl() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to submit reply to follow-up');
  return data;
};

/**
 * Update post lifecycle status (Admin)
 */
export const updateStatusApi = async (postId, status, userEmail) => {
  const res = await apiFetch(`${getBackendUrl()}/api/forum/${postId}/status`, {
    method: 'PATCH',
    headers: getAuthHeaders(userEmail),
    credentials: 'include',
    body: JSON.stringify({ status, userEmail })
  }, { backendUrl: getBackendUrl() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to update status');
  return data;
};

/**
 * Delete a post (Admin or Author)
 */
export const deletePostApi = async (postId, userEmail) => {
  const res = await apiFetch(`${getBackendUrl()}/api/forum/${postId}?userEmail=${encodeURIComponent(userEmail || '')}`, {
    method: 'DELETE',
    headers: getAuthHeaders(userEmail),
    credentials: 'include'
  }, { backendUrl: getBackendUrl() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to delete post');
  return data;
};

export const forumApi = {
  fetchForumPosts,
  fetchPostById,
  createPost: createPostApi,
  toggleVote: toggleVoteApi,
  toggleSave: toggleSaveApi,
  addComment: addCommentApi,
  addFollowUp: addFollowUpApi,
  addAdminReply: addAdminReplyApi,
  replyToFollowUp: replyToFollowUpApi,
  updateStatus: updateStatusApi,
  deletePost: deletePostApi
};

export default forumApi;
