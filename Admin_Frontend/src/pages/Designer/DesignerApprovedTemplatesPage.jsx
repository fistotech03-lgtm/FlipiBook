import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import AdminHeaderActions from '../../components/AdminHeaderActions';
import DesignerTemplateThumbnail from '../../components/DesignerTemplateThumbnail';
import { useDesignerTemplates } from '../../context/DesignerTemplatesContext';
import { useAdmin } from '../../context/AdminContext';

const CATEGORY_FILTERS = ['All Templates', 'Product Catalogue', 'Business', 'Portfolio', 'Brochure', 'Magazine'];
const SORT_OPTIONS = ['Newest First', 'Oldest First', 'Name (A-Z)'];

/**
 * Designer Approved Templates view (/designer/approved-templates).
 * Displays templates approved by Super Admin for production use.
 */
export default function DesignerApprovedTemplatesPage() {
  const navigate = useNavigate();
  const { templates, duplicateTemplate } = useDesignerTemplates();
  const { showToast } = useAdmin();

  const [search, setSearch] = useState('');
  const [filterBy, setFilterBy] = useState('All Templates');
  const [sortBy, setSortBy] = useState('Newest First');
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [previewItem, setPreviewItem] = useState(null);

  const controlsRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (controlsRef.current && !controlsRef.current.contains(e.target)) {
        setFilterOpen(false);
        setSortOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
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

  return (
    <div className="w-full space-y-[1.4vw] font-sans pb-[2vw] text-[#1f2937]">
      {/* Top Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-[1.8vw] font-bold text-[#111827] tracking-tight leading-tight">
            Approved Templates
          </h1>
          <p className="text-[0.78vw] text-[#9ca3af] font-medium mt-[0.2vw]">
            Templates approved and published to FlipiBook
          </p>
        </div>

        <AdminHeaderActions showNotificationBell showChevron />
      </div>

      {/* Controls Bar */}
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
            placeholder="Search approved templates by Id, Name.."
            className="w-full pl-[2.8vw] pr-[1.2vw] py-[0.6vw] bg-white border border-gray-200/90 rounded-full text-[0.82vw] text-gray-800 placeholder-[#9ca3af] focus:outline-none focus:border-[#EC5137] shadow-2xs transition"
          />
        </div>

        {/* Filter & Sort */}
        <div className="flex items-center gap-[0.75vw]">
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
              <svg className="w-[0.8vw] h-[0.8vw] text-gray-400 ml-[0.1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            {filterOpen && (
              <div className="absolute right-0 mt-[0.4vw] w-[12.5vw] bg-white border border-gray-200 rounded-[0.7vw] shadow-lg py-[0.3vw] z-30 text-[0.8vw]">
                {CATEGORY_FILTERS.map((opt) => (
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
              <svg className="w-[0.8vw] h-[0.8vw] text-gray-400 ml-[0.1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
        </div>
      </div>

      {/* Approved Templates List */}
      <div className="space-y-[0.9vw]">
        {approvedTemplates.length === 0 ? (
          <div className="bg-white rounded-[0.9vw] border border-dashed border-gray-200 py-[4vw] text-center">
            <p className="text-[0.95vw] font-semibold text-gray-700">
              No approved templates yet
            </p>
            <p className="text-[0.78vw] text-gray-400 mt-[0.3vw]">
              Templates approved by Super Admin will appear here.
            </p>
          </div>
        ) : (
          approvedTemplates.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-[0.9vw] border border-gray-200/80 px-[1.1vw] py-[0.85vw] shadow-[0_1px_4px_rgba(0,0,0,0.03)] hover:shadow-[0_4px_14px_rgba(0,0,0,0.05)] transition flex items-center justify-between gap-[1.2vw]"
            >
              <div className="flex items-center gap-[1.1vw] min-w-0">
                <DesignerTemplateThumbnail
                  title={item.title}
                  accentColor={item.accentColor}
                  thumbnailUrl={item.thumbnailUrl}
                />

                <div className="min-w-0 space-y-[0.22vw]">
                  <div className="flex items-center gap-[0.55vw]">
                    <h2 className="text-[0.98vw] font-bold text-[#111827] truncate">
                      {item.title}
                    </h2>
                    <span className="px-[0.65vw] py-[0.15vw] rounded-full text-[0.68vw] font-medium bg-[#dcfce7] text-[#16a34a]">
                      Approved
                    </span>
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
                    >
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                    </svg>
                    <span>
                      {item.pages} Pages <span className="mx-[0.25vw] text-gray-300">|</span> Approved:{' '}
                      {item.approvedLabel || item.updatedLabel}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-[0.75vw] shrink-0">
                <button
                  type="button"
                  onClick={() => setPreviewItem(item)}
                  className="px-[0.95vw] py-[0.42vw] rounded-full text-[0.76vw] font-medium border border-gray-200 text-gray-700 hover:bg-gray-50 transition cursor-pointer"
                >
                  Preview
                </button>
                <button
                  type="button"
                  onClick={() => {
                    duplicateTemplate(item.id);
                    showToast('Cloned template to My Templates as Draft.', 'success');
                    navigate('/designer/my-templates');
                  }}
                  className="px-[0.95vw] py-[0.42vw] rounded-full text-[0.76vw] font-medium bg-[#161c28] text-white hover:bg-[#1e2636] transition cursor-pointer"
                >
                  Clone to Draft
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-[460px] bg-white rounded-2xl shadow-xl border border-gray-200 p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-gray-900">{previewItem.title}</h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  {previewItem.templateCode} • {previewItem.category} • {previewItem.pages} Pages
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
                Approved
              </span>
            </div>

            <div className="flex justify-center py-3 bg-gray-50 rounded-xl border border-gray-100">
              <DesignerTemplateThumbnail
                title={previewItem.title}
                accentColor={previewItem.accentColor}
                thumbnailUrl={previewItem.thumbnailUrl}
                className="w-48 h-32"
              />
            </div>

            <p className="text-xs text-gray-600 leading-relaxed">
              {previewItem.description || 'Approved FlipiBook designer template.'}
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="px-4 py-2 rounded-full text-xs font-semibold bg-[#161c28] text-white hover:bg-[#1e2636] cursor-pointer"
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
