import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AdminHeaderActions from '../../components/AdminHeaderActions';
import DesignerTemplateThumbnail from '../../components/DesignerTemplateThumbnail';
import DesignerTemplateModal from '../../components/DesignerTemplateModal';
import { useDesignerTemplates } from '../../context/DesignerTemplatesContext';
import { openFrontendPageEditor } from '../../utils/editorRedirect';

/**
 * Designer Dashboard overview (/designer/dashboard).
 * Summarizes template pipeline metrics and recent templates.
 */
export default function DesignerDashboardPage() {
  const navigate = useNavigate();
  const { templates, nextTemplateCode, createTemplate } = useDesignerTemplates();
  const [modalOpen, setModalOpen] = useState(false);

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

  const recentTemplates = templates.slice(0, 5);

  return (
    <div className="w-full space-y-[1.6vw] font-sans pb-[2vw] text-[#1f2937]">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-[1.8vw] font-bold text-[#111827] tracking-tight leading-tight">
            Dashboard
          </h1>
          <p className="text-[0.78vw] text-[#9ca3af] font-medium mt-[0.2vw]">
            Track your template submissions, review statuses, and approved templates.
          </p>
        </div>

        <div className="flex items-center gap-[1vw]">
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-[0.45vw] bg-[#161c28] hover:bg-[#1e2636] text-white rounded-full px-[1.2vw] py-[0.55vw] text-[0.8vw] font-medium shadow-xs transition cursor-pointer"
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
          <AdminHeaderActions showNotificationBell showChevron />
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-4 gap-[1.3vw]">
        {statCards.map((st) => (
          <div
            key={st.label}
            className="bg-white rounded-[16px] px-[1.3vw] py-[0.95vw] shadow-[1px_2px_6px_rgba(0,0,0,0.08)] border border-gray-100 flex items-center justify-between"
          >
            <div>
              <h2 className="text-[2.1vw] font-semibold text-[#111827] leading-none tracking-tight">
                {st.count}
              </h2>
              <p className={`text-[0.84vw] font-semibold mt-[0.4vw] ${st.color}`}>
                {st.label}
              </p>
            </div>
            <div
              className={`w-[2.5vw] h-[2.5vw] rounded-full ${st.bgCircle} flex items-center justify-center ${st.iconColor} shrink-0`}
            >
              {st.icon}
            </div>
          </div>
        ))}
      </div>

      {/* Recent Templates Section */}
      <div className="bg-white rounded-[1vw] border border-gray-200/80 p-[1.4vw] shadow-[0_1px_4px_rgba(0,0,0,0.03)] space-y-[1vw]">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[1.05vw] font-bold text-[#111827]">Recent Templates</h2>
            <p className="text-[0.75vw] text-gray-400">
              Latest drafts, review submissions, and approved items
            </p>
          </div>
          <div className="flex items-center gap-[0.6vw]">
            <button
              type="button"
              onClick={() => navigate('/designer/my-templates')}
              className="px-[0.9vw] py-[0.4vw] rounded-full text-[0.76vw] font-medium border border-gray-200 text-gray-700 hover:bg-gray-50 transition cursor-pointer"
            >
              View My Templates
            </button>
            <button
              type="button"
              onClick={() => navigate('/designer/approved-templates')}
              className="px-[0.9vw] py-[0.4vw] rounded-full text-[0.76vw] font-medium bg-[#f0fdf4] text-[#16a34a] border border-[#bbf7d0]/70 hover:bg-[#dcfce7] transition cursor-pointer"
            >
              Approved Templates
            </button>
          </div>
        </div>

        <div className="divide-y divide-gray-100">
          {recentTemplates.map((item) => (
            <div
              key={item.id}
              className="py-[0.75vw] flex items-center justify-between gap-[1vw]"
            >
              <div className="flex items-center gap-[0.9vw]">
                <DesignerTemplateThumbnail
                  title={item.title}
                  accentColor={item.accentColor}
                  thumbnailUrl={item.thumbnailUrl}
                  className="w-[4.5vw] h-[3.1vw]"
                />
                <div>
                  <div className="flex items-center gap-[0.5vw]">
                    <span className="text-[0.88vw] font-semibold text-[#111827]">
                      {item.title}
                    </span>
                    <span
                      className={`px-[0.55vw] py-[0.12vw] rounded-full text-[0.66vw] font-medium ${
                        item.status === 'Approved'
                          ? 'bg-[#dcfce7] text-[#16a34a]'
                          : item.status === 'Under Review'
                          ? 'bg-[#e0f2fe] text-[#0284c7]'
                          : 'bg-[#f3f4f6] text-[#6b7280]'
                      }`}
                    >
                      {item.status}
                    </span>
                    {item.hasCorrections && (
                      <span className="px-[0.55vw] py-[0.12vw] rounded-full text-[0.66vw] font-medium bg-[#fee2e2] text-[#ef4444]">
                        Corrections
                      </span>
                    )}
                  </div>
                  <p className="text-[0.74vw] text-gray-500 mt-[0.1vw]">
                    {item.templateCode} • {item.category} • {item.pages} Pages
                  </p>
                </div>
              </div>

              <span className="text-[0.74vw] text-gray-400">
                Updated: {item.updatedLabel}
              </span>
            </div>
          ))}
        </div>
      </div>

      <DesignerTemplateModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        defaultTemplateCode={nextTemplateCode}
        onSave={(payload) => {
          const created = createTemplate(payload);
          openFrontendPageEditor(created, { isNew: true });
        }}
      />
    </div>
  );
}
