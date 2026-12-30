import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { Check, ChevronDown, Loader2, Trash2 } from 'lucide-react';
import { getTemplateListPath } from '../../utils/templateTypes';
import AdminHeaderActions from '../../components/AdminHeaderActions';
import { AlertModal } from '@shared/ui';
import DesignerTemplateThumbnail from '../../components/DesignerTemplateThumbnail';
import FlipbookPreviewBar from '../../components/FlipbookPreviewBar';
import TemplateCorrectionWorkspace from './TemplateCorrectionWorkspace';
import TurnBook from '../../components/TurnBook';
import { useAdmin } from '../../context/AdminContext';
import { useDesignerTemplates } from '../../context/DesignerTemplatesContext';
import { getDesignerTemplate, getDesignerTemplateSummary } from '../../services/api/designerApi';
import { canSuperAdminAct, getTemplateStatusLabel } from '../../utils/templateStatus';
import { subscribeAdminLive } from '../../services/adminLive';
import { injectFonts, loadFontsUsedIn } from '../../editor/config/fonts';
import api from '../../services/apiClient';

const formatDate = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatActor = (val) => {
  if (!val) return '—';
  if (typeof val === 'string') return val;
  return val.name || val.userId || val.email || '—';
};

export default function TemplateDetails() {
  const navigate = useNavigate();
  const { id } = useParams();
  const location = useLocation();
  const { adminUser, showToast } = useAdmin();
  const isSuperAdmin = Boolean(adminUser?.isSuperAdmin);
  const {
    updateTemplate: updateDesignerTemplateCtx,
    deleteTemplate: deleteDesignerTemplateCtx,
    sendToCorrection: sendDesignerToCorrectionCtx,
    approveTemplate: approveDesignerTemplateCtx,
    togglePublishTemplate: togglePublishDesignerTemplateCtx,
    reopenForCorrection: reopenDesignerTemplateForCorrectionCtx,
    adminApproveTemplate: adminApproveDesignerTemplateCtx,
    rejectTemplate: rejectDesignerTemplateCtx,
  } = useDesignerTemplates();

  const initialRaw = location.state?.template?.raw || null;
  const templateData = location.state?.template;
  const [isDesignerTemplate, setIsDesignerTemplate] = useState(
    Boolean(templateData?.isDesignerTemplate)
  );
  const [template, setTemplate] = useState(initialRaw);
  // Back to the category the template was opened from, or to the categories of its type
  const listPath =
    location.state?.listPath ||
    getTemplateListPath(template?.templateType || template?.type || templateData?.templateType);
  const listPathRef = useRef(listPath);
  listPathRef.current = listPath;
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const bookRef = useRef(null);
  const previewContainerRef = useRef(null);
  const categoryDropdownRef = useRef(null);

  const [selectedPlan, setSelectedPlan] = useState(
    initialRaw?.planTier || 'Free'
  );
  const [templateNameInput, setTemplateNameInput] = useState(
    initialRaw?.title || initialRaw?.name || templateData?.name || ''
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

  const flipAudioRef = useRef(null);

  useEffect(() => {
    const audio = new Audio('/sounds/page-flip.mp3');
    audio.preload = 'auto';
    flipAudioRef.current = audio;
    return () => {
      audio.pause();
      flipAudioRef.current = null;
    };
  }, []);

  const syncFormFromTemplate = useCallback((t, { preservePageIndex = false } = {}) => {
    if (!t) return;
    setTemplate((prev) => ({
      ...(prev || {}),
      ...t,
      pagesData: Array.isArray(t.pagesData) ? t.pagesData : prev?.pagesData,
    }));
    setTemplateNameInput(t.title || t.name || '');
    setCategoryInput(t.category || '');
    setDescriptionInput(t.description || '');
    setIsPublished(Boolean(t.isPublished));
    setSelectedPlan(t.planTier || 'Free');
    if (typeof t.correctionNote === 'string') {
      setCorrectionNoteInput(t.correctionNote);
    }
    if (!preservePageIndex) {
      setCurrentPageIdx(0);
    }
  }, []);

  useEffect(() => {
    if (!categoryDropdownOpen) return undefined;
    const handleClickOutside = (e) => {
      if (categoryDropdownRef.current && !categoryDropdownRef.current.contains(e.target)) {
        setCategoryDropdownOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setCategoryDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [categoryDropdownOpen]);

  useEffect(() => {
    let mounted = true;
    const loadTemplate = async () => {
      if (!id) return;
      try {
        setLoading(true);
        if (templateData?.isDesignerTemplate) {
          const targetId = initialRaw?.bookVId || initialRaw?.id || id;
          const res = await getDesignerTemplate(targetId);
          if (mounted && res?.success && res.template) {
            setIsDesignerTemplate(true);
            syncFormFromTemplate(res.template);
          }
          return;
        }

        try {
          const res = await api.get(`/api/templates/${id}`);
          if (mounted && res.data?.success && res.data.template) {
            setIsDesignerTemplate(false);
            syncFormFromTemplate(res.data.template);
            return;
          }
        } catch {
          // Fallback to Designer template endpoint (handles direct URL / page refresh)
          const designerRes = await getDesignerTemplate(id);
          if (mounted && designerRes?.success && designerRes.template) {
            setIsDesignerTemplate(true);
            syncFormFromTemplate(designerRes.template);
          }
        }
      } catch {
        // Keep fallback state if API is unavailable
      } finally {
        if (mounted) setLoading(false);
      }
    };
    loadTemplate();
    return () => {
      mounted = false;
    };
  }, [id, templateData?.isDesignerTemplate, initialRaw?.bookVId, initialRaw?.id, syncFormFromTemplate]);

  // Live updates of the open template. Fields that were changed here and not saved stay as typed.
  const liveRef = useRef({});
  liveRef.current = { template, deleting, templateNameInput, categoryInput, descriptionInput };
  const liveTemplateId = isDesignerTemplate ? template?._id || template?.id : null;
  const myKey = String(adminUser?.userId || adminUser?.email || '').toLowerCase();

  useEffect(() => {
    if (!liveTemplateId) return undefined;
    let stopped = false;
    let queue = Promise.resolve();

    const leave = (text) => {
      if (stopped || liveRef.current.deleting) return;
      stopped = true;
      showToast(text, 'info');
      navigate(listPathRef.current);
    };

    const update = async (message) => {
      if (stopped) return;
      const known = Number(liveRef.current.template?.version) || 0;
      if (message.version && message.version <= known) return; // this page made the change itself
      try {
        // The page contents can only be different after the designer submitted again
        let next = await getDesignerTemplateSummary(liveTemplateId);
        if (stopped || !next || (Number(next.version) || 0) <= known) return;
        const before = liveRef.current.template;
        if (next.submittedAt !== before?.submittedAt) {
          next = (await getDesignerTemplate(liveTemplateId))?.template || next;
          if (stopped) return;
        }

        const { templateNameInput: name, categoryInput: category, descriptionInput: text } = liveRef.current;
        setTemplate((prev) => ({ ...(prev || {}), ...next, pagesData: next.pagesData || prev?.pagesData }));
        setIsPublished(Boolean(next.isPublished));
        if (name === (before?.title || '')) setTemplateNameInput(next.title || '');
        if (category === (before?.category || '')) setCategoryInput(next.category || '');
        if (text === (before?.description || '')) setDescriptionInput(next.description || '');
        if (next.status !== 'Admin Approved') setRejectModalOpen(false);
        if (isSuperAdmin && !canSuperAdminAct(next)) setDeleteConfirmOpen(false);

        const stateOf = (t) => {
          if (t?.hasCorrections) return 'Correction Pending';
          return t?.status === 'Approved' && t.isPublished ? 'Published' : t?.status;
        };
        if (stateOf(next) !== stateOf(before) && String(message.actor || '').toLowerCase() !== myKey) {
          const by = {
            'Under Review': next.createdBy,
            'Admin Approved': next.adminApprovedBy,
            Approved: before?.isPublished ? null : next.superAdminApprovedBy,
            Rejected: next.reviewedBy,
            'Correction Pending': next.reviewedBy,
          }[stateOf(next)]?.name;
          showToast(`This template is now "${getTemplateStatusLabel(next, isSuperAdmin)}"${by ? ` (${by})` : ''}.`, 'info');
        }
      } catch (err) {
        if (err?.response?.status === 403) leave('The designer took this template back from review.');
        else if (err?.response?.status === 404) leave('This template was deleted.');
      }
    };

    const unsubscribe = subscribeAdminLive((message) => {
      const isThis = (message.deletedIds || [message.templateId]).includes(liveTemplateId);
      if (message.resource === 'designer_template' && isThis) {
        if (message.action === 'delete') leave('This template was deleted.');
        else queue = queue.then(() => update(message));
      } else if (message.resource === 'resync') {
        queue = queue.then(() => update(message));
      }
    });
    return () => {
      stopped = true;
      unsubscribe();
    };
    // showToast is a new function on every render of the admin context
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveTemplateId, myKey, navigate, isSuperAdmin]);

  const pageUrls = useMemo(() => {
    if (!template || isDesignerTemplate) return [];
    if (Array.isArray(template.pages) && template.pages.length > 0) {
      return template.pages
        .map((p) => (typeof p === 'string' ? p : p?.url))
        .filter(Boolean);
    }
    if (template.thumbnail) return [template.thumbnail];
    return [];
  }, [template, isDesignerTemplate]);

  const designerPages = useMemo(() => {
    if (!isDesignerTemplate || !Array.isArray(template?.pagesData)) return [];
    return template.pagesData;
  }, [isDesignerTemplate, template]);

  const previewPages = useMemo(() => {
    if (isDesignerTemplate) {
      const storagePrefix = template?.storagePath
        ? `/storage/${String(template.storagePath).replace(/^\/+|\/+$/g, '')}/assets/`
        : '';
      return designerPages.map((p, idx) => {
        let html = p.html || p.content || '';
        if (storagePrefix && html) {
          html = html
            .replace(/(src|href|xlink:href)=(['"])\.\.\/assets\/(Image|video|gif|audio|3D_Model|download)\//gi, `$1=$2${storagePrefix}$3/`)
            .replace(/(src|href|xlink:href)=(['"])\/?assets\/(Image|video|gif|audio|3D_Model|download)\//gi, `$1=$2${storagePrefix}$3/`);
        }
        return {
          id: p.id || p.v_id || `page-${idx}`,
          html,
        };
      });
    }
    return pageUrls;
  }, [isDesignerTemplate, designerPages, pageUrls, template?.storagePath]);

  const previewPageWidth = isDesignerTemplate
    ? (template?.editorWidth || (template?.orientation === 'Landscape' ? 842 : 595))
    : (template?.width || 595);

  useEffect(() => {
    injectFonts();
  }, []);

  useEffect(() => {
    if (!isDesignerTemplate || !Array.isArray(previewPages)) return;
    previewPages.forEach((p) => {
      if (p?.html) loadFontsUsedIn(p.html);
    });
  }, [isDesignerTemplate, previewPages]);
  const previewPageHeight = isDesignerTemplate
    ? (template?.editorHeight || (template?.orientation === 'Landscape' ? 595 : 842))
    : (template?.height || 842);

  // Super Admin can look at a template that is with the Admin or the designer, not change it
  const isPreviewOnly = isDesignerTemplate && isSuperAdmin && !canSuperAdminAct(template);

  const designerStatusLabel = useMemo(() => {
    if (!isDesignerTemplate) return isPublished ? 'Published' : 'Draft';
    return getTemplateStatusLabel(template, isSuperAdmin);
  }, [isDesignerTemplate, isPublished, isSuperAdmin, template]);

  const designerStatusBadgeClass = useMemo(() => {
    if (!isDesignerTemplate) {
      return isPublished
        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
        : 'bg-slate-100 text-slate-600 border border-slate-200/70';
    }
    if (template?.hasCorrections) {
      return 'bg-[#fee2e2] text-[#ef4444] border border-red-200/70';
    }
    if (
      template?.correctionResubmitted &&
      (template?.status === 'Under Review' || template?.status === 'Admin Approved')
    ) {
      return 'bg-[#eff6ff] text-[#2563eb] border border-blue-200/70';
    }
    if (template?.status === 'Under Review' && isSuperAdmin) {
      return 'bg-[#eef2ff] text-[#4f46e5] border border-indigo-200/70';
    }
    if (template?.status === 'Under Review') {
      return 'bg-[#fef3e6] text-[#f58e1e] border border-orange-200/70';
    }
    if (template?.status === 'Admin Approved') {
      return isSuperAdmin
        ? 'bg-[#fef3e6] text-[#f58e1e] border border-orange-200/70'
        : 'bg-[#eef2ff] text-[#4f46e5] border border-indigo-200/70';
    }
    if (template?.status === 'Approved') {
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200/70';
    }
    if (template?.status === 'Rejected') {
      return 'bg-red-50 text-red-600 border border-red-200/70';
    }
    return 'bg-slate-100 text-slate-600 border border-slate-200/70';
  }, [isDesignerTemplate, isPublished, isSuperAdmin, template]);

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
        planTier: selectedPlan,
      });
      if (res.data?.success && res.data.template) {
        syncFormFromTemplate(res.data.template, { preservePageIndex: true });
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
      if (isDesignerTemplate) {
        const updated = await updateDesignerTemplateCtx(targetId, {
          title: templateNameInput.trim() || template?.title,
          category: categoryInput,
          description: descriptionInput.trim(),
        });
        if (updated) {
          syncFormFromTemplate(updated, { preservePageIndex: true });
          showToast('Template details updated', 'success');
        }
        return;
      }

      const res = await api.patch(`/api/templates/${targetId}/publish`, {
        name: templateNameInput.trim() || template?.name,
        category: categoryInput,
        description: descriptionInput.trim(),
        planTier: selectedPlan,
      });
      if (res.data?.success && res.data.template) {
        syncFormFromTemplate(res.data.template, { preservePageIndex: true });
        showToast('Template preferences saved', 'success');
      }
    } catch (err) {
      showToast(err?.response?.data?.message || 'Failed to save preferences', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleApproveDesignerTemplate = async () => {
    const targetId = template?._id || template?.id || template?.bookVId || id;
    if (!targetId) return;
    let updated = null;
    try {
      setSaving(true);
      updated = await approveDesignerTemplateCtx(targetId, template?.version);
    } catch (err) {
      console.error('Approve designer template error:', err);
      showToast(err?.response?.data?.message || 'Failed to approve template', 'error');
      setSaving(false);
      return;
    }

    try {
      if (updated) {
        syncFormFromTemplate(updated, { preservePageIndex: true });
      }
      showToast('Template approved successfully. Ready to publish.', 'success');
    } catch (uiErr) {
      console.warn('Post-approve UI sync warning:', uiErr);
      showToast('Template approved successfully. Ready to publish.', 'success');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublishDesignerTemplate = async (nextPublishState) => {
    const targetId = template?._id || template?.id || template?.bookVId || id;
    if (!targetId) return;
    let updated = null;
    try {
      setSaving(true);
      updated = await togglePublishDesignerTemplateCtx(targetId, nextPublishState, template?.version);
    } catch (err) {
      console.error('Toggle publish designer template error:', err);
      showToast(err?.response?.data?.message || 'Failed to update publish status', 'error');
      setSaving(false);
      return;
    }

    try {
      if (updated) {
        syncFormFromTemplate(updated, { preservePageIndex: true });
      }
      showToast(
        nextPublishState ? 'Template published to library' : 'Template unpublished',
        'success'
      );
    } catch (uiErr) {
      console.warn('Post-publish UI sync warning:', uiErr);
      showToast(
        nextPublishState ? 'Template published to library' : 'Template unpublished',
        'success'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleReopenDesignerTemplateForCorrection = async () => {
    const targetId = template?._id || template?.id || template?.bookVId || id;
    if (!targetId) return;
    let updated = null;
    try {
      setSaving(true);
      updated = await reopenDesignerTemplateForCorrectionCtx(targetId, template?.version);
    } catch (err) {
      console.error('Reopen designer template for correction error:', err);
      showToast(err?.response?.data?.message || 'Failed to move template to correction', 'error');
      setSaving(false);
      return;
    }

    try {
      if (updated) {
        syncFormFromTemplate(updated, { preservePageIndex: true });
      }
      showToast('Template moved to Correction. Admin can now add corrections.', 'success');
    } catch (uiErr) {
      console.warn('Post-reopen UI sync warning:', uiErr);
      showToast('Template moved to Correction. Admin can now add corrections.', 'success');
    } finally {
      setSaving(false);
    }
  };

  const handleAdminApproveDesignerTemplate = async () => {
    const targetId = template?._id || template?.id || template?.bookVId || id;
    if (!targetId) return;
    let updated = null;
    try {
      setSaving(true);
      updated = await adminApproveDesignerTemplateCtx(targetId, template?.version);
    } catch (err) {
      console.error('Admin approve designer template error:', err);
      showToast(err?.response?.data?.message || 'Failed to approve template', 'error');
      setSaving(false);
      return;
    }

    try {
      if (updated) {
        syncFormFromTemplate(updated, { preservePageIndex: true });
      }
      showToast('Approved by Admin. Sent to Super Admin for final approval.', 'success');
    } catch (uiErr) {
      console.warn('Post-admin-approve UI sync warning:', uiErr);
      showToast('Approved by Admin. Sent to Super Admin for final approval.', 'success');
    } finally {
      setSaving(false);
    }
  };

  const handleRejectDesignerTemplate = async () => {
    const targetId = template?._id || template?.id || template?.bookVId || id;
    if (!targetId) return;
    const cleanReason = rejectReason.trim();
    if (!cleanReason) {
      showToast('Please enter a reason for rejecting this template.', 'error');
      return;
    }
    try {
      setSaving(true);
      const updated = await rejectDesignerTemplateCtx(targetId, cleanReason, template?.version);
      const nextTemplate = updated || {
        ...(template || {}),
        status: 'Rejected',
        rejectionNote: cleanReason,
        reviewedAt: new Date().toISOString(),
      };
      setRejectModalOpen(false);
      setRejectReason('');
      try {
        syncFormFromTemplate(nextTemplate, { preservePageIndex: true });
      } catch (syncErr) {
        console.warn('[TemplateDetails] syncFormFromTemplate warning after reject:', syncErr);
      }
      showToast('Template rejected', 'warning');
    } catch (err) {
      showToast(
        err?.response?.data?.error ||
          err?.response?.data?.message ||
          err?.message ||
          'Failed to reject template',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateAllDesignerCorrections = async (correctionsList) => {
    const targetId = template?._id || template?.id || template?.bookVId || id;
    if (!targetId) return false;
    let updated = null;
    try {
      setSaving(true);
      updated = await sendDesignerToCorrectionCtx(targetId, {
        corrections: correctionsList,
        // What this page had loaded, so the server can keep changes made by others meanwhile
        baseCorrections: (template?.corrections || [])
          .filter(Boolean)
          .map(({ id: correctionId, createdAt }) => ({ id: correctionId, createdAt })),
      });
    } catch (err) {
      console.error('Update designer corrections error:', err);
      showToast(err?.response?.data?.message || 'Failed to update corrections', 'error');
      setSaving(false);
      return false;
    }

    try {
      if (updated) {
        syncFormFromTemplate(updated, { preservePageIndex: true });
      }
      showToast('All corrections updated and sent to designer', 'success');
      return true;
    } catch (uiErr) {
      console.warn('Post-correction UI sync warning:', uiErr);
      showToast('All corrections updated and sent to designer', 'success');
      return true;
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTemplate = async () => {
    const targetId = template?._id || template?.id || id;
    if (!targetId) return;
    try {
      setDeleting(true);
      if (isDesignerTemplate) {
        await deleteDesignerTemplateCtx(targetId);
        showToast('Designer template deleted successfully', 'success');
        setDeleteConfirmOpen(false);
        navigate(listPath);
        return;
      }

      const res = await api.delete(`/api/templates/${targetId}`);
      if (res.data?.success) {
        showToast('Book template deleted successfully', 'success');
        setDeleteConfirmOpen(false);
        navigate(listPath);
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
            onClick={() => navigate(listPath)}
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
          <span className="text-slate-500 font-normal">
            {template?.templateCode || template?.slug || id || '—'}
          </span>
        </div>

        {/* Right Admin Header Actions (bell & avatar) */}
        <AdminHeaderActions />
      </div>

      {/* Main White Card Wrapper (matching LeadFormAnalytics card) */}
      <div className="bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-[1.4vw] space-y-[1.6vw]">
        {/* Title Header with Status Badge near Name & Interactive Preview on Right */}
        <div className="flex items-start justify-between gap-[1vw]">
          <div>
            <div className="flex items-center gap-[0.65vw] flex-wrap">
              <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
                {template?.title || template?.name || templateNameInput || '—'}
              </h1>
              <span className={`inline-block px-[0.8vw] py-[0.2vw] rounded-full text-[0.72vw] font-medium ${designerStatusBadgeClass}`}>
                {designerStatusLabel}
              </span>
            </div>
            <p className="text-[0.76vw] text-slate-500 font-normal mt-[0.15vw]">
              {template?.templateCode || template?.slug || id || '—'} • {template?.category || categoryInput || '—'} • Created {template?.createdAt ? formatDate(template.createdAt) : '—'}
            </p>
          </div>

          {isDesignerTemplate && template?.bookVId && (
            <button
              type="button"
              onClick={() => window.open(`/preview?v_id=${encodeURIComponent(template.bookVId)}&source=backend`, '_blank')}
              className="inline-flex items-center gap-[0.35vw] px-[0.85vw] py-[0.38vw] rounded-[0.45vw] bg-white hover:bg-orange-50 border border-[#F05338]/40 text-[#F05338] text-[0.72vw] font-medium transition cursor-pointer shrink-0"
            >
              <span>Preview Template</span>
              <svg className="w-[0.8vw] h-[0.8vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                <polyline points="15 3 21 3 21 9" />
                <line x1="10" y1="14" x2="21" y2="3" />
              </svg>
            </button>
          )}
        </div>

        {/* Super Admin Rejection Reason Banner (Visible to Admin & Super Admin) */}
        {isDesignerTemplate && template?.status === 'Rejected' && template?.rejectionNote && (
          <div className="rounded-[0.65vw] border border-red-200 bg-red-50/80 px-[1vw] py-[0.8vw] flex items-start gap-[0.65vw]">
            <svg
              className="w-[1.05vw] h-[1.05vw] text-red-500 shrink-0 mt-[0.1vw]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-[0.5vw]">
                <span className="text-[0.8vw] font-semibold text-red-700">
                  Rejected by Super Admin
                </span>
                {template?.reviewedBy?.name && (
                  <span className="text-[0.72vw] text-red-500">
                    • {template.reviewedBy.name}
                  </span>
                )}
                {template?.reviewedAt && (
                  <span className="text-[0.72vw] text-red-500">
                    • {formatDate(template.reviewedAt)}
                  </span>
                )}
              </div>
              <p className="text-[0.78vw] text-red-800 mt-[0.25vw] whitespace-pre-wrap">
                {template.rejectionNote}
              </p>
              {!isSuperAdmin && (
                <p className="text-[0.72vw] text-red-600/90 mt-[0.3vw] font-medium">
                  Use the Correction workspace below to add corrections and send this template back to the Designer.
                </p>
              )}
            </div>
          </div>
        )}

        {/* Section 01: Template Preview */}
        <div>
          <div className="flex items-center justify-between mb-[0.85vw]">
            <div className="flex items-center gap-[0.45vw]">
              <span className="text-[0.72vw] font-semibold text-[#F05338] bg-orange-50 px-[0.45vw] py-[0.1vw] rounded-[0.3vw]">
                01
              </span>
              <h2 className="text-[0.95vw] font-semibold text-slate-900">
                Template Preview
              </h2>
            </div>
          </div>

          {/* Interactive Flipbook Container (Correction Panel for Admin; Clean Preview for Super Admin) */}
          {isDesignerTemplate && !isSuperAdmin ? (
            <TemplateCorrectionWorkspace
              template={template}
              previewPages={previewPages}
              previewPageWidth={previewPageWidth}
              previewPageHeight={previewPageHeight}
              currentPageIdx={currentPageIdx}
              setCurrentPageIdx={setCurrentPageIdx}
              bookRef={bookRef}
              loading={loading}
              saving={saving}
              isApproved={template?.status === 'Approved'}
              isPublished={Boolean(template?.isPublished || isPublished)}
              onUpdateAllCorrections={handleUpdateAllDesignerCorrections}
              showToast={showToast}
            />
          ) : (
          <div className="space-y-[0.8vw]">
          <div
            ref={previewContainerRef}
            className="w-full bg-[#EBEBEB] rounded-[0.85vw] p-[1.8vw] flex flex-col items-center justify-center border border-slate-200/80 relative overflow-hidden [&:fullscreen]:h-screen [&:fullscreen]:w-screen [&:fullscreen]:rounded-none [&:fullscreen]:justify-between"
          >
            {/* Book Display Container: Single View for 1 page, TurnBook for multi-page */}
            <div
              className={`relative flex items-center justify-center ${
                previewPages.length === 1
                  ? 'h-[28vw] min-h-[20.83vw] max-h-[31.94vw]'
                  : previewPages.length > 1
                  ? 'w-[86%] max-w-[49vw] max-h-[60vh]'
                  : 'w-[75%] max-w-[50vw] aspect-[16/9]'
              }`}
              style={
                previewPages.length === 1
                  ? { aspectRatio: `${previewPageWidth} / ${previewPageHeight}` }
                  : previewPages.length > 1
                  ? { aspectRatio: `${previewPageWidth * 2} / ${previewPageHeight}` }
                  : undefined
              }
            >
              {/* Prev Arrow (hidden when loading or single page) */}
              {previewPages.length > 1 && (
                <button
                  type="button"
                  disabled={previewPages.length > 1 && currentPageIdx <= 0}
                  onClick={() => {
                    if (previewPages.length > 1) {
                      bookRef.current?.pageFlip()?.flipPrev();
                    }
                  }}
                  className={`absolute -left-[2.6vw] top-1/2 -translate-y-1/2 z-30 w-[2vw] h-[2vw] rounded-full flex items-center justify-center transition ${
                    previewPages.length > 1 && currentPageIdx <= 0
                      ? 'text-gray-300 opacity-40 cursor-not-allowed'
                      : 'text-[#555555] hover:text-[#EC5137] hover:bg-black/5 cursor-pointer'
                  }`}
                >
                  <svg className="w-[1.2vw] h-[1.2vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                </button>
              )}

              {previewPages.length === 1 && !isDesignerTemplate ? (
                <div className="w-full h-full bg-white rounded-[0.4vw] shadow-[0_8px_30px_rgba(0,0,0,0.12)] border border-gray-200/70 flex items-center justify-center overflow-hidden">
                  <img
                    src={previewPages[0]}
                    alt={`${template?.name || 'Template'} preview`}
                    className="w-full h-full object-contain select-none"
                  />
                </div>
              ) : previewPages.length >= 1 ? (
                <div className="w-full h-full flex items-center justify-center">
                  <TurnBook
                    key={`${template?._id || template?.bookVId || id}-${previewPages.length}`}
                    ref={bookRef}
                    pages={previewPages}
                    width={previewPageWidth}
                    height={previewPageHeight}
                    duration={900}
                    startPage={0}
                    singleBelow={640}
                    onTurning={() => {
                      if (flipAudioRef.current) {
                        flipAudioRef.current.currentTime = 0;
                        flipAudioRef.current.play().catch(() => {});
                      }
                    }}
                    onFlip={({ data }) => setCurrentPageIdx(data)}
                    className="mx-auto"
                  />
                </div>
              ) : loading ? (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-500 gap-[0.6vw]">
                  <Loader2 className="w-[1.8vw] h-[1.8vw] animate-spin text-[#F05338]" />
                  <span className="text-[0.8vw] font-medium">Loading template preview...</span>
                </div>
              ) : (
                <div className="w-full h-full bg-white rounded-[0.4vw] shadow-[0_8px_30px_rgba(0,0,0,0.08)] border border-gray-200/70 flex flex-col items-center justify-center text-slate-400 gap-[0.6vw]">
                  {isDesignerTemplate && template?.thumbnailUrl ? (
                    <DesignerTemplateThumbnail
                      title={template?.title || templateNameInput}
                      accentColor={template?.accentColor || '#EC5137'}
                      thumbnailUrl={template?.thumbnailUrl || ''}
                      className="w-[45%] h-[65%]"
                    />
                  ) : (
                    <span className="text-[0.85vw] font-medium">No preview pages available</span>
                  )}
                </div>
              )}

              {/* Next Arrow (hidden when loading or single page) */}
              {previewPages.length > 1 && (
                <button
                  type="button"
                  disabled={previewPages.length > 1 && currentPageIdx >= previewPages.length - 1}
                  onClick={() => {
                    if (previewPages.length > 1) {
                      bookRef.current?.pageFlip()?.flipNext();
                    }
                  }}
                  className={`absolute -right-[2.6vw] top-1/2 -translate-y-1/2 z-30 w-[2vw] h-[2vw] rounded-full flex items-center justify-center transition ${
                    previewPages.length > 1 && currentPageIdx >= previewPages.length - 1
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

            {/* Bottom Book Playback & Progress Controls */}
            <FlipbookPreviewBar
              bookRef={bookRef}
              containerRef={previewContainerRef}
              currentPageIdx={currentPageIdx}
              totalPages={previewPages.length}
              onPageChange={setCurrentPageIdx}
              onOpenPreview={
                isDesignerTemplate && template?.bookVId
                  ? () => window.open(`/preview?v_id=${encodeURIComponent(template.bookVId)}&source=backend`, '_blank')
                  : undefined
              }
            />
          </div>

          {isDesignerTemplate &&
            isSuperAdmin &&
            Array.isArray(template?.corrections) &&
            template.corrections.filter(Boolean).length > 0 && (() => {
              const items = template.corrections.filter(Boolean);
              const pending = items.filter((c) => c.status !== 'Resolved' && c.status !== 'Completed').length;
              return (
                <div className={`flex items-center justify-between px-[1vw] py-[0.65vw] rounded-[0.6vw] border text-[0.74vw] ${
                  pending > 0
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}>
                  <span className="font-medium">
                    {pending > 0
                      ? `Admin marked ${items.length} correction(s) (${pending} still pending with designer).`
                      : `All ${items.length} admin correction(s) have been ${template?.status === 'Approved' ? 'resolved' : 'completed by the designer'}.`}
                  </span>
                  <span className="font-semibold">
                    {pending > 0 ? 'Awaiting Revision' : 'Ready for Review'}
                  </span>
                </div>
              );
            })()}
          </div>
          )}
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
                  <td className="py-[0.7vw] px-[1.4vw] text-gray-600">{template?.title || template?.name || templateNameInput || '—'}</td>
                </tr>
                <tr>
                  <td className="py-[0.7vw] px-[1.4vw] font-medium text-gray-900">Template ID</td>
                  <td className="py-[0.7vw] px-[1.4vw] text-gray-600">{template?.templateCode || template?._id || templateData?.templateId || id || '—'}</td>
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
                    {template?.createdBy
                      ? formatActor(template.createdBy)
                      : templateData?.createdBy || (template?.type === 'popup' ? 'Popup' : template?.type === 'book' ? 'Book' : '—')}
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
                {formatActor(template?.reviewedBy || template?.reviewer)}
              </p>
            </div>

            <div>
              <p className="text-[0.68vw] text-gray-400 font-medium">Last Reviewed Date</p>
              <p className="text-[0.84vw] font-semibold text-gray-900 mt-[0.1vw]">
                {(template?.reviewedAt || template?.updatedAt) ? formatDate(template?.reviewedAt || template?.updatedAt) : '—'}
              </p>
            </div>

            <div>
              <p className="text-[0.68vw] text-gray-400 font-medium">Status</p>
              <div className="mt-[0.2vw]">
                <span className={`inline-block px-[0.9vw] py-[0.22vw] rounded-full text-[0.72vw] font-medium ${designerStatusBadgeClass}`}>
                  {designerStatusLabel}
                </span>
              </div>
            </div>

            <div>
              <p className="text-[0.68vw] text-gray-400 font-medium">Approved Date</p>
              <p className="text-[0.84vw] font-semibold text-gray-900 mt-[0.1vw]">
                {isDesignerTemplate
                  ? (template?.approvedAt ? formatDate(template.approvedAt) : '—')
                  : (isPublished && template?.publishedAt ? formatDate(template.publishedAt) : '—')}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Setup Publishing Preferences Card (Super Admin only) */}
      {isSuperAdmin && !isPreviewOnly && (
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
          <div className="w-[30vw]" ref={categoryDropdownRef}>
            <label className="block text-[0.76vw] font-medium text-slate-700 mb-[0.35vw]">
              Template Category <span className="text-[#F05338]">*</span>
            </label>
            <div className="relative">
              {(() => {
                const baseCategories = [
                  'Product Based',
                  'Product Catalogue',
                  'Business',
                  'Portfolio',
                  'Brochure',
                  'Magazine',
                  'Restaurant',
                ];
                const categoryOptions =
                  categoryInput && !baseCategories.includes(categoryInput)
                    ? [categoryInput, ...baseCategories]
                    : baseCategories;

                return (
                  <>
                    <button
                      type="button"
                      onClick={() => setCategoryDropdownOpen((prev) => !prev)}
                      className={`w-full px-[0.85vw] py-[0.48vw] bg-white border-[1.5px] rounded-[0.5vw] text-[0.78vw] text-slate-800 flex items-center justify-between shadow-xs cursor-pointer transition-all ${
                        categoryDropdownOpen
                          ? 'border-[#F05338] ring-2 ring-[#F05338]/10'
                          : 'border-slate-300 hover:border-slate-400'
                      }`}
                    >
                      <span className="truncate font-medium text-slate-800">
                        {categoryInput || 'Select Category'}
                      </span>
                      <ChevronDown
                        className={`w-[0.9vw] h-[0.9vw] shrink-0 ml-[0.4vw] transition-transform duration-150 ${
                          categoryDropdownOpen ? 'rotate-180 text-[#F05338]' : 'text-slate-400'
                        }`}
                      />
                    </button>

                    {categoryDropdownOpen && (
                      <div className="absolute left-0 right-0 top-[calc(100%+0.3vw)] z-50 bg-white border border-slate-200 rounded-[0.55vw] shadow-[0_6px_24px_rgba(0,0,0,0.08)] py-[0.35vw] px-[0.3vw] max-h-[14vw] overflow-y-auto">
                        {categoryOptions.map((cat) => {
                          const isSelected = categoryInput === cat;
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => {
                                setCategoryInput(cat);
                                setCategoryDropdownOpen(false);
                              }}
                              className={`w-full text-left px-[0.8vw] py-[0.42vw] rounded-[0.4vw] text-[0.76vw] flex items-center justify-between transition-colors cursor-pointer ${
                                isSelected
                                  ? 'text-[#F05338] font-medium bg-orange-50/60'
                                  : 'text-slate-700 hover:bg-slate-50 font-normal'
                              }`}
                            >
                              <span className="truncate">{cat}</span>
                              {isSelected && (
                                <Check className="w-[0.85vw] h-[0.85vw] text-[#F05338] shrink-0 ml-[0.4vw]" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                );
              })()}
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

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-[1vw]">
              {[
                {
                  id: 'Free',
                  label: 'Free Plan',
                  subtitle: 'Bronze & Free users',
                  bg: 'bg-[#ecfdf5]',
                  text: 'text-[#16a34a]',
                  iconPath: <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />,
                },
                {
                  id: 'Silver',
                  label: 'Silver Plan',
                  subtitle: 'Silver & above',
                  bg: 'bg-slate-100',
                  text: 'text-slate-600',
                  iconPath: <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />,
                },
                {
                  id: 'Gold',
                  label: 'Gold Plan',
                  subtitle: 'Gold & Diamond',
                  bg: 'bg-amber-50',
                  text: 'text-amber-600',
                  iconPath: <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />,
                },
                {
                  id: 'Diamond',
                  label: 'Diamond Plan',
                  subtitle: 'Diamond exclusive',
                  bg: 'bg-[#faf5ff]',
                  text: 'text-[#a855f7]',
                  iconPath: <path d="M6 3h12l4 6-10 13L2 9z" />,
                },
              ].map((plan) => {
                const isSelected = selectedPlan === plan.id;
                return (
                  <div
                    key={plan.id}
                    onClick={() => setSelectedPlan(plan.id)}
                    className={`bg-white rounded-[0.6vw] p-[1vw] border transition cursor-pointer flex items-center justify-between shadow-2xs ${
                      isSelected
                        ? 'border-[#eb4b36] ring-1 ring-[#eb4b36]'
                        : 'border-gray-200/80 hover:border-gray-300'
                    }`}
                  >
                    <div className="flex items-center gap-[0.7vw]">
                      <div className={`w-[2vw] h-[2vw] rounded-full ${plan.bg} ${plan.text} flex items-center justify-center shrink-0`}>
                        <svg className="w-[1vw] h-[1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          {plan.iconPath}
                        </svg>
                      </div>
                      <div>
                        <h4 className="text-[0.85vw] font-semibold text-gray-900 leading-tight">
                          {plan.label}
                        </h4>
                        <p className="text-[0.68vw] text-gray-400 mt-[0.1vw]">
                          {plan.subtitle}
                        </p>
                      </div>
                    </div>

                    <div
                      className={`w-[1.2vw] h-[1.2vw] rounded-full flex items-center justify-center border shrink-0 ${
                        isSelected
                          ? 'bg-[#eb4b36] border-[#eb4b36] text-white'
                          : 'border-gray-300'
                      }`}
                    >
                      {isSelected && (
                        <svg className="w-[0.7vw] h-[0.7vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Footer Publishing Actions */}
      {(() => {
        const hasPendingDesignerCorrections =
          isDesignerTemplate &&
          (Boolean(template?.hasCorrections) ||
            (Array.isArray(template?.corrections) &&
              template.corrections.some(
                (c) => c && c.status !== 'Resolved' && c.status !== 'Completed'
              )));

        return (
      <div className="flex items-center justify-between pt-[0.4vw]">
        {/* Info label on left */}
        <div className="flex items-center gap-[0.4vw] text-[0.78vw] text-gray-500">
          <svg className="w-[0.9vw] h-[0.9vw] text-gray-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
          <span>
            {isDesignerTemplate
              ? template?.status === 'Approved'
                ? 'This template has been approved by both Admin and Super Admin.'
                : template?.status === 'Rejected'
                ? isSuperAdmin
                  ? 'This template was rejected. The Admin will send the corrections to the designer.'
                  : 'Rejected by Super Admin. View the rejection reason above and create corrections for the Designer in Section 01.'
                : isPreviewOnly
                ? template?.hasCorrections
                  ? 'Preview only: the designer is working on the corrections from the Admin.'
                  : 'Preview only: the Admin is reviewing this template. You can approve or reject it after the Admin approves.'
                : hasPendingDesignerCorrections
                ? 'Waiting for designer to complete corrections marked in Section 01 before approval.'
                : template?.status === 'Admin Approved'
                ? isSuperAdmin
                  ? 'Admin approved this template. Review the preview above, then Approve (publishes to library) or Reject.'
                  : 'Approved by Admin. Waiting for Super Admin final approval.'
                : 'Review it in Section 01 above, send corrections, or Approve & Send to Super Admin below.'
              : 'Publish this template to make it available to users in the Templates library.'}
          </span>
        </div>

        {/* Buttons on right */}
        <div className="flex items-center gap-[0.65vw]">
          {!isPreviewOnly && (
          <button
            type="button"
            disabled={saving || deleting}
            onClick={() => setDeleteConfirmOpen(true)}
            className="inline-flex items-center justify-center gap-[0.45vw] px-[1vw] py-[0.5vw] rounded-[0.5vw] bg-white hover:bg-red-50 border border-red-200 hover:border-red-300 text-[0.76vw] font-medium text-red-600 shadow-xs transition active:scale-[0.99] cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-[0.9vw] h-[0.9vw] shrink-0" />
            <span>{isDesignerTemplate ? 'Delete Template' : 'Delete Book'}</span>
          </button>
          )}

          {isSuperAdmin && !isPreviewOnly && (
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
          )}

          {isDesignerTemplate ? (
            template?.status === 'Approved' ? (
              isSuperAdmin ? (
                template?.isPublished ? (
                  <button
                    type="button"
                    disabled={saving || deleting}
                    onClick={() => handleTogglePublishDesignerTemplate(false)}
                    className="inline-flex items-center justify-center gap-[0.45vw] px-[1vw] py-[0.5vw] rounded-[0.5vw] bg-white hover:bg-slate-50 border border-slate-300 text-[0.76vw] font-medium text-slate-700 shadow-xs transition active:scale-[0.99] cursor-pointer disabled:opacity-50"
                  >
                    <span>{saving ? 'Updating...' : 'Unpublish Template'}</span>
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
                  <>
                    <button
                      type="button"
                      disabled={saving || deleting}
                      onClick={handleReopenDesignerTemplateForCorrection}
                      className="inline-flex items-center justify-center gap-[0.45vw] px-[1.1vw] py-[0.5vw] rounded-[0.5vw] bg-amber-50 hover:bg-amber-100 border border-amber-300 text-[0.76vw] font-medium text-amber-800 shadow-xs transition active:scale-[0.99] cursor-pointer disabled:opacity-50"
                    >
                      <span>{saving ? 'Updating...' : 'Correction'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving || deleting}
                      onClick={() => handleTogglePublishDesignerTemplate(true)}
                      className="inline-flex items-center justify-center gap-[0.45vw] px-[1.1vw] py-[0.5vw] rounded-[0.5vw] bg-[#F05338] hover:bg-[#d94127] text-[0.76vw] font-medium text-white shadow-xs transition active:scale-[0.99] cursor-pointer disabled:opacity-50"
                    >
                      <span>{saving ? 'Publishing...' : 'Publish This Template'}</span>
                      <svg className="w-[0.9vw] h-[0.9vw] text-white shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                        <polyline points="9 3 9 21" />
                      </svg>
                    </button>
                  </>
                )
              ) : (
                <span className="inline-flex items-center justify-center gap-[0.4vw] px-[1.1vw] py-[0.5vw] rounded-[0.5vw] bg-emerald-50 border border-emerald-200 text-[0.76vw] font-semibold text-emerald-700">
                  {template?.isPublished ? 'Published ✓' : 'Approved (Not Published)'}
                </span>
              )
            ) : template?.status === 'Rejected' ? (
              <span className="inline-flex items-center justify-center gap-[0.4vw] px-[1.1vw] py-[0.5vw] rounded-[0.5vw] bg-red-50 border border-red-200 text-[0.76vw] font-semibold text-red-600">
                Template Rejected
              </span>
            ) : template?.status === 'Admin Approved' ? (
              isSuperAdmin ? (
                <>
                  <button
                    type="button"
                    disabled={saving || deleting}
                    onClick={() => setRejectModalOpen(true)}
                    className="inline-flex items-center justify-center gap-[0.45vw] px-[1.1vw] py-[0.5vw] rounded-[0.5vw] bg-white hover:bg-red-50 border border-red-200 hover:border-red-300 text-[0.76vw] font-medium text-red-600 shadow-xs transition active:scale-[0.99] cursor-pointer disabled:opacity-50"
                  >
                    <span>Reject</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving || deleting || hasPendingDesignerCorrections}
                    onClick={handleApproveDesignerTemplate}
                    title={
                      hasPendingDesignerCorrections
                        ? 'Pending corrections must be resolved or resubmitted by the designer before approving'
                        : 'Approve and publish this template'
                    }
                    className="inline-flex items-center justify-center gap-[0.45vw] px-[1.1vw] py-[0.5vw] rounded-[0.5vw] bg-[#10b981] hover:bg-[#059669] text-[0.76vw] font-medium text-white shadow-xs transition active:scale-[0.99] cursor-pointer disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed"
                  >
                    <span>{saving ? 'Approving...' : 'Approve Template'}</span>
                  </button>
                </>
              ) : (
                <span className="inline-flex items-center justify-center gap-[0.4vw] px-[1.1vw] py-[0.5vw] rounded-[0.5vw] bg-indigo-50 border border-indigo-200 text-[0.76vw] font-semibold text-indigo-700">
                  Admin Approved (Awaiting Super Admin)
                </span>
              )
            ) : !isSuperAdmin ? (
              <button
                type="button"
                disabled={saving || deleting || hasPendingDesignerCorrections}
                onClick={handleAdminApproveDesignerTemplate}
                title={
                  hasPendingDesignerCorrections
                    ? 'Pending corrections must be resolved or resubmitted by the designer before approving'
                    : 'Approve and forward to Super Admin'
                }
                className="inline-flex items-center justify-center gap-[0.45vw] px-[1.1vw] py-[0.5vw] rounded-[0.5vw] bg-[#10b981] hover:bg-[#059669] text-[0.76vw] font-medium text-white shadow-xs transition active:scale-[0.99] cursor-pointer disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed"
              >
                <span>{saving ? 'Approving...' : 'Approve & Send to Super Admin'}</span>
              </button>
            ) : (
              <span className="inline-flex items-center justify-center gap-[0.4vw] px-[1.1vw] py-[0.5vw] rounded-[0.5vw] bg-amber-50 border border-amber-200 text-[0.76vw] font-semibold text-amber-700">
                {template?.hasCorrections ? 'With Designer' : 'Awaiting Admin Review'}
              </span>
            )
          ) : isPublished ? (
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
        );
      })()}

      {/* Delete Book Confirmation Modal */}
      <AlertModal
        isOpen={deleteConfirmOpen}
        onClose={() => !deleting && setDeleteConfirmOpen(false)}
        onConfirm={handleDeleteTemplate}
        type="danger"
        title="Delete Book Template"
        message={`Are you sure you want to permanently delete "${template?.title || template?.name || templateNameInput || 'this book'}"? This action cannot be undone.`}
        showCancel
        confirmText="Delete"
        cancelText="Cancel"
        isLoading={deleting}
      />

      {/* Super Admin Reject Template Modal */}
      {rejectModalOpen && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/40 backdrop-blur-[1px] p-[1.11vw]">
          <div className="w-full max-w-[30vw] bg-white rounded-[0.8vw] shadow-xl border border-slate-200 p-[1.39vw] space-y-[1.11vw]">
            <div>
              <h3 className="text-[1.1vw] font-semibold text-slate-900">Reject Designer Template</h3>
              <p className="text-[0.8vw] text-slate-500 mt-[0.28vw]">
                Provide a reason for rejecting "{template?.title || template?.name || templateNameInput || 'this template'}". This reason will be shown to the creator.
              </p>
            </div>
            <div>
              <label className="block text-[0.78vw] font-medium text-slate-700 mb-[0.35vw]">
                Reason for Rejection <span className="text-red-500">*</span>
              </label>
              <textarea
                autoFocus
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                rows={3}
                placeholder="Enter rejection reason..."
                className="w-full rounded-[0.55vw] border border-slate-300 px-[0.83vw] py-[0.56vw] text-[0.85vw] text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-200 focus:border-red-400"
              />
            </div>
            <div className="flex items-center justify-end gap-[0.56vw]">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setRejectModalOpen(false);
                  setRejectReason('');
                }}
                className="px-[1.11vw] py-[0.56vw] rounded-[0.55vw] border border-slate-200 text-[0.8vw] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || !rejectReason.trim()}
                onClick={handleRejectDesignerTemplate}
                className="px-[1.11vw] py-[0.56vw] rounded-[0.55vw] bg-red-600 hover:bg-red-700 text-[0.8vw] font-medium text-white cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? 'Rejecting...' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
