import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { Loader2, Trash2 } from 'lucide-react';
import AdminHeaderActions from '../../components/AdminHeaderActions';
import AlertModal from '../../components/AlertModal';
import TurnBook from '../../components/TurnBook';
import { useAdmin } from '../../context/AdminContext';
import api from '../../services/apiClient';

const formatBytes = (bytes) => {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const formatDate = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export default function TemplateDetails() {
  const navigate = useNavigate();
  const { id } = useParams();
  const location = useLocation();
  const { showToast } = useAdmin();

  const initialRaw = location.state?.template?.raw || null;
  const templateData = location.state?.template;
  const [template, setTemplate] = useState(initialRaw);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const bookRef = useRef(null);

  const [selectedPlan, setSelectedPlan] = useState('Free Plan');
  const [templateNameInput, setTemplateNameInput] = useState(
    initialRaw?.name || templateData?.name || ''
  );
  const [categoryInput, setCategoryInput] = useState(
    initialRaw?.category || templateData?.category || ''
  );
  const [descriptionInput, setDescriptionInput] = useState(
    initialRaw?.description || ''
  );
  const [isPublished, setIsPublished] = useState(
    Boolean(initialRaw?.isPublished ?? templateData?.status === 'Published')
  );

  const syncFormFromTemplate = useCallback((t) => {
    if (!t) return;
    setTemplate(t);
    setTemplateNameInput(t.name || templateData?.name || '');
    setCategoryInput(t.category || templateData?.category || '');
    setDescriptionInput(t.description || '');
    setIsPublished(Boolean(t.isPublished));
    setCurrentPageIdx(0);
  }, [templateData]);

  useEffect(() => {
    let mounted = true;
    const loadTemplate = async () => {
      if (!id) return;
      try {
        setLoading(true);
        const res = await api.get(`/api/templates/${id}`);
        if (mounted && res.data?.success && res.data.template) {
          syncFormFromTemplate(res.data.template);
        }
      } catch {
        // Keep dummy/fallback data if API does not match or is unavailable
      } finally {
        if (mounted) setLoading(false);
      }
    };
    loadTemplate();
    return () => {
      mounted = false;
    };
  }, [id, syncFormFromTemplate]);

  const pageUrls = useMemo(() => {
    if (!template) return [];
    if (Array.isArray(template.pages) && template.pages.length > 0) {
      return template.pages
        .map((p) => (typeof p === 'string' ? p : p?.url))
        .filter(Boolean);
    }
    if (template.thumbnail) return [template.thumbnail];
    return [];
  }, [template]);

  const handleUpdatePublish = async (nextPublishState) => {
    const targetId = template?._id || template?.id || id;
    if (!targetId) return;
    try {
      setSaving(true);
      const res = await api.patch(`/api/templates/${targetId}/publish`, {
        isPublished: nextPublishState,
        name: templateNameInput.trim() || template?.name,
        category: categoryInput,
        description: descriptionInput.trim(),
      });
      if (res.data?.success && res.data.template) {
        syncFormFromTemplate(res.data.template);
        showToast(
          nextPublishState ? 'Template published to library' : 'Template unpublished (Draft)',
          'success'
        );
      }
    } catch (err) {
      showToast(err?.response?.data?.message || 'Failed to update template status', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePreferences = async () => {
    const targetId = template?._id || template?.id || id;
    if (!targetId) return;
    try {
      setSaving(true);
      const res = await api.patch(`/api/templates/${targetId}/publish`, {
        name: templateNameInput.trim() || template?.name,
        category: categoryInput,
        description: descriptionInput.trim(),
      });
      if (res.data?.success && res.data.template) {
        syncFormFromTemplate(res.data.template);
        showToast('Template preferences saved', 'success');
      }
    } catch (err) {
      showToast(err?.response?.data?.message || 'Failed to save preferences', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTemplate = async () => {
    const targetId = template?._id || template?.id || id;
    if (!targetId) return;
    try {
      setDeleting(true);
      const res = await api.delete(`/api/templates/${targetId}`);
      if (res.data?.success) {
        showToast('Book template deleted successfully', 'success');
        setDeleteConfirmOpen(false);
        navigate('/templates');
      }
    } catch (err) {
      showToast(err?.response?.data?.message || 'Failed to delete book template', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="w-full space-y-[1.1vw] font-sans pb-[3vw] text-slate-800 antialiased">
      {/* Top Navigation & Header Row */}
      <div className="flex items-center justify-between">
        {/* Left: Back Link & Breadcrumb */}
        <div className="flex items-center gap-[0.65vw] text-[0.76vw]">
          <button
            type="button"
            onClick={() => navigate('/templates')}
            className="flex items-center gap-[0.35vw] text-slate-700 hover:text-slate-950 font-medium transition cursor-pointer"
          >
            <svg
              className="w-[0.95vw] h-[0.95vw]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
            <span>Back to Template Management</span>
          </button>
          <span className="text-slate-300">|</span>
          <span className="text-slate-500 font-normal">{template?.slug || id || '—'}</span>
        </div>

        {/* Right Admin Header Actions (bell & avatar) */}
        <AdminHeaderActions />
      </div>

      {/* Main White Card Wrapper (matching LeadFormAnalytics card) */}
      <div className="bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-[1.4vw] space-y-[1.6vw]">
        {/* Title Header with Status Badge */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
              {template?.name || templateNameInput || '—'}
            </h1>
            <p className="text-[0.76vw] text-slate-500 font-normal mt-[0.15vw]">
              {template?.slug || id || '—'} • {template?.category || categoryInput || '—'} • Created {template?.createdAt ? formatDate(template.createdAt) : '—'}
            </p>
          </div>

          <span className="inline-block px-[0.8vw] py-[0.22vw] rounded-full text-[0.72vw] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/70">
            {isPublished ? 'Published' : 'Approved'}
          </span>
        </div>

        {/* Section 01: Template Preview */}
        <div>
          <div className="flex items-center gap-[0.45vw] mb-[0.85vw]">
            <span className="text-[0.72vw] font-semibold text-[#F05338] bg-orange-50 px-[0.45vw] py-[0.1vw] rounded-[0.3vw]">
              01
            </span>
            <h2 className="text-[0.95vw] font-semibold text-slate-900">
              Template Preview
            </h2>
          </div>

          {/* Interactive Flipbook Container */}
          <div className="w-full bg-[#EBEBEB] rounded-[0.85vw] p-[1.8vw] flex flex-col items-center justify-center border border-slate-200/80 relative overflow-hidden">
            {/* Book Display Container: Single View for 1 page, TurnBook for multi-page */}
            <div
              className={`relative flex items-center justify-center ${
                pageUrls.length === 1
                  ? 'h-[28vw] min-h-[300px] max-h-[460px]'
                  : pageUrls.length > 1
                  ? 'w-[86%] max-w-[49vw] aspect-[420/297] max-h-[60vh]'
                  : 'w-[75%] max-w-[50vw] aspect-[16/9]'
              }`}
              style={
                pageUrls.length === 1
                  ? { aspectRatio: `${template?.width || 210} / ${template?.height || 297}` }
                  : undefined
              }
            >
              {/* Prev Arrow (hidden for single page) */}
              {pageUrls.length !== 1 && (
                <button
                  type="button"
                  disabled={pageUrls.length > 1 && currentPageIdx <= 0}
                  onClick={() => {
                    if (pageUrls.length > 1) {
                      bookRef.current?.pageFlip()?.flipPrev();
                    }
                  }}
                  className={`absolute -left-[2.6vw] top-1/2 -translate-y-1/2 z-30 w-[2vw] h-[2vw] rounded-full flex items-center justify-center transition ${
                    pageUrls.length > 1 && currentPageIdx <= 0
                      ? 'text-gray-300 opacity-40 cursor-not-allowed'
                      : 'text-[#555555] hover:text-[#EC5137] hover:bg-black/5 cursor-pointer'
                  }`}
                >
                  <svg className="w-[1.2vw] h-[1.2vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                </button>
              )}

              {pageUrls.length === 1 ? (
                <div className="w-full h-full bg-white rounded-[0.4vw] shadow-[0_8px_30px_rgba(0,0,0,0.12)] border border-gray-200/70 flex items-center justify-center overflow-hidden">
                  <img
                    src={pageUrls[0]}
                    alt={`${template?.name || 'Template'} preview`}
                    className="w-full h-full object-contain select-none"
                  />
                </div>
              ) : pageUrls.length > 1 ? (
                <div className="w-full h-full flex items-center justify-center">
                  <TurnBook
                    key={`${template?._id || id}-${pageUrls.length}`}
                    ref={bookRef}
                    pages={pageUrls}
                    width={template?.width || 595}
                    height={template?.height || 842}
                    duration={900}
                    startPage={0}
                    singleBelow={640}
                    onFlip={({ data }) => setCurrentPageIdx(data)}
                    className="mx-auto"
                  />
                </div>
              ) : (
                <div className="w-full h-full bg-white rounded-[0.4vw] shadow-[0_8px_30px_rgba(0,0,0,0.08)] border border-gray-200/70 flex flex-col items-center justify-center text-slate-400 gap-[0.6vw]">
                  {loading ? (
                    <>
                      <Loader2 className="w-[1.8vw] h-[1.8vw] animate-spin text-[#F05338]" />
                      <span className="text-[0.8vw] font-medium">Loading template preview...</span>
                    </>
                  ) : (
                    <span className="text-[0.85vw] font-medium">No preview pages available</span>
                  )}
                </div>
              )}

              {/* Next Arrow (hidden for single page) */}
              {pageUrls.length !== 1 && (
                <button
                  type="button"
                  disabled={pageUrls.length > 1 && currentPageIdx >= pageUrls.length - 1}
                  onClick={() => {
                    if (pageUrls.length > 1) {
                      bookRef.current?.pageFlip()?.flipNext();
                    }
                  }}
                  className={`absolute -right-[2.6vw] top-1/2 -translate-y-1/2 z-30 w-[2vw] h-[2vw] rounded-full flex items-center justify-center transition ${
                    pageUrls.length > 1 && currentPageIdx >= pageUrls.length - 1
                      ? 'text-gray-300 opacity-40 cursor-not-allowed'
                      : 'text-[#555555] hover:text-[#EC5137] hover:bg-black/5 cursor-pointer'
                  }`}
                >
                  <svg className="w-[1.2vw] h-[1.2vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </button>
              )}
            </div>

            {/* Bottom Media / Flip Player Controls */}
            <div className="w-[65%] flex items-center justify-between gap-[1vw] mt-[1.2vw] pt-[0.4vw]">
              <button type="button" className="text-gray-500 hover:text-gray-800 transition cursor-pointer">
                <svg className="w-[0.9vw] h-[0.9vw] fill-current" viewBox="0 0 24 24">
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
              </button>

              <div className="flex-1 h-[3px] bg-gray-200 rounded-full relative flex items-center">
                <div
                  className="h-full bg-[#f87171] rounded-full transition-all"
                  style={{
                    width:
                      pageUrls.length > 0
                        ? `${((currentPageIdx + 1) / pageUrls.length) * 100}%`
                        : '0%'
                  }}
                />
                <div className="w-[0.65vw] h-[0.65vw] bg-white border-2 border-[#f87171] rounded-full -ml-[0.32vw] shadow-xs cursor-pointer" />
              </div>

              <div className="flex items-center gap-[0.7vw] text-gray-400">
                <button type="button" className="hover:text-gray-700 transition cursor-pointer">
                  <svg className="w-[0.9vw] h-[0.9vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
                  </svg>
                </button>
                <button type="button" className="hover:text-gray-700 transition cursor-pointer">
                  <svg className="w-[0.9vw] h-[0.9vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Section 02: Template Information */}
        <div>
          <div className="flex items-center gap-[0.45vw] mb-[0.9vw]">
            <span className="text-[0.72vw] font-semibold text-[#F05338] bg-orange-50 px-[0.45vw] py-[0.1vw] rounded-[0.3vw]">
              02
            </span>
            <h2 className="text-[0.95vw] font-semibold text-slate-900">
              Template Information
            </h2>
          </div>

          <div className="bg-[#f9fafb]/60 rounded-[0.7vw] border border-gray-100 overflow-hidden">
            <table className="w-full text-left border-collapse text-[0.78vw]">
              <thead>
                <tr className="bg-[#f3f4f6]/70 text-gray-700 font-semibold border-b border-gray-100">
                  <th className="py-[0.8vw] px-[1.4vw] w-[25%] font-semibold">Field</th>
                  <th className="py-[0.8vw] px-[1.4vw] font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                <tr>
                  <td className="py-[0.7vw] px-[1.4vw] font-medium text-gray-900">Template Name</td>
                  <td className="py-[0.7vw] px-[1.4vw] text-gray-600">{template?.name || templateNameInput || '—'}</td>
                </tr>
                <tr>
                  <td className="py-[0.7vw] px-[1.4vw] font-medium text-gray-900">Template ID</td>
                  <td className="py-[0.7vw] px-[1.4vw] text-gray-600">{template?._id || templateData?.templateId || id || '—'}</td>
                </tr>
                <tr>
                  <td className="py-[0.7vw] px-[1.4vw] font-medium text-gray-900">Category</td>
                  <td className="py-[0.7vw] px-[1.4vw] text-gray-600">{template?.category || categoryInput || '—'}</td>
                </tr>
                <tr>
                  <td className="py-[0.7vw] px-[1.4vw] font-medium text-gray-900 align-top">Description</td>
                  <td className="py-[0.7vw] px-[1.4vw] text-gray-600 leading-relaxed max-w-[45vw]">
                    {template?.description || descriptionInput || '—'}
                  </td>
                </tr>
                <tr>
                  <td className="py-[0.7vw] px-[1.4vw] font-medium text-gray-900">Created By</td>
                  <td className="py-[0.7vw] px-[1.4vw] text-gray-600">
                    {template?.createdBy || templateData?.createdBy || (template?.type === 'popup' ? 'Popup' : template?.type === 'book' ? 'Book' : '—')}
                  </td>
                </tr>
                <tr>
                  <td className="py-[0.7vw] px-[1.4vw] font-medium text-gray-900">Created Date</td>
                  <td className="py-[0.7vw] px-[1.4vw] text-gray-600">{template?.createdAt ? formatDate(template.createdAt) : '—'}</td>
                </tr>
                <tr>
                  <td className="py-[0.7vw] px-[1.4vw] font-medium text-gray-900">Last Updated</td>
                  <td className="py-[0.7vw] px-[1.4vw] text-gray-600">{template?.updatedAt ? formatDate(template.updatedAt) : '—'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 03: Review Information */}
        <div>
          <div className="flex items-center gap-[0.45vw] mb-[0.9vw]">
            <span className="text-[0.72vw] font-semibold text-[#F05338] bg-orange-50 px-[0.45vw] py-[0.1vw] rounded-[0.3vw]">
              03
            </span>
            <h2 className="text-[0.95vw] font-semibold text-slate-900">
              Review Information
            </h2>
          </div>

          <div className="space-y-[0.8vw] text-[0.8vw]">
            <div>
              <p className="text-[0.68vw] text-gray-400 font-medium">Reviewer</p>
              <p className="text-[0.88vw] font-semibold text-gray-900 mt-[0.1vw]">
                {template?.reviewedBy || template?.reviewer || '—'}
              </p>
            </div>

            <div>
              <p className="text-[0.68vw] text-gray-400 font-medium">Last Reviewed Date</p>
              <p className="text-[0.84vw] font-semibold text-gray-900 mt-[0.1vw]">
                {template?.updatedAt ? formatDate(template.updatedAt) : '—'}
              </p>
            </div>

            <div>
              <p className="text-[0.68vw] text-gray-400 font-medium">Status</p>
              <div className="mt-[0.2vw]">
                <span className="inline-block px-[0.9vw] py-[0.22vw] rounded-full text-[0.72vw] font-medium bg-[#f0fdf4] text-[#16a34a] border border-[#bbf7d0]/50">
                  {isPublished ? 'Published' : 'Draft'}
                </span>
              </div>
            </div>

            <div>
              <p className="text-[0.68vw] text-gray-400 font-medium">Approved Date</p>
              <p className="text-[0.84vw] font-semibold text-gray-900 mt-[0.1vw]">
                {template?.createdAt ? formatDate(template.createdAt) : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Setup Publishing Preferences Card (matching LeadFormAnalytics) */}
      <div className="bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-[1.4vw] space-y-[1.2vw]">
        {/* Title */}
        <div className="flex items-center gap-[0.5vw]">
          <div className="w-[1.6vw] h-[1.6vw] rounded-full bg-orange-50 text-[#F05338] flex items-center justify-center">
            <svg className="w-[0.85vw] h-[0.85vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </div>
          <h3 className="text-[0.95vw] font-semibold text-slate-900">
            Setup Publishing Preferences
          </h3>
        </div>

        {/* Inputs */}
        <div className="space-y-[1vw]">
          {/* Template Name */}
          <div className="w-[30vw]">
            <label className="block text-[0.76vw] font-medium text-slate-700 mb-[0.35vw]">
              Template Name <span className="text-[#F05338]">*</span>
            </label>
            <input
              type="text"
              value={templateNameInput}
              onChange={(e) => setTemplateNameInput(e.target.value)}
              className="w-full px-[0.85vw] py-[0.48vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.5vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all shadow-xs"
            />
          </div>

          {/* Template Category */}
          <div className="w-[30vw]">
            <label className="block text-[0.76vw] font-medium text-slate-700 mb-[0.35vw]">
              Template Category <span className="text-[#F05338]">*</span>
            </label>
            <div className="relative">
              <select
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value)}
                className="w-full px-[0.85vw] py-[0.48vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.5vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 appearance-none shadow-xs cursor-pointer transition-all"
              >
                <option value="Product catalogue">Product catalogue</option>
                <option value="Business">Business</option>
                <option value="Portfolio">Portfolio</option>
                <option value="Restaurant">Restaurant</option>
              </select>
              <svg
                className="absolute right-[0.85vw] top-1/2 -translate-y-1/2 w-[0.85vw] h-[0.85vw] text-slate-400 pointer-events-none"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-[0.76vw] font-medium text-slate-700 mb-[0.35vw]">
              Description <span className="text-[#F05338]">*</span>
            </label>
            <input
              type="text"
              value={descriptionInput}
              onChange={(e) => setDescriptionInput(e.target.value)}
              className="w-full px-[0.85vw] py-[0.48vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.5vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all shadow-xs"
            />
          </div>

          {/* Subscription Access Selection */}
          <div className="pt-[0.3vw]">
            <p className="text-[0.76vw] font-medium text-gray-700 mb-[0.6vw]">
              Select which subscription plans can access this template <span className="text-[#f87171]">*</span>
            </p>

            <div className="grid grid-cols-3 gap-[1.2vw]">
              {/* Free Plan */}
              <div
                onClick={() => setSelectedPlan('Free Plan')}
                className={`bg-white rounded-[0.6vw] p-[1vw] border transition cursor-pointer flex items-center justify-between shadow-2xs ${
                  selectedPlan === 'Free Plan'
                    ? 'border-[#eb4b36] ring-1 ring-[#eb4b36]'
                    : 'border-gray-200/80 hover:border-gray-300'
                }`}
              >
                <div className="flex items-center gap-[0.7vw]">
                  <div className="w-[2vw] h-[2vw] rounded-full bg-[#ecfdf5] text-[#16a34a] flex items-center justify-center">
                    <svg className="w-[1vw] h-[1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                    </svg>
                  </div>
                  <div>
                    <h4 className="text-[0.85vw] font-semibold text-gray-900 leading-tight">
                      Free Plan
                    </h4>
                    <p className="text-[0.68vw] text-gray-400 mt-[0.1vw]">
                      Last Reviewed Date
                    </p>
                  </div>
                </div>

                <div
                  className={`w-[1.2vw] h-[1.2vw] rounded-full flex items-center justify-center border ${
                    selectedPlan === 'Free Plan'
                      ? 'bg-[#eb4b36] border-[#eb4b36] text-white'
                      : 'border-gray-300'
                  }`}
                >
                  {selectedPlan === 'Free Plan' && (
                    <svg className="w-[0.7vw] h-[0.7vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </div>
              </div>

              {/* Pro Plan */}
              <div
                onClick={() => setSelectedPlan('Pro Plan')}
                className={`bg-white rounded-[0.6vw] p-[1vw] border transition cursor-pointer flex items-center justify-between shadow-2xs ${
                  selectedPlan === 'Pro Plan'
                    ? 'border-[#eb4b36] ring-1 ring-[#eb4b36]'
                    : 'border-gray-200/80 hover:border-gray-300'
                }`}
              >
                <div className="flex items-center gap-[0.7vw]">
                  <div className="w-[2vw] h-[2vw] rounded-full bg-[#eff6ff] text-[#3b82f6] flex items-center justify-center">
                    <svg className="w-[1vw] h-[1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                    </svg>
                  </div>
                  <div>
                    <h4 className="text-[0.85vw] font-semibold text-gray-900 leading-tight">
                      Pro Plan
                    </h4>
                    <p className="text-[0.68vw] text-gray-400 mt-[0.1vw]">
                      Last Reviewed Date
                    </p>
                  </div>
                </div>

                <div
                  className={`w-[1.2vw] h-[1.2vw] rounded-full flex items-center justify-center border ${
                    selectedPlan === 'Pro Plan'
                      ? 'bg-[#eb4b36] border-[#eb4b36] text-white'
                      : 'border-gray-300'
                  }`}
                >
                  {selectedPlan === 'Pro Plan' && (
                    <svg className="w-[0.7vw] h-[0.7vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </div>
              </div>

              {/* Premium Plan */}
              <div
                onClick={() => setSelectedPlan('Premium Plan')}
                className={`bg-white rounded-[0.6vw] p-[1vw] border transition cursor-pointer flex items-center justify-between shadow-2xs ${
                  selectedPlan === 'Premium Plan'
                    ? 'border-[#eb4b36] ring-1 ring-[#eb4b36]'
                    : 'border-gray-200/80 hover:border-gray-300'
                }`}
              >
                <div className="flex items-center gap-[0.7vw]">
                  <div className="w-[2vw] h-[2vw] rounded-full bg-[#faf5ff] text-[#a855f7] flex items-center justify-center">
                    <svg className="w-[1vw] h-[1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M6 3h12l4 6-10 13L2 9z" />
                    </svg>
                  </div>
                  <div>
                    <h4 className="text-[0.85vw] font-semibold text-gray-900 leading-tight">
                      Premium Plan
                    </h4>
                    <p className="text-[0.68vw] text-gray-400 mt-[0.1vw]">
                      Last Reviewed Date
                    </p>
                  </div>
                </div>

                <div
                  className={`w-[1.2vw] h-[1.2vw] rounded-full flex items-center justify-center border ${
                    selectedPlan === 'Premium Plan'
                      ? 'bg-[#eb4b36] border-[#eb4b36] text-white'
                      : 'border-gray-300'
                  }`}
                >
                  {selectedPlan === 'Premium Plan' && (
                    <svg className="w-[0.7vw] h-[0.7vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Publishing Actions */}
      <div className="flex items-center justify-between pt-[0.4vw]">
        {/* Info label on left */}
        <div className="flex items-center gap-[0.4vw] text-[0.78vw] text-gray-500">
          <svg className="w-[0.9vw] h-[0.9vw] text-gray-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
          <span>Publish this template to make it available to users in the Templates library.</span>
        </div>

        {/* Buttons on right */}
        <div className="flex items-center gap-[0.65vw]">
          <button
            type="button"
            disabled={saving || deleting}
            onClick={() => setDeleteConfirmOpen(true)}
            className="inline-flex items-center justify-center gap-[0.45vw] px-[1vw] py-[0.5vw] rounded-[0.5vw] bg-white hover:bg-red-50 border border-red-200 hover:border-red-300 text-[0.76vw] font-medium text-red-600 shadow-xs transition active:scale-[0.99] cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-[0.9vw] h-[0.9vw] shrink-0" />
            <span>Delete Book</span>
          </button>

          <button
            type="button"
            disabled={saving || deleting}
            onClick={handleSavePreferences}
            className="inline-flex items-center justify-center gap-[0.45vw] px-[1vw] py-[0.5vw] rounded-[0.5vw] bg-white hover:bg-slate-50 border border-slate-300 text-[0.76vw] font-medium text-slate-700 shadow-xs transition active:scale-[0.99] cursor-pointer disabled:opacity-50"
          >
            <svg
              className="w-[0.9vw] h-[0.9vw] text-slate-600 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.375 2.625a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4Z" />
            </svg>
            <span>Save Changes</span>
          </button>

          {isPublished ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleUpdatePublish(false)}
              className="inline-flex items-center justify-center gap-[0.45vw] px-[1vw] py-[0.5vw] rounded-[0.5vw] bg-white hover:bg-slate-50 border border-slate-300 text-[0.76vw] font-medium text-slate-700 shadow-xs transition active:scale-[0.99] cursor-pointer disabled:opacity-50"
            >
              <span>Unpublish Template</span>
              <svg
                className="w-[0.9vw] h-[0.9vw] text-slate-600 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
              </svg>
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleUpdatePublish(true)}
              className="inline-flex items-center justify-center gap-[0.45vw] px-[1.1vw] py-[0.5vw] rounded-[0.5vw] bg-[#F05338] hover:bg-[#d94127] text-[0.76vw] font-medium text-white shadow-xs transition active:scale-[0.99] cursor-pointer disabled:opacity-50"
            >
              <span>{saving ? 'Publishing...' : 'Publish This Template'}</span>
              <svg className="w-[0.9vw] h-[0.9vw] text-white shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                <polyline points="9 3 9 21" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Delete Book Confirmation Modal */}
      <AlertModal
        isOpen={deleteConfirmOpen}
        onClose={() => !deleting && setDeleteConfirmOpen(false)}
        onConfirm={handleDeleteTemplate}
        type="danger"
        title="Delete Book Template"
        message={`Are you sure you want to permanently delete "${template?.name || templateNameInput || 'this book'}"? This action cannot be undone.`}
        showCancel
        confirmText="Delete"
        cancelText="Cancel"
        isLoading={deleting}
      />
    </div>
  );
}
