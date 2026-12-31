import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import AdminHeaderActions from '../../components/AdminHeaderActions';
import { CustomScrollbar } from '@shared/ui';
import DesignerTemplateThumbnail from '../../components/DesignerTemplateThumbnail';
import { useAdmin } from '../../context/AdminContext';
import { subscribeAdminLive } from '../../services/adminLive';
import { useDesignerTemplates } from '../../context/DesignerTemplatesContext';
import { STATUS, getTemplateStatusLabel, isSubmittedTemplate } from '../../utils/templateStatus';
import {
  countCategories,
  fromUrlOption,
  getTemplateListPath,
  getTemplateType,
  isSameCategory,
  toUrlOption,
} from '../../utils/templateTypes';
import api from '../../services/apiClient';

export default function TemplateManagementPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id: pageParam } = useParams();
  const [searchParams] = useSearchParams();
  const templateType = getTemplateType(searchParams.get('type'));
  const isPopupList = templateType === 'popup';
  const category = searchParams.get('category'); // null = the list of categories
  const parsedPage = /^\d+$/.test(String(pageParam || '')) ? Math.max(1, parseInt(pageParam, 10)) : null;
  const currentPage = parsedPage || 1;
  const { adminUser, showToast } = useAdmin();
  const isSuperAdmin = Boolean(adminUser?.isSuperAdmin);
  const {
    templates: designerTemplates,
    isLoading: loadingDesignerTemplates,
    refreshTemplates: refreshDesignerTemplates,
  } = useDesignerTemplates();
  const [search, setSearch] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const menusRef = useRef(null);

  // Close the open menu on a click anywhere else, or with Escape
  useEffect(() => {
    if (!filterOpen && !sortOpen) return undefined;
    const closeMenus = () => {
      setFilterOpen(false);
      setSortOpen(false);
    };
    const onPointerDown = (e) => {
      if (!menusRef.current?.contains(e.target)) closeMenus();
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') closeMenus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [filterOpen, sortOpen]);
  const [dbTemplates, setDbTemplates] = useState([]);
  const [loadingTemplates, setLoadingTemplates] = useState(true);

  const fetchTemplates = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoadingTemplates(true);
      const res = await api.get('/api/templates/admin/all');
      if (res.data?.success && Array.isArray(res.data.templates)) {
        const mapped = res.data.templates.map((t) => ({
          id: t._id || t.id,
          routeId: t.slug || t._id || t.id,
          name: t.name,
          templateId: t.slug || (t._id ? `TMP-${String(t._id).slice(-5).toUpperCase()}` : '—'),
          category: t.category || 'Product Catalog',
          planTier: t.planTier || 'Free',
          createdBy: t.type === 'popup' ? 'Popup' : 'Book',
          pages: Number(t.pageCount ?? (Array.isArray(t.pages) ? t.pages.length : t.pages)) || null,
          templateType: getTemplateType(t.type),
          submittedDate: t.createdAt
            ? new Date(t.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
            : '—',
          sortTimestamp: t.createdAt ? new Date(t.createdAt).getTime() : 0,
          status: t.isPublished ? 'Published' : 'Draft',
          isDesignerTemplate: false,
          thumbnailUrl: t.thumbnail || '',
          raw: t,
        }));
        setDbTemplates(mapped);
      } else {
        setDbTemplates([]);
      }
    } catch {
      if (!silent) setDbTemplates([]);
    } finally {
      setLoadingTemplates(false);
    }
  }, []);

  useEffect(() => {
    fetchTemplates();
    refreshDesignerTemplates({ scope: 'management' }, { shareInFlight: true });
  }, [fetchTemplates, refreshDesignerTemplates]);

  // The library list changes only with these actions; designer rows update in the context
  useEffect(
    () =>
      subscribeAdminLive((message) => {
        if (['publish', 'unpublish', 'delete'].includes(message.action)) fetchTemplates({ silent: true });
      }),
    [fetchTemplates]
  );

  const typeTemplates = useMemo(() => {
    const submittedDesigner = (designerTemplates || [])
      .filter(isSubmittedTemplate)
      .map((item) => {
        const mappedStatus = getTemplateStatusLabel(item, isSuperAdmin);

        const creatorLabel =
          typeof item.createdBy === 'string'
            ? item.createdBy
            : item.createdBy?.name || item.createdBy?.userId || item.createdBy?.email || 'Designer';

        const dateSource = item.submittedAt || item.updatedAt || item.createdAt;
        const submittedDate = dateSource
          ? new Date(dateSource).toLocaleDateString('en-GB', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })
          : item.createdLabel || '—';

        return {
          id: `designer-${item.id}`,
          routeId: item.bookVId || item.id,
          name: item.title || 'Untitled Template',
          templateId: item.templateCode || item.bookVId || item.id,
          category: item.category || 'Product Based',
          createdBy: creatorLabel,
          pages: item.pages ?? (Array.isArray(item.pagesData) ? item.pagesData.length : null),
          submittedDate,
          sortTimestamp: dateSource ? new Date(dateSource).getTime() : 0,
          status: mappedStatus,
          templateType: getTemplateType(item.templateType),
          isDesignerTemplate: true,
          thumbnailUrl: item.thumbnailUrl || '',
          accentColor: item.accentColor || '#EC5137',
          raw: item,
        };
      });

    const dbBySlug = new Map(
      dbTemplates.map((d) => [String(d.templateId || d.routeId || '').toLowerCase().trim(), d])
    );
    const designerSlugs = new Set();

    const mergedDesigner = submittedDesigner.map((item) => {
      const key = String(item.templateId || '').toLowerCase().trim();
      if (key) designerSlugs.add(key);
      const matchedDb = key ? dbBySlug.get(key) : null;
      return matchedDb
        ? { ...item, planTier: matchedDb.planTier || item.planTier }
        : item;
    });

    const uniqueDbTemplates = dbTemplates.filter(
      (d) => !designerSlugs.has(String(d.templateId || d.routeId || '').toLowerCase().trim())
    );

    return [...mergedDesigner, ...uniqueDbTemplates].filter((t) => t.templateType === templateType);
  }, [designerTemplates, dbTemplates, isSuperAdmin, templateType]);

  const allTemplates = useMemo(
    () => (category === null ? typeTemplates : typeTemplates.filter((t) => isSameCategory(t.category, category))),
    [typeTemplates, category]
  );
  const categoryCounts = useMemo(() => {
    return countCategories(typeTemplates).map((entry) => {
      const items = typeTemplates.filter((t) => isSameCategory(t.category, entry.name));
      const approvedCount = items.filter((t) => t.status === 'Published' || t.status === 'Approved').length;
      return {
        ...entry,
        approvedCount,
        notApprovedCount: items.length - approvedCount,
      };
    });
  }, [typeTemplates]);

  // Stats computed from fetched templates
  const stats = useMemo(() => {
    const publishedCount = allTemplates.filter(
      (t) => t.status === 'Published' || t.status === 'Approved'
    ).length;
    const pendingCount = allTemplates.filter(
      (t) =>
        t.status === STATUS.REVIEW_PENDING ||
        (!isSuperAdmin && t.status === STATUS.UPDATED_CORRECTION)
    ).length;
    // Super Admin: still with the Admin or the designer
    const inProgressCount = allTemplates.filter((t) =>
      [STATUS.WITH_ADMIN, STATUS.UPDATED_CORRECTION, STATUS.CORRECTION].includes(t.status)
    ).length;
    const draftCount = allTemplates.filter(
      (t) =>
        t.status === STATUS.DRAFT || (!isSuperAdmin && t.status === STATUS.CORRECTION)
    ).length;
    const totalCount = allTemplates.length;

    return [
      {
        count: String(publishedCount),
        label: 'Published / Approved',
        color: 'text-[#34A853]', // green
        bgCircle: 'bg-[#34A853]/10',
        iconColor: 'text-[#34A853]',
        // Up arrow icon inside green circle
        icon: (
          <svg className="w-[1.1vw] h-[1.1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="19" x2="12" y2="5" />
            <polyline points="6 11 12 5 18 11" />
          </svg>
        )
      },
      {
        count: String(pendingCount),
        label: 'Pending Review',
        color: 'text-[#eab308]', // amber / yellow
        bgCircle: 'bg-[#fefce8]',
        iconColor: 'text-[#eab308]',
        // Document / sheet icon inside yellow circle
        icon: (
          <svg className="w-[1.1vw] h-[1.1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
            <polyline points="10 9 9 9 8 9" />
          </svg>
        )
      },
      ...(isSuperAdmin
        ? [
            {
              count: String(inProgressCount),
              label: 'In Progress',
              color: 'text-[#6366f1]',
              bgCircle: 'bg-[#eef2ff]',
              iconColor: 'text-[#4f46e5]',
              // Clock icon: waiting for the Admin or the designer
              icon: (
                <svg className="w-[1.1vw] h-[1.1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              )
            }
          ]
        : []),
      {
        count: String(draftCount),
        label: 'Draft Templates',
        color: 'text-[#38bdf8]', // cyan / sky blue
        bgCircle: 'bg-[#f0f9ff]',
        iconColor: 'text-[#0284c7]',
        // Pen / edit icon inside blue circle
        icon: (
          <svg className="w-[1.1vw] h-[1.1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
          </svg>
        )
      },
      {
        count: String(totalCount),
        label: 'Total Templates',
        color: 'text-[#f87171]', // soft red / salmon
        bgCircle: 'bg-[#fef2f2]',
        iconColor: 'text-[#f87171]',
        // Document checklist icon inside light red circle
        icon: (
          <svg className="w-[1.1vw] h-[1.1vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="9" y1="13" x2="15" y2="13" />
            <line x1="9" y1="17" x2="15" y2="17" />
          </svg>
        )
      }
    ];
  }, [allTemplates, isSuperAdmin]);

  const STATUS_FILTERS = [
    STATUS.REVIEW_PENDING,
    isSuperAdmin ? STATUS.WITH_ADMIN : STATUS.ADMIN_APPROVED,
    STATUS.UPDATED_CORRECTION,
    STATUS.CORRECTION,
    STATUS.APPROVED,
    STATUS.PUBLISHED,
    STATUS.REJECTED,
    STATUS.DRAFT,
  ];

  const filterOptions = ['All Templates', ...STATUS_FILTERS];
  const sortOptions = ['Newest First', 'Oldest First', 'Name (A-Z)'];

  const goToPage = useCallback(
    (nextPage, replace = false) => {
      const target = Math.max(1, Number(nextPage) || 1);
      const qs = searchParams.toString();
      navigate(`/templates/${target}${qs ? `?${qs}` : ''}`, { replace });
    },
    [navigate, searchParams]
  );

  // Filter and sort live in the address, so a refresh, a shared link or Back keeps them
  const statusFilter = fromUrlOption(filterOptions, searchParams.get('status'));
  const sortBy = fromUrlOption(sortOptions, searchParams.get('sort'));
  const setUrlOption = (key, options, value) => {
    const next = new URLSearchParams(searchParams);
    if (value === options[0]) next.delete(key);
    else next.set(key, toUrlOption(value));
    const qs = next.toString();
    navigate(`/templates/1${qs ? `?${qs}` : ''}`, { replace: true });
  };

  // Filter and sort
  const pageSize = 7;

  // Ensure paginated views always show /{page} in the URL (e.g. /templates/1?...)
  useEffect(() => {
    if (parsedPage === null) {
      goToPage(1, true);
    }
  }, [parsedPage, goToPage]);

  // Each type and category is its own list: a filter or page of one does not fit another
  const prevListKeyRef = useRef(`${templateType}::${category ?? ''}`);
  useEffect(() => {
    const listKey = `${templateType}::${category ?? ''}`;
    if (prevListKeyRef.current !== listKey) {
      prevListKeyRef.current = listKey;
      setSearch('');
      setFilterOpen(false);
      setSortOpen(false);
      if (currentPage !== 1) {
        goToPage(1, true);
      }
    }
  }, [templateType, category, currentPage, goToPage]);

  const visibleCategories = categoryCounts.filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase()));

  const filteredTemplates = useMemo(() => {
    const list = allTemplates.filter((item) => {
      if (statusFilter !== 'All Templates') {
        if (item.status !== statusFilter) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchName = String(item.name || '').toLowerCase().includes(q);
        const matchId = String(item.templateId || '').toLowerCase().includes(q);
        const matchAuthor = String(item.createdBy || '').toLowerCase().includes(q);
        return matchName || matchId || matchAuthor;
      }
      return true;
    });

    if (sortBy === 'Name (A-Z)') {
      return [...list].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    }
    if (sortBy === 'Oldest First') {
      return [...list].sort((a, b) => (a.sortTimestamp || 0) - (b.sortTimestamp || 0));
    }
    return [...list].sort((a, b) => (b.sortTimestamp || 0) - (a.sortTimestamp || 0));
  }, [allTemplates, search, statusFilter, sortBy]);

  const activeTotalCount = category === null ? visibleCategories.length : filteredTemplates.length;
  const totalPages = Math.ceil(activeTotalCount / pageSize) || 1;
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedCategories = useMemo(
    () => visibleCategories.slice(startIndex, startIndex + pageSize),
    [visibleCategories, startIndex, pageSize]
  );
  const paginatedTemplates = useMemo(
    () => filteredTemplates.slice(startIndex, startIndex + pageSize),
    [filteredTemplates, startIndex, pageSize]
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

  // Status Badge styling helper (matching UserManagementPage)
  const renderStatusBadge = (status) => {
    switch (status) {
      case 'Published':
      case 'Approved':
        return (
          <span className="inline-block whitespace-nowrap px-[0.9vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#ecfdf5] text-[#10b981]">
            {status}
          </span>
        );
      case 'Draft':
        return (
          <span className="inline-block whitespace-nowrap px-[0.9vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#f3f4f6] text-[#6b7280]">
            Draft
          </span>
        );
      case 'Review Pending':
        return (
          <span className="inline-block whitespace-nowrap px-[0.9vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#fef3e6] text-[#f58e1e]">
            Review Pending
          </span>
        );
      case STATUS.WITH_ADMIN:
      case 'Admin Approved':
        return (
          <span className="inline-block whitespace-nowrap px-[0.9vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#eef2ff] text-[#4f46e5]">
            {status}
          </span>
        );
      case 'Rejected':
        return (
          <span className="inline-block whitespace-nowrap px-[0.9vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#fee2e2] text-[#ef4444]">
            Rejected
          </span>
        );
      case 'Updated Correction':
        return (
          <span className="inline-block whitespace-nowrap px-[0.9vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#eff6ff] text-[#2563eb]">
            Updated Correction
          </span>
        );
      case 'Correction Pending':
        return (
          <span className="inline-block whitespace-nowrap px-[0.9vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#fee2e2] text-[#ef4444]">
            Correction Pending
          </span>
        );
      case 'Awaking Publication':
        return (
          <span className="inline-block whitespace-nowrap px-[0.9vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#faf5ff] text-[#a855f7]">
            Awaking Publication
          </span>
        );
      default:
        return (
          <span className="inline-block whitespace-nowrap px-[0.9vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-gray-100 text-gray-600">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="w-full h-[calc(100vh-4vw)] flex flex-col gap-[1vw] font-sans text-slate-800 antialiased overflow-hidden">
      {/* Top Header */}
      <div className="flex items-center justify-between shrink-0 min-h-[3.1vw]">
        {category === null ? (
          <div>
            <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
              {isPopupList ? 'Popup Templates' : 'Book Templates'}
            </h1>
            <p className="text-[0.76vw] text-slate-600 font-normal mt-[0.1vw]">
              Choose a category to view its {isPopupList ? 'popup' : 'book'} templates.
            </p>
          </div>
        ) : (
          <div className="flex items-center gap-[0.7vw]">
            <button
              type="button"
              onClick={() => navigate(getTemplateListPath(templateType))}
              className="flex items-center gap-[0.4vw] text-gray-600 hover:text-gray-900 bg-white hover:bg-gray-50 border border-gray-200 px-[0.9vw] py-[0.45vw] rounded-[0.5vw] shadow-xs text-[0.78vw] font-medium transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-[0.9vw] h-[0.9vw] text-gray-500" />
              <span>Back to Categories</span>
            </button>
            <span className="text-gray-300">|</span>
            <h1 className="text-[0.8vw] font-medium text-slate-700">
              {category}
            </h1>
          </div>
        )}

        <AdminHeaderActions />
      </div>

      {/* Stat Cards (matching LeadFormAnalytics) */}
      <div className={`grid grid-cols-2 ${isSuperAdmin ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-[0.8vw] shrink-0`}>
        {stats.map((st, i) => (
          <div
            key={i}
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
            <div className={`w-[2.4vw] h-[2.4vw] rounded-full ${st.bgCircle} flex items-center justify-center ${st.iconColor} shrink-0`}>
              {st.icon}
            </div>
          </div>
        ))}
      </div>

      {/* Toolbar Card (matching TicketsModerationPage) */}
      <div className="bg-white rounded-[0.75vw] border border-slate-200/90 p-[0.9vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-col md:flex-row md:items-center justify-between gap-[0.8vw] shrink-0">
          {/* Search Bar on the Left */}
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
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (currentPage !== 1) goToPage(1, true);
                }}
                placeholder={category === null ? 'Search category...' : 'Search by Id, Name...'}
                className="w-full pl-[2.4vw] pr-[1vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all font-normal shadow-xs"
              />
            </div>
          </div>

          {/* Right Actions: Filter by & Sort by */}
          <div ref={menusRef} className={`${category === null ? 'hidden' : 'flex'} items-center gap-[0.7vw] flex-wrap`}>
            {/* Filter by Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setFilterOpen(!filterOpen);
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
                <span className="font-medium text-slate-800">{statusFilter}</span>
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
                  {filterOptions.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => {
                        setUrlOption('status', filterOptions, cat);
                        setFilterOpen(false);
                      }}
                      className={`w-full text-left px-[0.8vw] py-[0.42vw] rounded-[0.4vw] transition-colors cursor-pointer ${
                        statusFilter === cat ? 'text-[#F05338] font-medium bg-orange-50/60' : 'text-slate-700 hover:bg-slate-50 font-normal'
                      }`}
                    >
                      {cat}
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
                  setSortOpen(!sortOpen);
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
                  {sortOptions.map((opt) => (
                    <button
                      key={opt}
                      onClick={() => {
                        setUrlOption('sort', sortOptions, opt);
                        setSortOpen(false);
                      }}
                      className={`w-full text-left px-[0.8vw] py-[0.42vw] rounded-[0.4vw] transition-colors cursor-pointer ${
                        sortBy === opt ? 'text-[#F05338] font-medium bg-orange-50/60' : 'text-slate-700 hover:bg-slate-50 font-normal'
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

      {category === null ? (
        <div className="flex-1 min-h-0 flex flex-col bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
          <table className="w-full table-fixed text-center border-collapse text-[0.76vw] shrink-0">
            <colgroup>
              <col className="w-[8%]" />
              <col className="w-[28%]" />
              <col className="w-[14%]" />
              <col className="w-[15%]" />
              <col className="w-[15%]" />
              <col className="w-[20%]" />
            </colgroup>
            <thead className="bg-slate-50">
              <tr className="bg-slate-50/80 text-slate-600 font-semibold text-[0.72vw] border-b border-slate-200 tracking-wide uppercase">
                <th className="py-[0.7vw] px-[1vw] text-center whitespace-nowrap">S.No</th>
                <th className="py-[0.7vw] px-[1.2vw] text-center whitespace-nowrap">Category</th>
                <th className="py-[0.7vw] px-[1.2vw] text-center whitespace-nowrap">Templates</th>
                <th className="py-[0.7vw] px-[1.2vw] text-center whitespace-nowrap">Approved</th>
                <th className="py-[0.7vw] px-[1.2vw] text-center whitespace-nowrap">Not Approved</th>
                <th className="py-[0.7vw] px-[1vw] text-center whitespace-nowrap">Action</th>
              </tr>
            </thead>
          </table>
          <CustomScrollbar direction="vertical" className="flex-1 min-h-0">
            <table className="w-full table-fixed text-center border-collapse text-[0.76vw]">
              <colgroup>
                <col className="w-[8%]" />
                <col className="w-[28%]" />
                <col className="w-[14%]" />
                <col className="w-[15%]" />
                <col className="w-[15%]" />
                <col className="w-[20%]" />
              </colgroup>
              <tbody className="divide-y divide-slate-100 text-[0.76vw] font-normal text-slate-700">
                {(loadingTemplates || loadingDesignerTemplates) && categoryCounts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-[3vw] text-center text-slate-500">
                      <div className="inline-flex items-center gap-[0.5vw]">
                        <Loader2 className="w-[1.1vw] h-[1.1vw] animate-spin text-[#F05338]" />
                        <span>Loading categories...</span>
                      </div>
                    </td>
                  </tr>
                ) : visibleCategories.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-[3vw] text-center text-slate-500">
                      No categories found.
                    </td>
                  </tr>
                ) : (
                  paginatedCategories.map(({ name, count, approvedCount, notApprovedCount }, index) => (
                    <tr
                      key={name}
                      onClick={() => navigate(getTemplateListPath(templateType, name))}
                      className="hover:bg-[#fafafa] transition-colors duration-150 cursor-pointer"
                    >
                      <td className="py-[1.05vw] px-[1vw] text-slate-500 font-medium">{startIndex + index + 1}</td>
                      <td className="py-[1.05vw] px-[1.2vw] font-medium text-[#111827] truncate" title={name}>
                        {name}
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563] font-medium">{count}</td>
                      <td className="py-[1.05vw] px-[1.2vw]">
                        <span className="inline-block whitespace-nowrap px-[0.85vw] py-[0.25vw] rounded-full text-[0.72vw] font-medium bg-[#ecfdf5] text-[#10b981]">
                          {approvedCount}
                        </span>
                      </td>
                      <td className="py-[1.05vw] px-[1.2vw]">
                        <span className="inline-block whitespace-nowrap px-[0.85vw] py-[0.25vw] rounded-full text-[0.72vw] font-medium bg-[#fef3c7] text-[#d97706]">
                          {notApprovedCount}
                        </span>
                      </td>
                      <td className="py-[1.05vw] px-[0.6vw]">
                        <Link
                          to={getTemplateListPath(templateType, name)}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-[0.3vw] px-[0.8vw] py-[0.42vw] rounded-[0.55vw] bg-[#fef2f2] text-[#ef4444] hover:bg-[#fee2e2] transition text-[0.72vw] font-medium whitespace-nowrap"
                        >
                          <span>View Templates</span>
                          <ArrowUpRight className="w-[0.85vw] h-[0.85vw] shrink-0" />
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CustomScrollbar>
          {/* Pagination Controls */}
          <div className="flex items-center justify-between text-[0.74vw] text-slate-600 px-[1.1vw] py-[0.75vw] border-t border-slate-100 shrink-0">
            <span>
              Showing {visibleCategories.length > 0 ? startIndex + 1 : 0}–
              {Math.min(startIndex + pageSize, visibleCategories.length)} of {visibleCategories.length}{' '}
              {visibleCategories.length === 1 ? 'Category' : 'Categories'}
            </span>

            <div className="flex items-center gap-[0.3vw]">
              <button
                type="button"
                disabled={safeCurrentPage <= 1}
                onClick={() => goToPage(Math.max(1, safeCurrentPage - 1))}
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
                  onClick={() => typeof page === 'number' && goToPage(page)}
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
                onClick={() => goToPage(Math.min(totalPages, safeCurrentPage + 1))}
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
      ) : (
      <div className="flex-1 min-h-0 flex flex-col bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
        <table className="w-full table-fixed text-center border-collapse text-[0.76vw] shrink-0">
            <colgroup>
              <col className="w-[6%]" />
              <col className="w-[9%]" />
              <col className="w-[17%]" />
              <col className="w-[9%]" />
              <col className="w-[8%]" />
              <col className="w-[12%]" />
              <col className="w-[12%]" />
              <col className="w-[15%]" />
              <col className="w-[12%]" />
            </colgroup>
            <thead className="bg-slate-50">
              <tr className="bg-slate-50/80 text-slate-600 font-semibold text-[0.72vw] border-b border-slate-200 tracking-wide uppercase">
                <th className="py-[0.7vw] px-[1vw] text-center whitespace-nowrap">S.No</th>
                <th className="py-[0.7vw] px-[1.5vw] text-center whitespace-nowrap">Template</th>
                <th className="py-[0.7vw] px-[1.2vw] text-center whitespace-nowrap">Template Name</th>
                <th className="py-[0.7vw] px-[1.2vw] text-center whitespace-nowrap">Pages</th>
                <th className="py-[0.7vw] px-[1.2vw] text-center whitespace-nowrap">Plan</th>
                <th className="py-[0.7vw] px-[1.2vw] text-center whitespace-nowrap">Created By</th>
                <th className="py-[0.7vw] px-[1.2vw] text-center whitespace-nowrap">Submitted Date</th>
                <th className="py-[0.7vw] px-[1.2vw] text-center whitespace-nowrap">Status</th>
                <th className="py-[0.7vw] px-[1vw] text-center whitespace-nowrap">Action</th>
              </tr>
            </thead>
          </table>
          <CustomScrollbar direction="vertical" className="flex-1 min-h-0">
            <table className="w-full table-fixed text-center border-collapse text-[0.76vw]">
              <colgroup>
                <col className="w-[6%]" />
                <col className="w-[9%]" />
                <col className="w-[17%]" />
                <col className="w-[9%]" />
                <col className="w-[8%]" />
                <col className="w-[12%]" />
                <col className="w-[12%]" />
                <col className="w-[15%]" />
                <col className="w-[12%]" />
              </colgroup>
              <tbody className="divide-y divide-slate-100 text-[0.76vw] font-normal text-slate-700">
                {(loadingTemplates || loadingDesignerTemplates) && allTemplates.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-[3vw] text-center text-slate-500">
                      <div className="inline-flex items-center gap-[0.5vw]">
                        <Loader2 className="w-[1.1vw] h-[1.1vw] animate-spin text-[#F05338]" />
                        <span>Loading templates...</span>
                      </div>
                    </td>
                  </tr>
                ) : paginatedTemplates.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-[3vw] text-center text-slate-500">
                      No {isPopupList ? 'popup' : 'book'} templates found.
                    </td>
                  </tr>
                ) : (
                  paginatedTemplates.map((template, index) => (
                  <tr
                    key={template.id}
                    onClick={() =>
                      navigate(`/templates/${template.routeId || template.templateId || template.id}`, {
                        state: { template, listPath: `${location.pathname}${location.search}` }
                      })
                    }
                    className="group hover:bg-[#fafafa] transition-colors duration-150 cursor-pointer"
                  >
                    {/* S.No */}
                    <td className="py-[1.05vw] px-[1vw] text-center text-slate-500 font-medium">
                      {startIndex + index + 1}
                    </td>

                    {/* Template Thumbnail */}
                    <td className="py-[1.05vw] px-[1.5vw] text-center">
                      {template.isDesignerTemplate ? (
                        <DesignerTemplateThumbnail
                          title={template.name}
                          accentColor={template.accentColor}
                          thumbnailUrl={template.thumbnailUrl}
                          className="w-[3.2vw] h-[2.3vw] mx-auto"
                        />
                      ) : template.thumbnailUrl ? (
                        <div className="w-[3.2vw] h-[2.3vw] mx-auto rounded-[0.35vw] overflow-hidden border border-slate-200/80 shadow-2xs bg-slate-50">
                          <img
                            src={template.thumbnailUrl}
                            alt={template.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className="w-[3.2vw] h-[2.3vw] mx-auto rounded-[0.35vw] bg-[#1e2330] overflow-hidden border border-slate-200/80 shadow-2xs flex items-center justify-center p-[0.15vw]">
                          <div className="w-full h-full flex gap-[1px] bg-gray-700 rounded-[1px] overflow-hidden">
                            <div className="w-1/2 h-full bg-[#181c24] flex flex-col justify-center items-center p-[0.2vw]">
                              <div className="w-[1vw] h-[0.7vw] bg-[#334155] rounded-[1px] mb-[0.2vw]" />
                              <div className="w-[1.2vw] h-[2px] bg-[#64748b] rounded-full" />
                            </div>
                            <div className="w-1/2 h-full bg-white flex flex-col justify-center items-start p-[0.2vw] gap-[2px]">
                              <div className="w-[0.9vw] h-[2px] bg-gray-400 rounded-full" />
                              <div className="w-[0.6vw] h-[2px] bg-gray-300 rounded-full" />
                              <div className="w-[0.8vw] h-[2px] bg-gray-300 rounded-full" />
                            </div>
                          </div>
                        </div>
                      )}
                    </td>

                    {/* Template Name */}
                    <td className="py-[1.05vw] px-[1.2vw] font-medium text-[#111827]">
                      {template.name}
                    </td>

                    {/* Pages */}
                    <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                      {template.pages != null
                        ? `${template.pages} ${template.pages === 1 ? 'Page' : 'Pages'}`
                        : '—'}
                    </td>

                    {/* Plan */}
                    <td className="py-[1.05vw] px-[1.2vw]">
                      {(() => {
                        const tier = template.planTier || 'Free';
                        const badgeClass =
                          tier === 'Diamond'
                            ? 'bg-purple-50 text-purple-700 border-purple-200'
                            : tier === 'Gold'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : tier === 'Silver'
                            ? 'bg-slate-100 text-slate-700 border-slate-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200';
                        return (
                          <span className={`inline-flex items-center px-[0.6vw] py-[0.18vw] rounded-full text-[0.68vw] font-medium border ${badgeClass}`}>
                            {tier}
                          </span>
                        );
                      })()}
                    </td>

                    {/* Created By */}
                    <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                      {template.createdBy}
                    </td>

                    {/* Submitted Date */}
                    <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                      {template.submittedDate}
                    </td>

                    {/* Status */}
                    <td className="py-[1.05vw] px-[0.3vw] text-center">
                      {renderStatusBadge(template.status)}
                    </td>

                    {/* Action: View Details ↗ */}
                    <td className="py-[1.05vw] px-[0.6vw] text-center">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/templates/${template.routeId || template.templateId || template.id}`, {
                            state: { template, listPath: `${location.pathname}${location.search}` }
                          });
                        }}
                        className="inline-flex items-center gap-[0.3vw] px-[0.8vw] py-[0.42vw] rounded-[0.55vw] bg-[#fef2f2] text-[#ef4444] hover:bg-[#fee2e2] transition text-[0.72vw] font-medium whitespace-nowrap cursor-pointer"
                      >
                        <span>View Details</span>
                        <svg
                          className="w-[0.75vw] h-[0.75vw] text-[#ef4444] stroke-[2.2] shrink-0"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <line x1="7" y1="17" x2="17" y2="7" />
                          <polyline points="7 7 17 7 17 17" />
                        </svg>
                      </button>
                    </td>
                  </tr>
                  ))
                )}
              </tbody>
            </table>
          </CustomScrollbar>

        {/* Pagination Controls */}
        <div className="flex items-center justify-between text-[0.74vw] text-slate-600 px-[1.1vw] py-[0.75vw] border-t border-slate-100 shrink-0">
          <span>
            Showing {filteredTemplates.length > 0 ? startIndex + 1 : 0}–
            {Math.min(startIndex + pageSize, filteredTemplates.length)} of {filteredTemplates.length} Templates
          </span>

          <div className="flex items-center gap-[0.3vw]">
            <button
              type="button"
              disabled={safeCurrentPage <= 1}
              onClick={() => goToPage(Math.max(1, safeCurrentPage - 1))}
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
                onClick={() => typeof page === 'number' && goToPage(page)}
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
              onClick={() => goToPage(Math.min(totalPages, safeCurrentPage + 1))}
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
      )}
    </div>
  );
}
