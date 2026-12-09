import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import AdminHeaderActions from '../../components/AdminHeaderActions';
import CustomScrollbar from '../../components/CustomScrollbar';
import DesignerTemplateThumbnail from '../../components/DesignerTemplateThumbnail';
import DesignerTemplateModal from '../../components/DesignerTemplateModal';
import { useDesignerTemplates } from '../../context/DesignerTemplatesContext';
import { useAdmin } from '../../context/AdminContext';
import { openFrontendPageEditor } from '../../utils/editorRedirect';

const FILTER_OPTIONS = [
  'All Templates',
  'Draft',
  'Under Review',
  'Corrections',
  'Product Based',
  'Product Catalogue',
  'Business',
  'Portfolio',
];

const SORT_OPTIONS = ['Newest First', 'Oldest First', 'Name (A-Z)'];

/**
 * Designer My Templates view (/designer/my-templates).
 * Displays the designer's draft, under-review, and correction-flagged templates
 * with search, filter, sort, create modal, and per-item actions.
 */
export default function DesignerMyTemplatesPage() {
  const navigate = useNavigate();
  const {
    templates,
    nextTemplateCode,
    isLoading,
    error,
    createTemplate,
    updateTemplate,
    deleteTemplate,
    submitTemplate,
    sendToCorrection,
    approveTemplate,
  } = useDesignerTemplates();
  const { adminUser, hasPermission, showToast } = useAdmin();
  const canReview = Boolean(adminUser?.isSuperAdmin || hasPermission('Template Management'));

  const [search, setSearch] = useState('');
  const [filterBy, setFilterBy] = useState('All Templates');
  const [sortBy, setSortBy] = useState('Newest First');
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [correctionPreview, setCorrectionPreview] = useState(null);
  const [sendCorrectionTarget, setSendCorrectionTarget] = useState(null);
  const [sendCorrectionNote, setSendCorrectionNote] = useState('');
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 7;

  const controlsRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (controlsRef.current && !controlsRef.current.contains(e.target)) {
        setFilterOpen(false);
        setSortOpen(false);
      }
      if (!e.target.closest('[data-template-menu]')) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // My Templates lists active workspace items (Draft, Under Review, Corrections)
  const myTemplates = useMemo(() => {
    const base = (Array.isArray(templates) ? templates : []).filter(
      (item) => item && item.status !== 'Approved'
    );

    const filtered = base.filter((item) => {
      if (filterBy === 'Draft' && item.status !== 'Draft') return false;
      if (filterBy === 'Under Review' && item.status !== 'Under Review') return false;
      if (filterBy === 'Corrections' && !item.hasCorrections) return false;
      if (
        ['Product Based', 'Product Catalogue', 'Business', 'Portfolio'].includes(filterBy) &&
        item.category !== filterBy
      ) {
        return false;
      }

      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          String(item.title || '').toLowerCase().includes(q) ||
          String(item.templateCode || '').toLowerCase().includes(q) ||
          String(item.category || '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'Name (A-Z)') {
        return String(a.title || '').localeCompare(String(b.title || ''));
      }
      if (sortBy === 'Oldest First') {
        return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
      }
      return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });
  }, [templates, filterBy, sortBy, search]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, filterBy, sortBy]);

  const totalPages = Math.ceil(myTemplates.length / pageSize) || 1;
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedTemplates = useMemo(
    () => myTemplates.slice(startIndex, startIndex + pageSize),
    [myTemplates, startIndex, pageSize]
  );

  const pageItems = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages = [1];
    if (safeCurrentPage > 3) pages.push('...');
    for (
      let i = Math.max(2, safeCurrentPage - 1);
      i <= Math.min(totalPages - 1, safeCurrentPage + 1);
      i++
    ) {
      pages.push(i);
    }
    if (safeCurrentPage < totalPages - 2) pages.push('...');
    pages.push(totalPages);
    return pages;
  }, [safeCurrentPage, totalPages]);

  const renderStatusBadge = (item) => {
    if (item.hasCorrections) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setCorrectionPreview(item);
          }}
          className="inline-block whitespace-nowrap px-[1.1vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#fee2e2] text-[#ef4444] hover:bg-[#fecaca] transition cursor-pointer"
          title="Click to view correction note"
        >
          Corrections
        </button>
      );
    }
    if (item.status === 'Under Review') {
      return (
        <span className="inline-block whitespace-nowrap px-[1.1vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#e6f3ff] text-[#2196f3]">
          Under Review
        </span>
      );
    }
    return (
      <span className="inline-block whitespace-nowrap px-[1.1vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#f3f4f6] text-[#6b7280]">
        {item.status || 'Draft'}
      </span>
    );
  };

  const handleSaveTemplate = async (payload) => {
    try {
      if (editingTemplate) {
        await updateTemplate(editingTemplate.id, {
          ...payload,
          hasCorrections: payload.status === 'Under Review' ? false : editingTemplate.hasCorrections,
        });
        showToast('Template updated successfully.', 'success');
        setEditingTemplate(null);
        return;
      }

      const created = await createTemplate(payload);
      setEditingTemplate(null);
      if (created) {
        openFrontendPageEditor(created, { isNew: true, navigate });
      }
    } catch (err) {
      showToast(
        err?.response?.data?.message || err?.message || 'Failed to save template.',
        'error'
      );
      throw err;
    }
  };

  return (
    <div className="w-full h-[calc(100vh-4vw)] flex flex-col gap-[1vw] font-sans text-slate-800 antialiased overflow-hidden">
      {/* Top Header */}
      <div className="flex items-start justify-between shrink-0">
        <div>
          <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
            My Templates
          </h1>
          <p className="text-[0.76vw] text-slate-600 font-normal mt-[0.1vw]">
            Manage and edit your Flipbook templates.
          </p>
        </div>

        <AdminHeaderActions />
      </div>

      {/* Main Card Container (matching TemplateManagementPage) */}
      <div className="flex-1 min-h-0 flex flex-col bg-white rounded-[0.75vw] border border-slate-200/90 p-[1.1vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] gap-[0.85vw]">
        {/* Controls Bar: Search, Create, Filter, Sort */}
        <div
          ref={controlsRef}
          className="flex flex-col md:flex-row md:items-center justify-between gap-[0.8vw] shrink-0"
        >
          {/* Left: Search + Create New Template */}
          <div className="flex items-center gap-[0.7vw] flex-wrap">
            <div className="relative w-full md:w-[24vw]">
              <svg
                className="absolute left-[0.85vw] top-1/2 -translate-y-1/2 w-[0.95vw] h-[0.95vw] text-[#F05338] pointer-events-none"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Id, Name..."
                className="w-full pl-[2.4vw] pr-[1vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all font-normal shadow-xs"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingTemplate(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-[0.4vw] px-[0.95vw] py-[0.45vw] bg-[#F05338] hover:bg-[#d94127] text-white rounded-[0.55vw] text-[0.76vw] font-medium shadow-xs transition-all cursor-pointer active:scale-95 shrink-0"
            >
              <svg
                className="w-[0.85vw] h-[0.85vw]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span>Create New Template</span>
            </button>
          </div>

          {/* Right: Filter & Sort */}
          <div className="flex items-center gap-[0.7vw] flex-wrap">
            {/* Filter by Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setFilterOpen((prev) => !prev);
                  setSortOpen(false);
                }}
                className={`inline-flex items-center gap-[0.45vw] px-[0.9vw] py-[0.42vw] text-[0.76vw] font-medium bg-white border-[1.5px] rounded-[0.55vw] transition-all cursor-pointer shadow-xs select-none ${
                  filterOpen
                    ? 'border-[#F05338] ring-2 ring-[#F05338]/20 text-slate-800'
                    : 'border-slate-300 hover:border-slate-400 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <svg
                  className="w-[0.9vw] h-[0.9vw] text-[#F05338] shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                </svg>
                <span className="text-slate-500 font-normal">Filter:</span>
                <span className="font-medium text-slate-800">{filterBy}</span>
                <svg
                  className="w-[0.75vw] h-[0.75vw] text-slate-400 ml-[0.1vw]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {filterOpen && (
                <div className="absolute right-0 mt-[0.4vw] w-[12vw] bg-white border border-slate-200 rounded-[0.55vw] shadow-[0_6px_24px_rgba(0,0,0,0.08)] py-[0.35vw] px-[0.3vw] z-30 text-[0.76vw]">
                  {FILTER_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        setFilterBy(opt);
                        setFilterOpen(false);
                      }}
                      className={`w-full text-left px-[0.8vw] py-[0.42vw] rounded-[0.4vw] transition-colors cursor-pointer ${
                        filterBy === opt
                          ? 'text-[#F05338] font-medium bg-orange-50/60'
                          : 'text-slate-700 hover:bg-slate-50 font-normal'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Sort by Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setSortOpen((prev) => !prev);
                  setFilterOpen(false);
                }}
                className={`inline-flex items-center gap-[0.45vw] px-[0.9vw] py-[0.42vw] text-[0.76vw] font-medium bg-white border-[1.5px] rounded-[0.55vw] transition-all cursor-pointer shadow-xs select-none ${
                  sortOpen
                    ? 'border-[#F05338] ring-2 ring-[#F05338]/20 text-slate-800'
                    : 'border-slate-300 hover:border-slate-400 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <svg
                  className="w-[0.9vw] h-[0.9vw] text-[#F05338] shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <line x1="4" y1="6" x2="11" y2="6" />
                  <line x1="4" y1="12" x2="9" y2="12" />
                  <line x1="4" y1="18" x2="7" y2="18" />
                  <polyline points="15 15 18 18 21 15" />
                  <line x1="18" y1="6" x2="18" y2="18" />
                </svg>
                <span className="text-slate-500 font-normal">Sort:</span>
                <span className="font-medium text-slate-800">{sortBy}</span>
                <svg
                  className="w-[0.75vw] h-[0.75vw] text-slate-400 ml-[0.1vw]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {sortOpen && (
                <div className="absolute right-0 mt-[0.4vw] w-[11vw] bg-white border border-slate-200 rounded-[0.55vw] shadow-[0_6px_24px_rgba(0,0,0,0.08)] py-[0.35vw] px-[0.3vw] z-30 text-[0.76vw]">
                  {SORT_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        setSortBy(opt);
                        setSortOpen(false);
                      }}
                      className={`w-full text-left px-[0.8vw] py-[0.42vw] rounded-[0.4vw] transition-colors cursor-pointer ${
                        sortBy === opt
                          ? 'text-[#F05338] font-medium bg-orange-50/60'
                          : 'text-slate-700 hover:bg-slate-50 font-normal'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Inner Table Frame */}
        <div className="flex-1 min-h-0 border border-slate-200 rounded-[0.65vw] overflow-hidden flex flex-col">
          <table className="w-full table-fixed text-left border-collapse text-[0.76vw] shrink-0">
            <colgroup>
              <col className="w-[8%]" />
              <col className="w-[18%]" />
              <col className="w-[11%]" />
              <col className="w-[13%]" />
              <col className="w-[9%]" />
              <col className="w-[14%]" />
              <col className="w-[18%]" />
              <col className="w-[9%]" />
            </colgroup>
            <thead className="bg-slate-50">
              <tr className="bg-slate-50/80 text-slate-600 font-semibold text-[0.72vw] border-b border-slate-200 tracking-wide uppercase">
                <th className="py-[0.7vw] px-[1.5vw]">Template</th>
                <th className="py-[0.7vw] px-[1.2vw]">Template Name</th>
                <th className="py-[0.7vw] px-[1.2vw]">Template ID</th>
                <th className="py-[0.7vw] px-[1.2vw]">Category</th>
                <th className="py-[0.7vw] px-[1.2vw]">Pages</th>
                <th className="py-[0.7vw] px-[1.2vw] text-center">Status</th>
                <th className="py-[0.7vw] px-[1.2vw]">Created</th>
                <th className="py-[0.7vw] px-[1vw] text-center">Action</th>
              </tr>
            </thead>
          </table>
          <CustomScrollbar direction="vertical" className="flex-1 min-h-0">
            <table className="w-full table-fixed text-left border-collapse text-[0.76vw]">
              <colgroup>
                <col className="w-[8%]" />
                <col className="w-[18%]" />
                <col className="w-[11%]" />
                <col className="w-[13%]" />
                <col className="w-[9%]" />
                <col className="w-[14%]" />
                <col className="w-[18%]" />
                <col className="w-[9%]" />
              </colgroup>
              <tbody className="divide-y divide-slate-100 text-[0.76vw] font-normal text-slate-700">
                {isLoading ? (
                  <tr>
                    <td colSpan={8} className="py-[3vw] text-center text-slate-500">
                      Loading templates...
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td colSpan={8} className="py-[3vw] text-center text-red-500">
                      {error}
                    </td>
                  </tr>
                ) : paginatedTemplates.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-[3vw] text-center text-slate-500">
                      No templates found. Try adjusting your search or create a new template.
                    </td>
                  </tr>
                ) : (
                  paginatedTemplates.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => openFrontendPageEditor(item, { isNew: !item.bookVId, navigate })}
                      className="group hover:bg-[#fafafa] transition-colors duration-150 cursor-pointer"
                    >
                      <td className="py-[1.05vw] px-[1.5vw]">
                        <DesignerTemplateThumbnail
                          title={item.title}
                          accentColor={item.accentColor}
                          thumbnailUrl={item.thumbnailUrl}
                          className="w-[3.2vw] h-[2.3vw]"
                        />
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] font-medium text-[#111827] truncate">
                        {item.title}
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                        {item.templateCode}
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                        {item.category}
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                        {item.pages} Pages
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-center">
                        {renderStatusBadge(item)}
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                        <div className="inline-flex items-center gap-[0.45vw] whitespace-nowrap">
                          <FileText className="w-[0.95vw] h-[0.95vw] text-[#F05338] shrink-0" />
                          <span>Created : {item.createdLabel || item.updatedLabel}</span>
                        </div>
                      </td>
                      <td className="py-[1.05vw] px-[1vw] text-center" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center justify-center relative" data-template-menu>
                          <button
                            type="button"
                            onClick={() =>
                              setOpenMenuId((prev) => (prev === item.id ? null : item.id))
                            }
                            className="w-[2vw] h-[2vw] min-w-[28px] min-h-[28px] rounded-[0.45vw] border border-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-50 transition cursor-pointer"
                            title="More Actions"
                          >
                            <svg className="w-[0.9vw] h-[0.9vw]" viewBox="0 0 24 24" fill="currentColor">
                              <circle cx="12" cy="5" r="1.8" />
                              <circle cx="12" cy="12" r="1.8" />
                              <circle cx="12" cy="19" r="1.8" />
                            </svg>
                          </button>

                          {openMenuId === item.id && (
                            <div className="absolute right-0 top-full mt-[0.35vw] w-[11.5vw] bg-white border border-slate-200 rounded-[0.55vw] shadow-[0_6px_24px_rgba(0,0,0,0.08)] py-[0.3vw] px-[0.25vw] z-30 text-[0.76vw] text-left">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  openFrontendPageEditor(item, { isNew: !item.bookVId, navigate });
                                }}
                                className="w-full text-left px-[0.8vw] py-[0.42vw] rounded-[0.4vw] text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                Edit
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setEditingTemplate(item);
                                  setModalOpen(true);
                                }}
                                className="w-full text-left px-[0.8vw] py-[0.42vw] rounded-[0.4vw] text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                Edit Details
                              </button>

                              {item.hasCorrections ? (
                                <button
                                  type="button"
                                  disabled={isActionLoading}
                                  onClick={async () => {
                                    setOpenMenuId(null);
                                    try {
                                      setIsActionLoading(true);
                                      await submitTemplate(item.id, { isCorrectionSubmission: true });
                                      showToast('Updated corrections submitted to Admin.', 'success');
                                    } catch (err) {
                                      showToast(
                                        err?.response?.data?.message || 'Failed to submit corrections.',
                                        'error'
                                      );
                                    } finally {
                                      setIsActionLoading(false);
                                    }
                                  }}
                                  className="w-full text-left px-[0.8vw] py-[0.42vw] rounded-[0.4vw] text-[#22A559] hover:bg-emerald-50 font-medium cursor-pointer"
                                >
                                  Submit Correction
                                </button>
                              ) : item.status === 'Draft' ? (
                                <button
                                  type="button"
                                  disabled={isActionLoading}
                                  onClick={async () => {
                                    setOpenMenuId(null);
                                    try {
                                      setIsActionLoading(true);
                                      await submitTemplate(item.id);
                                      showToast('Template submitted for review.', 'success');
                                    } catch (err) {
                                      showToast(
                                        err?.response?.data?.message || 'Failed to submit template.',
                                        'error'
                                      );
                                    } finally {
                                      setIsActionLoading(false);
                                    }
                                  }}
                                  className="w-full text-left px-[0.8vw] py-[0.42vw] rounded-[0.4vw] text-[#2196f3] hover:bg-blue-50 cursor-pointer"
                                >
                                  Submit for Review
                                </button>
                              ) : null}

                              <button
                                type="button"
                                disabled={isActionLoading}
                                onClick={async () => {
                                  setOpenMenuId(null);
                                  try {
                                    setIsActionLoading(true);
                                    await deleteTemplate(item.id);
                                    showToast('Template deleted.', 'info');
                                  } catch (err) {
                                    showToast(
                                      err?.response?.data?.message || 'Failed to delete template.',
                                      'error'
                                    );
                                  } finally {
                                    setIsActionLoading(false);
                                  }
                                }}
                                className="w-full text-left px-[0.8vw] py-[0.42vw] rounded-[0.4vw] text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CustomScrollbar>
        </div>

        {/* Pagination Controls (matching TemplateManagementPage) */}
        <div className="flex items-center justify-between text-[0.74vw] text-slate-600 pt-[0.2vw] shrink-0">
          <span>
            Showing {myTemplates.length > 0 ? startIndex + 1 : 0}–
            {Math.min(startIndex + pageSize, myTemplates.length)} of {myTemplates.length} Templates
          </span>

          <div className="flex items-center gap-[0.3vw]">
            <button
              type="button"
              disabled={safeCurrentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className={`w-[1.75vw] h-[1.75vw] min-w-[26px] min-h-[26px] rounded-[0.35vw] flex items-center justify-center text-[0.8vw] font-medium transition-colors ${
                safeCurrentPage <= 1
                  ? 'text-slate-300 cursor-not-allowed bg-slate-50'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer'
              }`}
              aria-label="Previous page"
            >
              <ChevronLeft className="w-[0.9vw] h-[0.9vw]" />
            </button>

            {pageItems.map((page, i) => (
              <button
                key={i}
                type="button"
                disabled={page === '...'}
                onClick={() => typeof page === 'number' && setCurrentPage(page)}
                className={`w-[1.75vw] h-[1.75vw] min-w-[26px] min-h-[26px] rounded-[0.35vw] flex items-center justify-center text-[0.76vw] font-medium transition-colors ${
                  page === '...'
                    ? 'cursor-default text-slate-400'
                    : safeCurrentPage === page
                    ? 'bg-[#F05338] text-white shadow-xs cursor-pointer'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer'
                }`}
              >
                {page}
              </button>
            ))}

            <button
              type="button"
              disabled={safeCurrentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className={`w-[1.75vw] h-[1.75vw] min-w-[26px] min-h-[26px] rounded-[0.35vw] flex items-center justify-center text-[0.8vw] font-medium transition-colors ${
                safeCurrentPage >= totalPages
                  ? 'text-slate-300 cursor-not-allowed bg-slate-50'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer'
              }`}
              aria-label="Next page"
            >
              <ChevronRight className="w-[0.9vw] h-[0.9vw]" />
            </button>
          </div>
        </div>
      </div>

      {/* Create / Edit Template Modal */}
      <DesignerTemplateModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingTemplate(null);
        }}
        onSave={handleSaveTemplate}
        initialTemplate={editingTemplate}
        defaultTemplateCode={nextTemplateCode}
      />

      {/* Send to Correction Modal */}
      {sendCorrectionTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-[420px] bg-white rounded-[0.85vw] shadow-xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Send to Correction</h3>
              <button
                type="button"
                onClick={() => {
                  setSendCorrectionTarget(null);
                  setSendCorrectionNote('');
                }}
                className="text-xs text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-slate-500">
              {sendCorrectionTarget.title} ({sendCorrectionTarget.templateCode})
            </p>
            <textarea
              rows={3}
              value={sendCorrectionNote}
              onChange={(e) => setSendCorrectionNote(e.target.value)}
              placeholder="Enter correction note (optional)..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-700 focus:outline-none focus:border-[#F05338]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setSendCorrectionTarget(null);
                  setSendCorrectionNote('');
                }}
                className="px-4 py-2 rounded-[0.5vw] text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isActionLoading}
                onClick={async () => {
                  try {
                    setIsActionLoading(true);
                    await sendToCorrection(
                      sendCorrectionTarget.id,
                      sendCorrectionNote.trim() || 'Marked for layout and design corrections.'
                    );
                    showToast('Template sent to correction.', 'warning');
                    setSendCorrectionTarget(null);
                    setSendCorrectionNote('');
                  } catch (err) {
                    showToast(
                      err?.response?.data?.message || 'Failed to send template to correction.',
                      'error'
                    );
                  } finally {
                    setIsActionLoading(false);
                  }
                }}
                className="px-4 py-2 rounded-[0.5vw] text-xs font-medium bg-[#F05338] text-white hover:bg-[#d94127] disabled:opacity-60 cursor-pointer"
              >
                {isActionLoading ? 'Sending...' : 'Send to Correction'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Correction Note Modal */}
      {correctionPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-[420px] bg-white rounded-[0.85vw] shadow-xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Correction Notes</h3>
              <button
                type="button"
                onClick={() => setCorrectionPreview(null)}
                className="text-xs text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-slate-500">
              {correctionPreview.title} ({correctionPreview.templateCode})
            </p>
            {Array.isArray(correctionPreview.corrections) && correctionPreview.corrections.length > 0 ? (
              <div className="max-h-[260px] overflow-y-auto space-y-2.5 pr-1">
                {correctionPreview.corrections.filter(Boolean).map((c, idx) => (
                  <div
                    key={c?.id || idx}
                    className="p-3 rounded-xl bg-red-50/70 border border-red-200 text-xs text-slate-700 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#F5B82E] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                          {String(c?.label || String.fromCharCode(65 + idx))}
                        </span>
                        <span className="font-semibold text-slate-800">
                          {String(c?.pageLabel || `Page ${(Number(c?.pageIndex) || 0) + 1}`)}
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-100 text-amber-800">
                        {String(c?.status || 'Pending')}
                      </span>
                    </div>
                    {c?.text && <p className="text-red-700 leading-relaxed">{String(c.text)}</p>}
                    {Array.isArray(c?.references) && c.references.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap pt-1">
                        {c.references.filter((r) => r && r.url).map((r, rIdx) => (
                          <a
                            key={`${r.name || 'ref'}-${rIdx}`}
                            href={r.url}
                            target="_blank"
                            rel="noreferrer"
                            className="w-10 h-10 rounded border border-red-200 overflow-hidden block bg-white"
                          >
                            <img src={r.url} alt={r.name || 'Reference'} className="w-full h-full object-cover" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                {correctionPreview.correctionNote || 'Reviewer requested layout refinements.'}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = correctionPreview;
                  setCorrectionPreview(null);
                  setEditingTemplate(target);
                  setModalOpen(true);
                }}
                className="px-4 py-2 rounded-[0.5vw] text-xs font-medium bg-[#F05338] text-white hover:bg-[#d94127] cursor-pointer"
              >
                Edit &amp; Resubmit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
