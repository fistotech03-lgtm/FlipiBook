import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Copy, Eye } from 'lucide-react';
import AdminHeaderActions from '../../components/AdminHeaderActions';
import { CustomScrollbar } from '@shared/ui';
import DesignerTemplateThumbnail from '../../components/DesignerTemplateThumbnail';
import { useDesignerTemplates } from '../../context/DesignerTemplatesContext';
import { useAdmin } from '../../context/AdminContext';
import { injectFonts, loadFontsUsedIn } from '../../editor/config/fonts';

const CATEGORY_FILTERS = ['All Templates', 'Product Catalogue', 'Business', 'Portfolio', 'Brochure', 'Magazine'];
const SORT_OPTIONS = ['Newest First', 'Oldest First', 'Name (A-Z)'];

/**
 * Designer Approved Templates view (/designer/approved-templates).
 * Displays templates approved by Super Admin for production use.
 */
export default function DesignerApprovedTemplatesPage() {
  const navigate = useNavigate();
  const { templates, isLoading, error, duplicateTemplate } = useDesignerTemplates();
  const { showToast } = useAdmin();
  const [cloningId, setCloningId] = useState(null);

  const [search, setSearch] = useState('');
  const [filterBy, setFilterBy] = useState('All Templates');
  const [sortBy, setSortBy] = useState('Newest First');
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [previewItem, setPreviewItem] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 7;

  useEffect(() => {
    injectFonts();
  }, []);

  useEffect(() => {
    if (!Array.isArray(previewItem?.pagesData)) return;
    previewItem.pagesData.forEach((p) => {
      if (p?.html) loadFontsUsedIn(p.html);
    });
  }, [previewItem]);

  const controlsRef = useRef(null);

  const handleOpenPreview = (item) => {
    if (item?.bookVId) {
      window.open(`/preview?v_id=${encodeURIComponent(item.bookVId)}&source=backend`, '_blank');
      return;
    }
    setPreviewItem(item);
  };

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
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setFilterOpen(false);
        setSortOpen(false);
        setOpenMenuId(null);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const approvedTemplates = useMemo(() => {
    const base = templates.filter((item) => item.status === 'Approved');

    const filtered = base.filter((item) => {
      if (filterBy !== 'All Templates' && item.category !== filterBy) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          item.templateCode.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'Name (A-Z)') return a.title.localeCompare(b.title);
      if (sortBy === 'Oldest First') return new Date(a.createdAt) - new Date(b.createdAt);
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
  }, [templates, filterBy, sortBy, search]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, filterBy, sortBy]);

  const totalPages = Math.ceil(approvedTemplates.length / pageSize) || 1;
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedTemplates = useMemo(
    () => approvedTemplates.slice(startIndex, startIndex + pageSize),
    [approvedTemplates, startIndex, pageSize]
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

  return (
    <div className="w-full h-[calc(100vh-4vw)] flex flex-col gap-[1vw] font-sans text-slate-800 antialiased overflow-hidden">
      {/* Top Header */}
      <div className="flex items-start justify-between shrink-0">
        <div>
          <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
            Approved Templates
          </h1>
          <p className="text-[0.76vw] text-slate-600 font-normal mt-[0.1vw]">
            Templates approved and published to FlipiBook.
          </p>
        </div>

        <AdminHeaderActions />
      </div>

      {/* Main Card Container (matching TemplateManagementPage) */}
      <div className="flex-1 min-h-0 flex flex-col bg-white rounded-[0.75vw] border border-slate-200/90 p-[1.1vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] gap-[0.85vw]">
        {/* Controls Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-[0.8vw] shrink-0">
          {/* Search Input */}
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

          {/* Filter & Sort */}
          <div ref={controlsRef} className="flex items-center gap-[0.7vw] flex-wrap">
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
                <svg className="w-[0.75vw] h-[0.75vw] text-slate-400 ml-[0.1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {filterOpen && (
                <div className="absolute right-0 mt-[0.4vw] w-[12vw] bg-white border border-slate-200 rounded-[0.55vw] shadow-[0_6px_24px_rgba(0,0,0,0.08)] py-[0.35vw] px-[0.3vw] z-30 text-[0.76vw]">
                  {CATEGORY_FILTERS.map((opt) => (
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
                <svg className="w-[0.75vw] h-[0.75vw] text-slate-400 ml-[0.1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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

        {/* Inner Table Frame (matching TemplateManagementPage) */}
        <div className="flex-1 min-h-0 border border-slate-200 rounded-[0.65vw] overflow-hidden flex flex-col">
          <table className="w-full table-fixed text-left border-collapse text-[0.76vw] shrink-0">
            <colgroup>
              <col className="w-[9%]" />
              <col className="w-[16%]" />
              <col className="w-[12%]" />
              <col className="w-[11%]" />
              <col className="w-[13%]" />
              <col className="w-[8%]" />
              <col className="w-[11%]" />
              <col className="w-[11%]" />
              <col className="w-[9%]" />
            </colgroup>
            <thead className="bg-slate-50">
              <tr className="bg-slate-50/80 text-slate-600 font-semibold text-[0.72vw] border-b border-slate-200 tracking-wide uppercase">
                <th className="py-[0.85vw] px-[1.2vw]">Template</th>
                <th className="py-[0.85vw] px-[1.2vw]">Template Name</th>
                <th className="py-[0.85vw] px-[1.2vw]">Template ID</th>
                <th className="py-[0.85vw] px-[1.2vw]">Type</th>
                <th className="py-[0.85vw] px-[1.2vw]">Category</th>
                <th className="py-[0.85vw] px-[1.2vw]">Pages</th>
                <th className="py-[0.85vw] px-[1.2vw]">Approved</th>
                <th className="py-[0.85vw] px-[1.2vw] text-center">Status</th>
                <th className="py-[0.85vw] px-[1vw] text-center">Action</th>
              </tr>
            </thead>
          </table>
          <CustomScrollbar direction="vertical" className="flex-1 min-h-0">
            <table className="w-full table-fixed text-left border-collapse text-[0.76vw]">
              <colgroup>
                <col className="w-[9%]" />
                <col className="w-[16%]" />
                <col className="w-[12%]" />
                <col className="w-[11%]" />
                <col className="w-[13%]" />
                <col className="w-[8%]" />
                <col className="w-[11%]" />
                <col className="w-[11%]" />
                <col className="w-[9%]" />
              </colgroup>
              <tbody className="divide-y divide-slate-100 text-[0.76vw] font-normal text-slate-700">
                {isLoading && templates.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-[3vw] text-center text-slate-500">
                      Loading approved templates...
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td colSpan={9} className="py-[3vw] text-center text-red-500">
                      {error}
                    </td>
                  </tr>
                ) : paginatedTemplates.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-[3vw] text-center text-slate-500">
                      No approved templates yet.
                    </td>
                  </tr>
                ) : (
                  paginatedTemplates.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => handleOpenPreview(item)}
                      className="group hover:bg-[#fafafa] transition-colors duration-150 cursor-pointer"
                    >
                      <td className="py-[0.9vw] px-[1.2vw]">
                        <DesignerTemplateThumbnail
                          title={item.title}
                          accentColor={item.accentColor}
                          thumbnailUrl={item.thumbnailUrl}
                          className="w-[4.4vw] h-[3.1vw]"
                        />
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] font-medium text-[#111827] truncate">
                        {item.title}
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                        {item.templateCode}
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                        {item.templateType === 'popup' ? 'Pop-up Template' : 'Book Template'}
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                        {item.category}
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                        {item.pages} Pages
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                        {item.approvedLabel || item.updatedLabel}
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-center">
                        <span className="inline-block px-[1.1vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#ecfdf5] text-[#10b981]">
                          Approved
                        </span>
                      </td>
                      <td className="py-[1.05vw] px-[1vw] text-center" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center justify-center relative" data-template-menu>
                          <button
                            type="button"
                            onClick={() =>
                              setOpenMenuId((prev) => (prev === item.id ? null : item.id))
                            }
                            className="w-[2vw] h-[2vw] min-w-[1.94vw] min-h-[1.94vw] rounded-[0.45vw] border border-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-50 transition cursor-pointer"
                            title="More Actions"
                          >
                            <svg className="w-[0.9vw] h-[0.9vw]" viewBox="0 0 24 24" fill="currentColor">
                              <circle cx="12" cy="5" r="1.8" />
                              <circle cx="12" cy="12" r="1.8" />
                              <circle cx="12" cy="19" r="1.8" />
                            </svg>
                          </button>

                          {openMenuId === item.id && (
                            <div className="absolute right-0 top-full mt-[0.35vw] w-[11vw] min-w-[10.5vw] bg-white rounded-[0.75vw] shadow-xl border border-gray-200 overflow-hidden z-30 text-left animate-in fade-in zoom-in-95 duration-100">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  handleOpenPreview(item);
                                }}
                                className="w-full flex items-center gap-[0.5vw] px-[0.75vw] py-[0.625vw] text-[0.75vw] font-medium text-gray-700 hover:bg-black hover:text-white transition-colors border-b border-gray-100 cursor-pointer"
                              >
                                <Eye size="0.9vw" className="shrink-0" />
                                <span>Preview</span>
                              </button>
                              <button
                                type="button"
                                disabled={cloningId === item.id}
                                onClick={async () => {
                                  setOpenMenuId(null);
                                  try {
                                    setCloningId(item.id);
                                    await duplicateTemplate(item.id);
                                    showToast('Cloned template to My Templates as Draft.', 'success');
                                    navigate('/designer/my-templates');
                                  } catch (err) {
                                    showToast(
                                      err?.response?.data?.message || 'Failed to clone template.',
                                      'error'
                                    );
                                  } finally {
                                    setCloningId(null);
                                  }
                                }}
                                className="w-full flex items-center gap-[0.5vw] px-[0.75vw] py-[0.625vw] text-[0.75vw] font-medium text-gray-700 hover:bg-black hover:text-white transition-colors disabled:opacity-60 cursor-pointer"
                              >
                                <Copy size="0.9vw" className="shrink-0" />
                                <span>{cloningId === item.id ? 'Cloning...' : 'Clone'}</span>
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
            Showing {approvedTemplates.length > 0 ? startIndex + 1 : 0}–
            {Math.min(startIndex + pageSize, approvedTemplates.length)} of {approvedTemplates.length} Templates
          </span>

          <div className="flex items-center gap-[0.3vw]">
            <button
              type="button"
              disabled={safeCurrentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className={`w-[1.75vw] h-[1.75vw] min-w-[1.81vw] min-h-[1.81vw] rounded-[0.35vw] flex items-center justify-center text-[0.8vw] font-medium transition-colors ${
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
                className={`w-[1.75vw] h-[1.75vw] min-w-[1.81vw] min-h-[1.81vw] rounded-[0.35vw] flex items-center justify-center text-[0.76vw] font-medium transition-colors ${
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
              className={`w-[1.75vw] h-[1.75vw] min-w-[1.81vw] min-h-[1.81vw] rounded-[0.35vw] flex items-center justify-center text-[0.8vw] font-medium transition-colors ${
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

      {/* Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-[1.11vw]">
          <div className="w-full max-w-[31.94vw] bg-white rounded-[0.85vw] shadow-xl border border-slate-200 p-[1.67vw] space-y-[1.11vw]">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-[1.25vw] font-semibold text-slate-900">{previewItem.title}</h3>
                <p className="text-[0.8vw] text-slate-500 mt-0.5">
                  {previewItem.templateCode} • {previewItem.category} • {previewItem.pages} Pages
                </p>
              </div>
              <span className="px-[0.69vw] py-0.5 rounded-full text-[0.8vw] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                Approved
              </span>
            </div>

            <div className="flex justify-center py-[0.83vw] bg-slate-50 rounded-[0.8vw] border border-slate-100">
              <DesignerTemplateThumbnail
                title={previewItem.title}
                accentColor={previewItem.accentColor}
                thumbnailUrl={previewItem.thumbnailUrl}
                className="w-[13.33vw] h-[8.89vw]"
              />
            </div>

            <p className="text-[0.8vw] text-slate-600 leading-relaxed">
              {previewItem.description || 'Approved FlipiBook designer template.'}
            </p>

            <div className="flex justify-end gap-[0.56vw] pt-[0.56vw]">
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="px-[1.11vw] py-[0.56vw] rounded-[0.5vw] text-[0.8vw] font-medium bg-[#F05338] text-white hover:bg-[#d94127] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
