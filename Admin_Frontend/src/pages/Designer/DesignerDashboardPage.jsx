import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import AdminHeaderActions from '../../components/AdminHeaderActions';
import { CustomScrollbar } from '@shared/ui';
import DesignerTemplateThumbnail from '../../components/DesignerTemplateThumbnail';
import DesignerTemplateModal from '../../components/DesignerTemplateModal';
import { useDesignerTemplates } from '../../context/DesignerTemplatesContext';
import { useAdmin } from '../../context/AdminContext';
import { openFrontendPageEditor } from '../../utils/editorRedirect';

/**
 * Designer Dashboard overview (/designer/dashboard).
 * Summarizes template pipeline metrics and recent templates.
 */
export default function DesignerDashboardPage() {
  const navigate = useNavigate();
  const { templates, nextTemplateCode, isLoading, error, createTemplate } = useDesignerTemplates();
  const { showToast } = useAdmin();
  const [modalOpen, setModalOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 7;

  const metrics = useMemo(() => {
    const approved = templates.filter((t) => t.status === 'Approved').length;
    const underReview = templates.filter((t) => t.status === 'Under Review').length;
    const drafts = templates.filter((t) => t.status === 'Draft').length;
    const corrections = templates.filter((t) => t.hasCorrections).length;
    return {
      total: templates.length,
      approved,
      underReview,
      drafts,
      corrections,
    };
  }, [templates]);

  const statCards = [
    {
      count: metrics.total,
      label: 'Total Templates',
      color: 'text-[#EC5137]',
      bgCircle: 'bg-[#fef2f2]',
      iconColor: 'text-[#EC5137]',
      icon: (
        <svg className="w-[1.1vw] h-[1.1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
        </svg>
      ),
    },
    {
      count: metrics.approved,
      label: 'Approved Templates',
      color: 'text-[#16a34a]',
      bgCircle: 'bg-[#f0fdf4]',
      iconColor: 'text-[#16a34a]',
      icon: (
        <svg className="w-[1.1vw] h-[1.1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
          <polyline points="22 4 12 14.01 9 11.01" />
        </svg>
      ),
    },
    {
      count: metrics.underReview,
      label: 'Under Review',
      color: 'text-[#0284c7]',
      bgCircle: 'bg-[#e0f2fe]',
      iconColor: 'text-[#0284c7]',
      icon: (
        <svg className="w-[1.1vw] h-[1.1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      ),
    },
    {
      count: metrics.drafts + metrics.corrections,
      label: 'Drafts & Corrections',
      color: 'text-[#d97706]',
      bgCircle: 'bg-[#fffbeb]',
      iconColor: 'text-[#d97706]',
      icon: (
        <svg className="w-[1.1vw] h-[1.1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
        </svg>
      ),
    },
  ];

  const totalPages = Math.ceil(templates.length / pageSize) || 1;
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;

  const paginatedTemplates = useMemo(
    () => templates.slice(startIndex, startIndex + pageSize),
    [templates, startIndex, pageSize]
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
    <div className="w-full h-full flex flex-col space-y-[1.1vw] font-sans text-slate-800 antialiased overflow-hidden">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
            Dashboard
          </h1>
          <p className="text-[0.76vw] text-slate-600 font-normal mt-[0.1vw]">
            Track your template submissions, review statuses, and approved templates.
          </p>
        </div>

        <div className="flex items-center gap-[0.8vw]">
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-[0.4vw] bg-[#F05338] hover:bg-[#d94127] text-white rounded-[0.55vw] px-[1vw] py-[0.45vw] text-[0.76vw] font-medium shadow-xs transition active:scale-[0.99] cursor-pointer"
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
          <AdminHeaderActions />
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-[0.8vw]">
        {statCards.map((st) => (
          <div
            key={st.label}
            className="bg-white rounded-[0.75vw] p-[0.95vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex items-center justify-between hover:shadow-md transition-shadow"
          >
            <div>
              <h2 className="text-[1.45vw] font-semibold text-slate-950 leading-tight tracking-tight">
                {st.count}
              </h2>
              <p className={`text-[0.74vw] font-medium mt-[0.15vw] ${st.color}`}>
                {st.label}
              </p>
            </div>
            <div
              className={`w-[2.4vw] h-[2.4vw] rounded-full ${st.bgCircle} flex items-center justify-center ${st.iconColor} shrink-0`}
            >
              {st.icon}
            </div>
          </div>
        ))}
      </div>

      {/* Recent Templates Section */}
      <div className="flex-1 min-h-0 bg-white rounded-[0.75vw] border border-slate-200/90 p-[1.2vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-col space-y-[0.9vw] overflow-hidden">
        <div className="flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-[0.98vw] font-semibold text-slate-900">Recent Templates</h2>
            <p className="text-[0.74vw] text-slate-500 mt-[0.1vw]">
              Latest drafts, review submissions, and approved items
            </p>
          </div>
          <div className="flex items-center gap-[0.55vw]">
            <button
              type="button"
              onClick={() => navigate('/designer/my-templates')}
              className="px-[0.9vw] py-[0.4vw] rounded-[0.5vw] text-[0.74vw] font-medium border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 transition cursor-pointer shadow-xs"
            >
              View My Templates
            </button>
            <button
              type="button"
              onClick={() => navigate('/designer/approved-templates')}
              className="px-[0.9vw] py-[0.4vw] rounded-[0.5vw] text-[0.74vw] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/70 hover:bg-emerald-100/70 transition cursor-pointer"
            >
              Approved Templates
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 border border-slate-200 rounded-[0.65vw] overflow-hidden flex flex-col">
          <table className="w-full table-fixed text-left border-collapse text-[0.76vw] shrink-0">
            <colgroup>
              <col className="w-[8%]" />
              <col className="w-[20%]" />
              <col className="w-[12%]" />
              <col className="w-[12%]" />
              <col className="w-[12%]" />
              <col className="w-[9%]" />
              <col className="w-[13%]" />
              <col className="w-[14%]" />
            </colgroup>
            <thead className="bg-slate-50">
              <tr className="bg-slate-50/80 text-slate-600 font-semibold text-[0.72vw] border-b border-slate-200 tracking-wide uppercase">
                <th className="py-[0.7vw] px-[1.5vw]">Template</th>
                <th className="py-[0.7vw] px-[1.2vw]">Template Name</th>
                <th className="py-[0.7vw] px-[1.2vw]">Template ID</th>
                <th className="py-[0.7vw] px-[1.2vw]">Type</th>
                <th className="py-[0.7vw] px-[1.2vw]">Category</th>
                <th className="py-[0.7vw] px-[1.2vw]">Pages</th>
                <th className="py-[0.7vw] px-[1.2vw]">Updated</th>
                <th className="py-[0.7vw] px-[1.2vw] text-center">Status</th>
              </tr>
            </thead>
          </table>
          <CustomScrollbar direction="vertical" className="flex-1 min-h-0">
            <table className="w-full table-fixed text-left border-collapse text-[0.76vw]">
              <colgroup>
                <col className="w-[8%]" />
                <col className="w-[20%]" />
                <col className="w-[12%]" />
                <col className="w-[12%]" />
                <col className="w-[12%]" />
                <col className="w-[9%]" />
                <col className="w-[13%]" />
                <col className="w-[14%]" />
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
                      No templates created yet.
                    </td>
                  </tr>
                ) : (
                  paginatedTemplates.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => navigate(item.status === 'Approved' ? '/designer/approved-templates' : '/designer/my-templates')}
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
                        {item.templateType === 'popup' ? 'Pop-up Template' : 'Book Template'}
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                        {item.category}
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                        {item.pages} Pages
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                        {item.updatedLabel}
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-center">
                        {item.hasCorrections ? (
                          <span className="inline-block whitespace-nowrap px-[1.1vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#fee2e2] text-[#ef4444]">
                            Corrections
                          </span>
                        ) : item.status === 'Approved' ? (
                          <span className="inline-block whitespace-nowrap px-[1.1vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#ecfdf5] text-[#10b981]">
                            Approved
                          </span>
                        ) : item.status === 'Under Review' ? (
                          <span className="inline-block whitespace-nowrap px-[1.1vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#e6f3ff] text-[#2196f3]">
                            Under Review
                          </span>
                        ) : (
                          <span className="inline-block whitespace-nowrap px-[1.1vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#f3f4f6] text-[#6b7280]">
                            {item.status || 'Draft'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CustomScrollbar>
        </div>

        {/* Pagination Controls (matching DesignerMyTemplatesPage) */}
        <div className="flex items-center justify-between text-[0.74vw] text-slate-600 pt-[0.2vw] shrink-0">
          <span>
            Showing {templates.length > 0 ? startIndex + 1 : 0}–
            {Math.min(startIndex + pageSize, templates.length)} of {templates.length} Templates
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

      <DesignerTemplateModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        defaultTemplateCode={nextTemplateCode}
        onSave={async (payload) => {
          try {
            const created = await createTemplate(payload);
            if (created) {
              openFrontendPageEditor(created, { isNew: true, navigate });
            }
          } catch (err) {
            showToast(
              err?.response?.data?.message || err?.message || 'Failed to create template.',
              'error'
            );
            throw err;
          }
        }}
      />
    </div>
  );
}
