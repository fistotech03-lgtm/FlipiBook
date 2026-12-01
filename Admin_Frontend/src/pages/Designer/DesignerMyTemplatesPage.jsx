import React, { useState, useMemo, useEffect, useRef } from 'react';
import AdminHeaderActions from '../../components/AdminHeaderActions';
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
  const {
    templates,
    nextTemplateCode,
    createTemplate,
    updateTemplate,
    duplicateTemplate,
    deleteTemplate,
  } = useDesignerTemplates();
  const { showToast } = useAdmin();

  const [search, setSearch] = useState('');
  const [filterBy, setFilterBy] = useState('All Templates');
  const [sortBy, setSortBy] = useState('Newest First');
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [correctionPreview, setCorrectionPreview] = useState(null);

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
    const base = templates.filter((item) => item.status !== 'Approved');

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
          item.title.toLowerCase().includes(q) ||
          item.templateCode.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'Name (A-Z)') {
        return a.title.localeCompare(b.title);
      }
      if (sortBy === 'Oldest First') {
        return new Date(a.createdAt) - new Date(b.createdAt);
      }
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
  }, [templates, filterBy, sortBy, search]);

  const handleSaveTemplate = (payload) => {
    if (editingTemplate) {
      updateTemplate(editingTemplate.id, {
        ...payload,
        hasCorrections: payload.status === 'Under Review' ? false : editingTemplate.hasCorrections,
      });
      showToast('Template updated successfully.', 'success');
      setEditingTemplate(null);
      return;
    }

    const created = createTemplate(payload);
    setEditingTemplate(null);
    openFrontendPageEditor(created, { isNew: true });
  };

  return (
    <div className="w-full space-y-[1.4vw] font-sans pb-[2vw] text-[#1f2937]">
      {/* Top Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-[1.8vw] font-bold text-[#111827] tracking-tight leading-tight">
            My Templates
          </h1>
          <p className="text-[0.78vw] text-[#9ca3af] font-medium mt-[0.2vw]">
            Manage and edit your templates
          </p>
        </div>

        <AdminHeaderActions showNotificationBell showChevron />
      </div>

      {/* Controls Bar: Search, Filter, Sort, Create New Template */}
      <div
        ref={controlsRef}
        className="flex flex-wrap items-center justify-between gap-[0.8vw] pt-[0.2vw]"
      >
        {/* Search Input */}
        <div className="relative flex-1 min-w-[20vw] max-w-[44vw]">
          <svg
            className="absolute left-[1.05vw] top-1/2 -translate-y-1/2 w-[1vw] h-[1vw] text-[#EC5137]"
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
            placeholder="Search by Id, Name.."
            className="w-full pl-[2.8vw] pr-[1.2vw] py-[0.6vw] bg-white border border-gray-200/90 rounded-full text-[0.82vw] text-gray-800 placeholder-[#9ca3af] focus:outline-none focus:border-[#EC5137] shadow-2xs transition"
          />
        </div>

        {/* Right Toolbar Actions */}
        <div className="flex items-center gap-[0.75vw]">
          {/* Filter by Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setFilterOpen((prev) => !prev);
                setSortOpen(false);
              }}
              className="flex items-center gap-[0.45vw] bg-white border border-gray-200/90 rounded-full px-[1.05vw] py-[0.58vw] text-[0.8vw] text-gray-700 hover:border-gray-300 shadow-2xs transition cursor-pointer select-none"
            >
              <svg
                className="w-[0.9vw] h-[0.9vw] text-[#EC5137] shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
              </svg>
              <span className="text-gray-500 font-normal">Filter by -</span>
              <span className="font-medium text-gray-800">{filterBy}</span>
              <svg
                className="w-[0.8vw] h-[0.8vw] text-gray-400 ml-[0.1vw]"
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
              <div className="absolute right-0 mt-[0.4vw] w-[12.5vw] bg-white border border-gray-200 rounded-[0.7vw] shadow-lg py-[0.3vw] z-30 text-[0.8vw]">
                {FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setFilterBy(opt);
                      setFilterOpen(false);
                    }}
                    className={`w-full text-left px-[1vw] py-[0.45vw] transition hover:bg-gray-50 cursor-pointer ${
                      filterBy === opt
                        ? 'text-[#EC5137] font-semibold bg-[#fff5f5]'
                        : 'text-gray-700'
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
              className="flex items-center gap-[0.45vw] bg-white border border-gray-200/90 rounded-full px-[1.05vw] py-[0.58vw] text-[0.8vw] text-gray-700 hover:border-gray-300 shadow-2xs transition cursor-pointer select-none"
            >
              <svg
                className="w-[0.95vw] h-[0.95vw] text-[#EC5137] shrink-0"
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
              <span className="text-gray-500 font-normal">Sort by -</span>
              <span className="font-medium text-gray-800">{sortBy}</span>
              <svg
                className="w-[0.8vw] h-[0.8vw] text-gray-400 ml-[0.1vw]"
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
              <div className="absolute right-0 mt-[0.4vw] w-[11vw] bg-white border border-gray-200 rounded-[0.7vw] shadow-lg py-[0.3vw] z-30 text-[0.8vw]">
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setSortBy(opt);
                      setSortOpen(false);
                    }}
                    className={`w-full text-left px-[1vw] py-[0.45vw] transition hover:bg-gray-50 cursor-pointer ${
                      sortBy === opt
                        ? 'text-[#EC5137] font-semibold bg-[#fff5f5]'
                        : 'text-gray-700'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* + Create New Template Button */}
          <button
            type="button"
            onClick={() => {
              setEditingTemplate(null);
              setModalOpen(true);
            }}
            className="flex items-center gap-[0.45vw] bg-[#161c28] hover:bg-[#1e2636] text-white rounded-full px-[1.25vw] py-[0.6vw] text-[0.8vw] font-medium shadow-xs transition cursor-pointer select-none"
          >
            <svg
              className="w-[0.9vw] h-[0.9vw]"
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
      </div>

      {/* Template Cards List */}
      <div className="space-y-[0.9vw]">
        {myTemplates.length === 0 ? (
          <div className="bg-white rounded-[0.9vw] border border-dashed border-gray-200 py-[4vw] text-center">
            <p className="text-[0.95vw] font-semibold text-gray-700">No templates found</p>
            <p className="text-[0.78vw] text-gray-400 mt-[0.3vw]">
              Try adjusting your search or create a new template.
            </p>
          </div>
        ) : (
          myTemplates.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-[0.9vw] border border-gray-200/80 px-[1.1vw] py-[0.85vw] shadow-[0_1px_4px_rgba(0,0,0,0.03)] hover:shadow-[0_4px_14px_rgba(0,0,0,0.05)] transition flex items-center justify-between gap-[1.2vw]"
            >
              {/* Left: Thumbnail + Info */}
              <div className="flex items-center gap-[1.1vw] min-w-0">
                <DesignerTemplateThumbnail
                  title={item.title}
                  accentColor={item.accentColor}
                  thumbnailUrl={item.thumbnailUrl}
                />

                <div className="min-w-0 space-y-[0.22vw]">
                  <div className="flex items-center gap-[0.55vw] flex-wrap">
                    <h2 className="text-[0.98vw] font-bold text-[#111827] truncate">
                      {item.title}
                    </h2>

                    {item.status === 'Under Review' && (
                      <span className="px-[0.65vw] py-[0.15vw] rounded-full text-[0.68vw] font-medium bg-[#e0f2fe] text-[#0284c7]">
                        Under Review
                      </span>
                    )}

                    {item.status === 'Draft' && (
                      <span className="px-[0.65vw] py-[0.15vw] rounded-full text-[0.68vw] font-medium bg-[#f3f4f6] text-[#6b7280]">
                        Draft
                      </span>
                    )}

                    {item.hasCorrections && (
                      <button
                        type="button"
                        onClick={() => setCorrectionPreview(item)}
                        className="px-[0.65vw] py-[0.15vw] rounded-full text-[0.68vw] font-medium bg-[#fee2e2] text-[#ef4444] hover:bg-[#fecaca] transition cursor-pointer"
                        title="Click to view correction note"
                      >
                        Corrections
                      </button>
                    )}
                  </div>

                  <p className="text-[0.76vw] text-gray-500">
                    {item.templateCode} <span className="mx-[0.25vw]">•</span> {item.category}
                  </p>

                  <div className="flex items-center gap-[0.35vw] text-[0.73vw] text-gray-500">
                    <svg
                      className="w-[0.82vw] h-[0.82vw] text-[#EC5137] shrink-0"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                    </svg>
                    <span>
                      {item.pages} Pages <span className="mx-[0.25vw] text-gray-300">|</span> Updated:{' '}
                      {item.updatedLabel}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right: Created date + More menu */}
              <div className="flex items-center gap-[1vw] shrink-0">
                <div className="flex items-center gap-[0.35vw] text-[0.74vw] text-gray-500">
                  <svg
                    className="w-[0.85vw] h-[0.85vw] text-[#EC5137] shrink-0"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                  <span>Created : {item.createdLabel}</span>
                </div>

                <div className="relative" data-template-menu>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenMenuId((prev) => (prev === item.id ? null : item.id))
                    }
                    className="w-[1.9vw] h-[1.9vw] rounded-[0.45vw] border border-gray-200/80 flex items-center justify-center text-gray-500 hover:text-gray-800 hover:bg-gray-50 transition cursor-pointer"
                    title="Template Actions"
                  >
                    <svg
                      className="w-[0.95vw] h-[0.95vw]"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <circle cx="12" cy="5" r="1.8" />
                      <circle cx="12" cy="12" r="1.8" />
                      <circle cx="12" cy="19" r="1.8" />
                    </svg>
                  </button>

                  {openMenuId === item.id && (
                    <div className="absolute right-0 mt-[0.35vw] w-[12vw] bg-white border border-gray-200 rounded-[0.65vw] shadow-lg py-[0.3vw] z-30 text-[0.78vw]">
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuId(null);
                          openFrontendPageEditor(item, { isNew: !item.bookVId });
                        }}
                        className="w-full text-left px-[0.9vw] py-[0.45vw] text-[#EB4B36] font-medium hover:bg-orange-50 cursor-pointer"
                      >
                        Open in Page Editor
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingTemplate(item);
                          setModalOpen(true);
                          setOpenMenuId(null);
                        }}
                        className="w-full text-left px-[0.9vw] py-[0.45vw] text-gray-700 hover:bg-gray-50 cursor-pointer"
                      >
                        Edit Details
                      </button>

                      {item.status === 'Draft' && (
                        <button
                          type="button"
                          onClick={() => {
                            updateTemplate(item.id, { status: 'Under Review' });
                            showToast('Submitted template for review.', 'success');
                            setOpenMenuId(null);
                          }}
                          className="w-full text-left px-[0.9vw] py-[0.45vw] text-[#0284c7] hover:bg-sky-50 cursor-pointer"
                        >
                          Submit for Review
                        </button>
                      )}

                      {item.hasCorrections && (
                        <button
                          type="button"
                          onClick={() => {
                            setCorrectionPreview(item);
                            setOpenMenuId(null);
                          }}
                          className="w-full text-left px-[0.9vw] py-[0.45vw] text-[#ef4444] hover:bg-red-50 cursor-pointer"
                        >
                          View Corrections
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          duplicateTemplate(item.id);
                          showToast('Template duplicated as draft.', 'success');
                          setOpenMenuId(null);
                        }}
                        className="w-full text-left px-[0.9vw] py-[0.45vw] text-gray-700 hover:bg-gray-50 cursor-pointer"
                      >
                        Duplicate
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          deleteTemplate(item.id);
                          showToast('Template deleted.', 'info');
                          setOpenMenuId(null);
                        }}
                        className="w-full text-left px-[0.9vw] py-[0.45vw] text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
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

      {/* Correction Note Modal */}
      {correctionPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-[420px] bg-white rounded-2xl shadow-xl border border-gray-200 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900">Correction Notes</h3>
              <button
                type="button"
                onClick={() => setCorrectionPreview(null)}
                className="text-xs text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-gray-500">
              {correctionPreview.title} ({correctionPreview.templateCode})
            </p>
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
              {correctionPreview.correctionNote || 'Reviewer requested layout refinements.'}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = correctionPreview;
                  setCorrectionPreview(null);
                  setEditingTemplate(target);
                  setModalOpen(true);
                }}
                className="px-4 py-2 rounded-full text-xs font-semibold bg-[#161c28] text-white hover:bg-[#1e2636] cursor-pointer"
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
