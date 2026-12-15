import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Search, X, ArrowLeft, Check, ChevronDown, ArrowRight, FileText, FilePlus } from 'lucide-react';
import { Icon } from '@iconify/react';
import axios from 'axios';
import { getBookPageUrl } from '../utils/templateAssets';
import { useEntitlements } from '../../../store/hooks';
import { getFeaturePlanAccess, shuffleArray } from '../../../utils/featureEntitlements';

// Global cache to store fetched template SVG strings so they load instantly on subsequent opens
const templateCache = {};

/**
 * Renders `.svg` template previews inline so external `<image href="/storage/...">`
 * inside the SVG is not blocked by browser SVG-in-<img> security restrictions.
 */
function SvgPagePreview({ url, alt = '', className = '' }) {
  const isSvg = Boolean(url && /\.svg(\?|$)/i.test(url));
  const [svgMarkup, setSvgMarkup] = useState(() => (isSvg && templateCache[url] ? templateCache[url] : null));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isSvg || !url) {
      setSvgMarkup(null);
      setFailed(false);
      return undefined;
    }
    if (templateCache[url]) {
      setSvgMarkup(templateCache[url]);
      setFailed(false);
      return undefined;
    }
    let active = true;
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((text) => {
        if (!active) return;
        if (text && text.includes('<svg')) {
          const normalized = text.replace(/<svg([^>]*)>/i, (_m, attrs) => {
            const cleaned = attrs
              .replace(/\swidth=(['"])[^'"]*\1/gi, '')
              .replace(/\sheight=(['"])[^'"]*\1/gi, '');
            return `<svg${cleaned} width="100%" height="100%">`;
          });
          templateCache[url] = normalized;
          setSvgMarkup(normalized);
        } else {
          setFailed(true);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [isSvg, url]);

  if (!isSvg || failed) {
    return <img src={url} alt={alt} className={className} loading="lazy" />;
  }

  if (!svgMarkup) {
    return <div className={`${className} bg-white`} aria-label={alt} />;
  }

  return (
    <div
      className={`${className} flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:max-w-full [&>svg]:max-h-full [&>svg]:block`}
      aria-label={alt}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}

// Rich curated metadata matching backend book folders
const TEMPLATE_METADATA = {
  interior_book: {
    title: 'Corporate Modern',
    category: 'Industrial',
    badge: 'Industrial',
    dim: 'A4 (Portrait)',
    desc: 'A clean and professional template perfect for company profiles, business presentations and corporate brochures.',
    popular: true,
    popularity: 100
  },
  mobile_book: {
    title: 'Mobile App & Tech Showcase',
    category: 'Product Catalog',
    badge: 'Product Catalog',
    dim: 'A4 (Portrait)',
    desc: 'Full 12-page digital mobile app, tech device showcase and modern product catalog booklet.',
    popular: true,
    popularity: 99
  }
};

// Default fallback list (populated dynamically from /api/templates/books)
const DEFAULT_BACKEND_BOOKS = [];

const PREVIEW_PAPER_SIZES = [
  { id: 'corporate', label: 'A4 (210 × 297 mm)', width: 210, height: 297 },
  { id: 'large_catalogue', label: 'A3 (297 × 420 mm)', width: 297, height: 420 },
  { id: 'mini', label: 'A5 (148 × 210 mm)', width: 148, height: 210 },
  { id: 'letter', label: 'Letter (216 × 279 mm)', width: 216, height: 279 },
  { id: 'legal', label: 'Legal (216 × 356 mm)', width: 216, height: 356 },
  { id: 'dl', label: 'DL Flyer (99 × 210 mm)', width: 99, height: 210 },
  { id: 'square', label: 'Square (210 × 210 mm)', width: 210, height: 210 }
];

const PAPER_SIZES = PREVIEW_PAPER_SIZES;

const TemplateModal = ({
  showTemplateModal,
  setShowTemplateModal,
  clearCanvas,
  loadTemplate,
  pages = [],
  activePageIndex = 0,
  templateTargetIndex = null,
  currentBook = null,
  flipbookDimensions = null,
  onAddTemplatePages
}) => {
  const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
  const entitlements = useEntitlements();
  const featureAccess = getFeaturePlanAccess(entitlements);

  // Step state: null = template list view; object = page selection view
  const [selectedTemplate, setSelectedTemplate] = useState(null);

  // Gallery filters & state
  const [activeTab, setActiveTab] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [dynamicBooks, setDynamicBooks] = useState(DEFAULT_BACKEND_BOOKS);
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(true);

  // Existing flipbook paper size & orientation calculation (read-only)
  const existingPaperSizeLabel = useMemo(() => {
    if (currentBook?.paperSize) return currentBook.paperSize;
    if (currentBook?.meta?.paperSize) return currentBook.meta.paperSize;

    let w = flipbookDimensions?.width;
    let h = flipbookDimensions?.height;

    if (!w || !h) {
      for (const p of pages) {
        const htmlStr = p.html || p.content || '';
        const match = htmlStr.match(/viewBox=["']\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*["']/i);
        if (match && parseFloat(match[3]) > 0 && parseFloat(match[4]) > 0) {
          w = parseFloat(match[3]);
          h = parseFloat(match[4]);
          break;
        }
      }
    }

    if (!w || !h) {
      w = currentBook?.width || 210;
      h = currentBook?.height || 297;
    }

    const bookOrientation = (
      currentBook?.orientation ||
      currentBook?.meta?.orientation ||
      (w > h ? 'landscape' : w === h ? 'square' : 'portrait')
    ).toLowerCase();

    const isClose = (val, target) => Math.abs(val - target) <= 2;

    if (isClose(w, 210) && isClose(h, 297)) return 'A4 (Portrait)';
    if (isClose(w, 297) && isClose(h, 210)) return 'A4 (Landscape)';
    if (isClose(w, 210) && isClose(h, 210)) return 'Square (210 × 210 mm)';
    if (isClose(w, 420) && isClose(h, 297)) return 'A3 (Landscape)';
    if (isClose(w, 297) && isClose(h, 420)) return 'A3 (Portrait)';
    if (isClose(w, 216) && isClose(h, 279)) return 'Letter (Portrait)';
    if (isClose(w, 279) && isClose(h, 216)) return 'Letter (Landscape)';
    if (isClose(w, 148) && isClose(h, 210)) return 'A5 (Portrait)';
    if (isClose(w, 210) && isClose(h, 148)) return 'A5 (Landscape)';

    const capitalizedOri = bookOrientation.charAt(0).toUpperCase() + bookOrientation.slice(1);
    return `${Math.round(w)} × ${Math.round(h)} mm (${capitalizedOri})`;
  }, [currentBook, flipbookDimensions, pages]);

  // Page Selection View State (Step 2)
  const [selectedPageIndices, setSelectedPageIndices] = useState(new Set());
  const [activePreviewPageIndex, setActivePreviewPageIndex] = useState(0);
  
  // Dropdown refs
  const placementDropdownRef = useRef(null);
  const targetPageDropdownRef = useRef(null);

  // Paper Size & Orientation (Labels) and Placement & Target Page (Dropdowns)
  const [selectedPaperSize, setSelectedPaperSize] = useState('A4 (210 × 297 mm)');
  const [selectedOrientation, setSelectedOrientation] = useState('Portrait');
  const [placement, setPlacement] = useState('replace');
  const [targetPageIndex, setTargetPageIndex] = useState(() => {
    const editorCount = Math.max(pages?.length || 0, 1);
    const activeIdx = templateTargetIndex !== null ? templateTargetIndex : (activePageIndex >= 0 ? activePageIndex : 0);
    return Math.min(Math.max(activeIdx, 0), editorCount - 1);
  });

  const [isPlacementOpen, setIsPlacementOpen] = useState(false);
  const [isTargetPageOpen, setIsTargetPageOpen] = useState(false);
  const [isApplying, setIsApplying] = useState(false);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (placementDropdownRef.current && !placementDropdownRef.current.contains(e.target)) setIsPlacementOpen(false);
      if (targetPageDropdownRef.current && !targetPageDropdownRef.current.contains(e.target)) setIsTargetPageOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch dynamic books from backend
  useEffect(() => {
    let isMounted = true;
    const fetchBooks = async () => {
      try {
        if (isMounted) setIsLoadingTemplates(true);
        const res = await axios.get(`${backendUrl}/api/templates/books`);
        if (isMounted && res.data?.books && Array.isArray(res.data.books)) {
          const parsed = res.data.books.map(b => {
            const meta = TEMPLATE_METADATA[b.slug] || TEMPLATE_METADATA[b.id] || {};
            const fullThumb = b.thumbnail?.startsWith('http') ? b.thumbnail : `${backendUrl}${b.thumbnail || ''}`;
            const fullPages = (b.pages || []).map(p => (p.startsWith('http') ? p : `${backendUrl}${p}`));
            return {
              id: b.id,
              objectId: b.objectId || b.id,
              folder: b.folder,
              title: b.title || b.name || meta.title || b.folder || 'Template Book',
              category: b.category || meta.category || 'Product Catalog',
              badge: b.badge || meta.badge || `${b.pagesCount || 1} Pages Book`,
              dim: b.dim || meta.dim || 'A4 (Portrait)',
              formatLabel: b.formatLabel || '',
              width: Number(b.width) || 0,
              height: Number(b.height) || 0,
              desc: b.desc || b.description || meta.desc || `Full ${b.pagesCount || 1} page template book.`,
              pagesCount: b.pagesCount || (fullPages.length || 1),
              totalSize: b.totalSize || 0,
              thumbnail: fullThumb,
              pages: fullPages,
              isMultiPageBook: b.isMultiPageBook,
              planTier: b.planTier || 'Free',
            };
          });
          setDynamicBooks(shuffleArray(parsed));
        }
      } catch (err) {
        console.warn('Could not load backend template books:', err);
      } finally {
        if (isMounted) setIsLoadingTemplates(false);
      }
    };
    fetchBooks();
    return () => {
      isMounted = false;
    };
  }, [backendUrl]);

  // Keep targetPageIndex in sync with editor's current page count and active page
  useEffect(() => {
    const editorCount = Math.max(pages?.length || 0, 1);
    const activeIdx = templateTargetIndex !== null ? templateTargetIndex : (activePageIndex >= 0 ? activePageIndex : 0);
    setTargetPageIndex(Math.min(Math.max(activeIdx, 0), editorCount - 1));
  }, [templateTargetIndex, activePageIndex, pages?.length]);

  // When selectedTemplate changes, initialize page selection state & sync target page with editor
  useEffect(() => {
    if (selectedTemplate) {
      const pCount = selectedTemplate.pages?.length || selectedTemplate.pagesCount || 1;
      // Default: all pages selected
      setSelectedPageIndices(new Set(Array.from({ length: pCount }, (_, i) => i)));
      setActivePreviewPageIndex(0);
      setPlacement('replace');

      const w = Number(selectedTemplate.width) || 0;
      const h = Number(selectedTemplate.height) || 0;
      const dimStr = String(selectedTemplate.dim || '');
      const inferredOri = /landscape/i.test(dimStr) || (w > h && w > 0 && h > 0)
        ? 'Landscape'
        : /square/i.test(dimStr) || (w === h && w > 0)
        ? 'Square'
        : 'Portrait';
      const labelPrefix = selectedTemplate.formatLabel || dimStr.split(' ')[0] || 'A4';
      const inferredPaperSize = w > 0 && h > 0
        ? `${labelPrefix} (${Math.round(w)} × ${Math.round(h)} mm)`
        : dimStr || 'A4 (210 × 297 mm)';
      setSelectedPaperSize(inferredPaperSize);
      setSelectedOrientation(inferredOri);

      // Fetch editor's current page index on template selection
      const editorCount = Math.max(pages?.length || 0, 1);
      const activeIdx = templateTargetIndex !== null ? templateTargetIndex : (activePageIndex >= 0 ? activePageIndex : 0);
      setTargetPageIndex(Math.min(Math.max(activeIdx, 0), editorCount - 1));
    }
  }, [selectedTemplate, pages?.length, templateTargetIndex, activePageIndex]);

  // All combined templates
  const allTemplates = useMemo(() => {
    return dynamicBooks;
  }, [dynamicBooks]);

  // Categories list
  const categories = useMemo(() => {
    const set = new Set(['All']);
    allTemplates.forEach(t => {
      if (t.category) set.add(t.category);
    });
    return Array.from(set);
  }, [allTemplates]);

  // Filtered templates in Gallery View
  const filteredTemplates = useMemo(() => {
    return allTemplates.filter(t => {
      const matchesCategory = activeTab === 'All' || t.category === activeTab;
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q || t.title.toLowerCase().includes(q) || (t.desc && t.desc.toLowerCase().includes(q));
      return matchesCategory && matchesSearch;
    });
  }, [allTemplates, activeTab, searchQuery]);

  // Compute pages list for selectedTemplate
  const currentTemplatePages = useMemo(() => {
    if (!selectedTemplate) return [];
    if (Array.isArray(selectedTemplate.pages) && selectedTemplate.pages.length > 0) {
      return selectedTemplate.pages.map((urlOrData, idx) => ({
        index: idx,
        pageNumber: idx + 1,
        name: `Page ${idx + 1}`,
        url: urlOrData,
        rawSvg: selectedTemplate.rawSvg || null
      }));
    }
    const pCount = selectedTemplate.pagesCount || 1;
    return Array.from({ length: pCount }, (_, idx) => ({
      index: idx,
      pageNumber: idx + 1,
      name: `Page ${idx + 1}`,
      url: selectedTemplate.folder ? getBookPageUrl(selectedTemplate.folder, idx + 1) : selectedTemplate.thumbnail,
      rawSvg: selectedTemplate.rawSvg || null
    }));
  }, [selectedTemplate]);

  // Toggle single page selection (only toggles selection, does not change preview)
  const togglePageSelection = (idx, e) => {
    if (e) e.stopPropagation();
    setSelectedPageIndices(prev => {
      const next = new Set(prev);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  };

  // Preview page when card is clicked
  const handlePreviewPage = (idx) => {
    setActivePreviewPageIndex(idx);
  };

  // Toggle select all
  const toggleSelectAll = () => {
    if (selectedPageIndices.size === currentTemplatePages.length) {
      setSelectedPageIndices(new Set());
    } else {
      setSelectedPageIndices(new Set(currentTemplatePages.map((_, i) => i)));
    }
  };

  // Submit adding selected pages into flipbook
  const handleConfirmAddPages = async () => {
    if (selectedPageIndices.size === 0) return;
    setIsApplying(true);

    const sortedIndices = Array.from(selectedPageIndices).sort((a, b) => a - b);
    const chosenPages = sortedIndices.map(idx => currentTemplatePages[idx]).filter(Boolean);

    try {
      if (typeof onAddTemplatePages === 'function') {
        await onAddTemplatePages({
          selectedPages: chosenPages,
          placement,
          targetIndex: parseInt(targetPageIndex, 10),
          paperSize: selectedPaperSize,
          orientation: selectedOrientation
        });
      } else if (typeof loadTemplate === 'function') {
        // Fallback for direct load
        const firstPage = chosenPages[0];
        await loadTemplate(firstPage.url, firstPage.rawSvg);
        setShowTemplateModal(false);
      }
    } catch (err) {
      console.error('Failed to add template pages:', err);
    } finally {
      setIsApplying(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100000] w-screen h-screen bg-black/60 flex items-center justify-center p-[2vw] backdrop-blur-sm select-none animate-in fade-in duration-200"
      onClick={() => setShowTemplateModal(false)}
    >
      <div
        className="bg-white rounded-[0.9vw] shadow-2xl border border-slate-200/80 w-full max-w-[78vw] h-[86vh] max-h-[86vh] flex flex-col overflow-hidden relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Loading Overlay */}
        {isApplying && (
          <div className="absolute inset-0 z-[300] bg-white/90 backdrop-blur-sm flex flex-col items-center justify-center">
            <div className="animate-spin rounded-full h-[3vw] w-[3vw] border-4 border-gray-200 border-t-[#F05338] mb-[1vw]" />
            <p className="text-slate-900 font-semibold text-[1.1vw]">Adding Pages to Flipbook...</p>
            <p className="text-slate-500 text-[0.75vw] mt-[0.2vw]">Formatting vector canvas and layer structures</p>
          </div>
        )}

        {/* VIEW 2: PAGE SELECTION VIEW (Exact match to uploaded user screenshot) */}
        {selectedTemplate ? (
          <div className="flex-1 flex flex-col h-full overflow-hidden p-[1.5vw] bg-white">
            {/* Modal Header */}
            <div className="flex items-start justify-between pb-[1vw] border-b border-gray-100 flex-shrink-0">
              <div>
                <div className="flex items-center gap-[0.75vw]">
                  <button
                    onClick={() => setSelectedTemplate(null)}
                    className="flex items-center gap-[0.3vw] text-[0.75vw] font-medium text-gray-400 hover:text-gray-800 transition-colors cursor-pointer mr-[0.4vw]"
                    title="Back to All Templates"
                  >
                    <ArrowLeft size="1vw" />
                    <span>Templates</span>
                  </button>
                  <span className="text-gray-300">|</span>
                  <h2 className="text-[1.4vw] font-bold text-gray-900 tracking-tight leading-tight">
                    {selectedTemplate.title}
                  </h2>
                  <span className="px-[0.6vw] py-[0.15vw] bg-[#FEF2F2] text-[#ea543a] text-[0.7vw] font-semibold rounded-[0.3vw]">
                    {selectedTemplate.badge || selectedTemplate.category}
                  </span>
                </div>
                <p className="text-[0.75vw] text-gray-400 font-normal mt-[0.3vw] leading-relaxed max-w-[55vw]">
                  {selectedTemplate.desc}
                </p>
              </div>

              {/* Red Close Button */}
              <button
                onClick={() => setShowTemplateModal(false)}
                className="p-[0.4vw] rounded-full hover:bg-red-50 text-[#ea543a] transition-colors cursor-pointer"
                title="Close"
              >
                <X className="w-[1.4vw] h-[1.4vw]" />
              </button>
            </div>

            {/* Modal Main Body: 2 Columns */}
            <div className="flex-1 flex gap-[1.8vw] pt-[1.2vw] overflow-hidden">
              {/* Left Column: Select Pages to Add Grid */}
              <div className="w-[58%] flex flex-col h-full overflow-hidden border-r border-gray-100 pr-[1.2vw]">
                {/* Header Row: Title & Select All (N) */}
                <div className="flex items-center justify-between mb-[0.8vw] flex-shrink-0">
                  <h3 className="text-[0.9vw] font-bold text-gray-800">Select Pages to Add</h3>
                  <button
                    onClick={toggleSelectAll}
                    className="flex items-center gap-[0.4vw] text-[0.75vw] font-medium text-gray-600 hover:text-gray-900 transition-colors cursor-pointer"
                  >
                    <div
                      className={`w-[1.2vw] h-[1.2vw] rounded-full flex items-center justify-center transition-all ${selectedPageIndices.size === currentTemplatePages.length && currentTemplatePages.length > 0
                        ? 'bg-[#ea543a] text-white'
                        : 'border-2 border-[#ea543a] bg-white'
                        }`}
                    >
                      {selectedPageIndices.size === currentTemplatePages.length && currentTemplatePages.length > 0 && (
                        <Check size="0.75vw" strokeWidth={3} />
                      )}
                    </div>
                    <span>Select All ({currentTemplatePages.length})</span>
                  </button>
                </div>

                {/* Pages Grid (3 cols for Landscape, 4 cols for Portrait/Square) */}
                <div className="flex-1 overflow-y-auto custom-scrollbar pr-[0.4vw]">
                  <div className={`grid gap-[0.8vw] pb-[1vw] ${selectedOrientation === 'Landscape' ? 'grid-cols-3' : 'grid-cols-4'}`}>
                    {currentTemplatePages.map((page, idx) => {
                      const isSelected = selectedPageIndices.has(idx);
                      const isPreviewed = activePreviewPageIndex === idx;
                      const tw = Number(selectedTemplate?.width) || 0;
                      const th = Number(selectedTemplate?.height) || 0;
                      const cardAspectRatio = tw > 0 && th > 0
                        ? `${tw} / ${th}`
                        : selectedOrientation === 'Landscape'
                        ? '420 / 297'
                        : selectedOrientation === 'Square'
                        ? '1 / 1'
                        : '1 / 1.3';

                      return (
                        <div
                          key={idx}
                          onClick={() => handlePreviewPage(idx)}
                          style={{ aspectRatio: cardAspectRatio }}
                          className={`group bg-white rounded-[0.5vw] border overflow-hidden relative cursor-pointer transition-all duration-200 flex flex-col items-center justify-center p-[0.3vw] shadow-sm hover:shadow-md ${isPreviewed
                            ? 'border-[#ea543a] ring-2 ring-[#ea543a]/30'
                            : isSelected
                              ? 'border-[#ea543a]'
                              : 'border-gray-200 hover:border-gray-300'
                            }`}
                        >
                          {/* Circular Selection Checkbox (Top-Left) */}
                          <button
                            onClick={(e) => togglePageSelection(idx, e)}
                            className="absolute top-[0.4vw] left-[0.4vw] z-20 cursor-pointer"
                          >
                            <div
                              className={`w-[1.2vw] h-[1.2vw] rounded-full flex items-center justify-center transition-colors shadow-sm ${isSelected
                                ? 'bg-[#ea543a] text-white'
                                : 'border-2 border-[#ea543a] bg-white hover:bg-orange-50'
                                }`}
                            >
                              {isSelected && <Check size="0.75vw" strokeWidth={3} />}
                            </div>
                          </button>

                          {/* Page Thumbnail Image */}
                          <div className="w-full h-full flex items-center justify-center overflow-hidden rounded-[0.3vw] bg-white">
                            <SvgPagePreview
                              url={page.url}
                              alt={page.name}
                              className="w-full h-full pointer-events-none"
                            />
                          </div>

                          {/* Page Number Indicator */}
                          <div className="absolute bottom-[0.3vw] right-[0.4vw] px-[0.4vw] py-[0.1vw] rounded-[0.2vw] bg-black/60 text-white text-[0.6vw] font-medium pointer-events-none">
                            {page.pageNumber}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right Column: Preview, Settings & Add Action */}
              <div className="w-[42%] flex flex-col justify-between h-full overflow-y-auto custom-scrollbar pl-[0.5vw]">
                {/* Header Row: Selected Page Preview */}
                <div className="flex items-center justify-between mb-[0.8vw] flex-shrink-0">
                  <h3 className="text-[0.9vw] font-bold text-gray-800">Selected Page Preview</h3>
                </div>

                {/* Large Preview Box - Extended Height */}
                <div className="w-full flex-1 bg-[#f8fafc] border border-gray-100 rounded-[0.9vw] p-[1.2vw] flex items-center justify-center min-h-[42vh] max-h-[55vh] overflow-hidden relative mb-[0.6vw]">
                  {currentTemplatePages[activePreviewPageIndex] ? (
                    <div
                      style={{
                        aspectRatio:
                          Number(selectedTemplate?.width) > 0 && Number(selectedTemplate?.height) > 0
                            ? `${Number(selectedTemplate.width)} / ${Number(selectedTemplate.height)}`
                            : selectedOrientation === 'Landscape'
                            ? '420 / 297'
                            : selectedOrientation === 'Square'
                            ? '1 / 1'
                            : '210 / 297',
                      }}
                      className="max-h-full max-w-full h-full w-auto flex items-center justify-center rounded-[0.4vw] shadow-lg border border-gray-200 bg-white overflow-hidden transition-all"
                    >
                      <SvgPagePreview
                        url={currentTemplatePages[activePreviewPageIndex].url}
                        alt={`Page ${activePreviewPageIndex + 1} Preview`}
                        className="w-full h-full"
                      />
                    </div>
                  ) : (
                    <div className="text-gray-400 text-[0.8vw]">No page selected</div>
                  )}

                  {/* Active Page Badge */}
                  <div className="absolute bottom-[0.8vw] right-[0.8vw] px-[0.6vw] py-[0.2vw] rounded-[0.3vw] bg-black/70 text-white text-[0.7vw] font-medium backdrop-blur-sm">
                    Page {activePreviewPageIndex + 1} of {currentTemplatePages.length}
                  </div>
                </div>

                {/* Bottom Settings & Controls Form matching attached Image 2 */}
                <div className="flex flex-col gap-[0.6vw] pt-[0.8vw] border-t border-gray-100 flex-shrink-0">
                  {/* Row 1: Document Page Count */}
                  <div className="flex items-center gap-[0.6vw] text-[0.8vw] text-gray-700 font-medium">
                    <FileText className="w-[1.1vw] h-[1.1vw] text-gray-500 flex-shrink-0" />
                    <span>
                      {selectedPageIndices.size} {selectedPageIndices.size === 1 ? 'page' : 'pages'}
                    </span>
                  </div>

                  {/* Row 2: Paper Size & Orientation Labels */}
                  <div className="flex items-center gap-[0.6vw]">
                    <FileText className="w-[1.1vw] h-[1.1vw] text-gray-500 flex-shrink-0" />
                    <div className="flex items-center gap-[0.4vw] flex-1 min-w-0">
                      {/* Paper Size Label */}
                      <div className="flex-1 min-w-0 flex items-center bg-white border border-gray-200/90 rounded-[0.4vw] pl-[0.7vw] pr-[0.5vw] py-[0.38vw] text-[0.75vw] font-medium text-[#ea543a] shadow-xs select-none">
                        <span className="truncate">{selectedPaperSize}</span>
                      </div>

                      <span className="text-gray-300 text-[0.75vw] select-none">-</span>

                      {/* Orientation Label */}
                      <div className="flex-1 min-w-0 flex items-center bg-white border border-gray-200/90 rounded-[0.4vw] pl-[0.7vw] pr-[0.5vw] py-[0.38vw] text-[0.75vw] font-medium text-[#ea543a] shadow-xs select-none">
                        <span className="truncate">{selectedOrientation}</span>
                      </div>
                    </div>
                  </div>

                  {/* Row 3: Add Pages To Placement & Target Page Grid */}
                  <div className="flex items-center gap-[0.6vw]">
                    <FilePlus className="w-[1.1vw] h-[1.1vw] text-gray-500 flex-shrink-0" />
                    <div className="flex items-center gap-[0.4vw] flex-1 min-w-0">
                      {/* Placement Selector (e.g. After Current Page) */}
                      <div ref={placementDropdownRef} className="relative flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => {
                            setIsPlacementOpen(prev => !prev);
                            setIsSizeOpen(false);
                            setIsOrientOpen(false);
                            setIsTargetPageOpen(false);
                          }}
                          className={`w-full flex items-center justify-between bg-white border rounded-[0.4vw] pl-[0.7vw] pr-[0.5vw] py-[0.38vw] text-[0.75vw] font-medium transition-all shadow-xs cursor-pointer text-[#ea543a] ${
                            isPlacementOpen ? 'border-[#ea543a] ring-1 ring-[#ea543a]/20' : 'border-gray-200/90 hover:border-gray-300'
                          }`}
                        >
                          <span className="truncate">
                            {placement === 'after' ? 'After Current Page' : placement === 'before' ? 'Before Current Page' : placement === 'replace' ? 'Current Page' : 'At The End'}
                          </span>
                          <ChevronDown className={`w-[0.8vw] h-[0.8vw] flex-shrink-0 ml-[0.2vw] transition-transform text-gray-600 ${isPlacementOpen ? 'rotate-180' : ''}`} />
                        </button>

                        {isPlacementOpen && (
                          <div className="absolute bottom-full left-0 right-0 mb-[0.3vw] bg-white border border-gray-200 rounded-[0.5vw] shadow-xl py-[0.3vw] z-50">
                            {[
                              { id: 'replace', label: 'Current Page' },
                              { id: 'after', label: 'After Current Page' },
                              { id: 'before', label: 'Before Current Page' },
                              { id: 'end', label: 'At The End' }
                            ].map(opt => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                  setPlacement(opt.id);
                                  setIsPlacementOpen(false);
                                }}
                                className={`w-full px-[0.7vw] py-[0.35vw] text-left text-[0.75vw] flex items-center justify-between cursor-pointer ${
                                  placement === opt.id ? 'bg-orange-50 text-[#ea543a] font-semibold' : 'text-gray-700 hover:bg-gray-50'
                                }`}
                              >
                                <span className="truncate">{opt.label}</span>
                                {placement === opt.id && <Check className="w-[0.7vw] h-[0.7vw] text-[#ea543a]" strokeWidth={2.5} />}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <span className="text-gray-300 text-[0.75vw] select-none">-</span>

                      {/* Target Page Selector (e.g. Page 4) */}
                      <div ref={targetPageDropdownRef} className="relative flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => {
                            setIsTargetPageOpen(prev => !prev);
                            setIsSizeOpen(false);
                            setIsOrientOpen(false);
                            setIsPlacementOpen(false);
                          }}
                          className={`w-full flex items-center justify-between bg-white border rounded-[0.4vw] pl-[0.7vw] pr-[0.5vw] py-[0.38vw] text-[0.75vw] font-medium transition-all shadow-xs cursor-pointer text-[#ea543a] ${
                            isTargetPageOpen ? 'border-[#ea543a] ring-1 ring-[#ea543a]/20' : 'border-gray-200/90 hover:border-gray-300'
                          }`}
                        >
                          <span className="truncate">Page {targetPageIndex + 1}</span>
                          <ChevronDown className={`w-[0.8vw] h-[0.8vw] flex-shrink-0 ml-[0.2vw] transition-transform text-gray-600 ${isTargetPageOpen ? 'rotate-180' : ''}`} />
                        </button>

                        {isTargetPageOpen && (
                          <div className="absolute bottom-full left-0 right-0 mb-[0.3vw] bg-white border border-gray-200 rounded-[0.5vw] shadow-xl py-[0.3vw] z-50 max-h-[10vw] overflow-y-auto custom-scrollbar">
                            {Array.from({ length: Math.max(pages?.length || 0, 1) }, (_, i) => (
                              <button
                                key={i}
                                type="button"
                                onClick={() => {
                                  setTargetPageIndex(i);
                                  setIsTargetPageOpen(false);
                                }}
                                className={`w-full px-[0.7vw] py-[0.35vw] text-left text-[0.75vw] flex items-center justify-between cursor-pointer ${
                                  targetPageIndex === i ? 'bg-orange-50 text-[#ea543a] font-semibold' : 'text-gray-700 hover:bg-gray-50'
                                }`}
                              >
                                <span>Page {i + 1}</span>
                                {targetPageIndex === i && <Check className="w-[0.7vw] h-[0.7vw] text-[#ea543a]" strokeWidth={2.5} />}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Row 4: Big CTA Button "USE THIS TEMPLATE ->" */}
                  <button
                    type="button"
                    onClick={handleConfirmAddPages}
                    disabled={isApplying || selectedPageIndices.size === 0}
                    className="w-full mt-[0.3vw] py-[0.75vw] bg-[#ea543a] hover:bg-[#d9482f] active:scale-[0.99] text-white font-semibold text-[0.85vw] rounded-[0.5vw] flex items-center justify-center gap-[0.5vw] shadow-sm hover:shadow-md transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0"
                  >
                    {isApplying ? (
                      <>
                        <div className="w-[1vw] h-[1vw] border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Applying ({selectedPageIndices.size} pages)...</span>
                      </>
                    ) : (
                      <>
                        <span>USE THIS TEMPLATE</span>
                        <ArrowRight className="w-[1vw] h-[1vw]" strokeWidth={2.2} />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* VIEW 1: TEMPLATE GALLERY (Published backend templates only) */
          <div className="flex-1 flex flex-col h-full overflow-hidden bg-white text-slate-800 antialiased">
            {/* Modal Header */}
            <div className="px-[1.8vw] py-[1.25vw] border-b border-slate-100 flex items-center justify-between flex-shrink-0">
              <div>
                <h2 className="text-[1.35vw] font-semibold text-slate-900 tracking-tight leading-tight">
                  Template Gallery
                </h2>
                <p className="text-[0.76vw] text-slate-500 font-normal mt-[0.15vw]">
                  Select a published template to browse and apply pages to your flipbook.
                </p>
              </div>
              <div className="flex items-center gap-[0.8vw]">
                <div className="relative">
                  <Search size="0.95vw" className="absolute left-[0.8vw] top-1/2 -translate-y-1/2 text-[#F05338] pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search templates..."
                    className="pl-[2.3vw] pr-[1vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 placeholder-slate-400 w-[18vw] focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all shadow-xs"
                  />
                </div>
                <button
                  onClick={() => setShowTemplateModal(false)}
                  className="p-[0.4vw] hover:bg-slate-100 rounded-[0.45vw] transition-colors cursor-pointer"
                >
                  <X size="1.2vw" className="text-slate-400 hover:text-slate-700" />
                </button>
              </div>
            </div>

            {/* Category Pills */}
            <div className="px-[1.8vw] py-[0.75vw] flex gap-[0.5vw] overflow-x-auto border-b border-slate-100 flex-shrink-0 bg-white">
              {categories.map(cat => (
                <button
                  key={cat}
                  onClick={() => setActiveTab(cat)}
                  className={`px-[0.95vw] py-[0.38vw] rounded-[0.45vw] text-[0.74vw] font-medium whitespace-nowrap transition-all cursor-pointer ${
                    activeTab === cat
                      ? 'bg-[#F05338] text-white shadow-xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Templates Grid */}
            <div className="flex-1 overflow-y-auto p-[1.8vw] bg-[#FDFBF9]">
              {isLoadingTemplates ? (
                <div className="py-[7vw] flex flex-col items-center justify-center text-center">
                  <div className="animate-spin rounded-full h-[2.4vw] w-[2.4vw] border-[3px] border-slate-200 border-t-[#F05338] mb-[0.9vw]" />
                  <p className="text-[0.95vw] font-semibold text-slate-800">Loading templates...</p>
                  <p className="text-[0.74vw] text-slate-400 mt-[0.2vw]">Fetching published templates from the library</p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-[1.1vw] pb-[2vw]">
                    {/* Backend Server Templates */}
                    {filteredTemplates.map((tpl, idx) => {
                      const isTierLocked =
                        featureAccess.isLoaded && !featureAccess.canAccessTemplateTier(tpl.planTier);
                      const isCountLocked =
                        featureAccess.isLoaded &&
                        featureAccess.maxAvailableTemplates !== -1 &&
                        idx >= featureAccess.maxAvailableTemplates;
                      const isTemplateLocked = isTierLocked || isCountLocked;
                      const requiredPlan = isTierLocked
                        ? (tpl.planTier || 'Silver')
                        : idx >= 50
                        ? 'Diamond'
                        : idx >= 30
                        ? 'Gold'
                        : 'Silver';

                      return (
                      <div
                        key={tpl.id}
                        onClick={() => {
                          if (isTemplateLocked) {
                            window.dispatchEvent(
                              new CustomEvent('entitlement-upgrade-prompt', {
                                detail: {
                                  featureLabel: 'Flipbook Templates',
                                  requiredPlan,
                                  message: isTierLocked
                                    ? `This template requires the ${requiredPlan} plan (current plan: ${featureAccess.planName}).`
                                    : `Your ${featureAccess.planName} plan includes ${featureAccess.maxAvailableTemplates} templates. Upgrade to ${requiredPlan} to unlock more templates.`,
                                },
                              })
                            );
                            return;
                          }
                          setSelectedTemplate(tpl);
                        }}
                        className="group bg-white rounded-[0.75vw] border border-slate-200/90 hover:border-[#F05338] overflow-hidden cursor-pointer transition-all duration-200 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md hover:-translate-y-[0.15vw] flex flex-col relative"
                      >
                        {isTemplateLocked && (
                          <span
                            className="absolute top-[0.5vw] right-[0.5vw] z-20 w-[1.6vw] h-[1.6vw] rounded-full bg-white/95 shadow-sm flex items-center justify-center"
                            title={`Requires ${requiredPlan} plan`}
                          >
                            <Icon icon="solar:crown-bold" className="w-[0.9vw] h-[0.9vw] text-[#F59E0B]" />
                          </span>
                        )}
                        {/* Thumbnail Cover */}
                        <div className="relative w-full aspect-[4/3] bg-slate-50/70 flex items-center justify-center overflow-hidden border-b border-slate-100 p-[0.5vw]">
                          <SvgPagePreview
                            url={tpl.thumbnail}
                            alt={tpl.title}
                            className="w-full h-full transition-transform duration-300 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-slate-900/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-[1px]">
                            <span className="px-[0.95vw] py-[0.42vw] bg-[#F05338] text-white font-medium text-[0.74vw] rounded-[0.45vw] shadow-md flex items-center gap-[0.3vw]">
                              Select Pages <ArrowRight size="0.8vw" />
                            </span>
                          </div>
                        </div>

                        {/* Card Meta */}
                        <div className="p-[0.9vw] flex flex-col flex-1 justify-between">
                          <div>
                            <h4 className="font-semibold text-slate-900 text-[0.82vw] truncate" title={tpl.title}>
                              {tpl.title}
                            </h4>
                            <p className="text-[0.7vw] text-slate-500 font-normal line-clamp-2 mt-[0.2vw] leading-relaxed">
                              {tpl.desc}
                            </p>
                          </div>

                          <div className="flex items-center justify-between mt-[0.7vw] pt-[0.5vw] border-t border-slate-100 text-[0.7vw]">
                            <span className="text-slate-500 font-medium">
                              {tpl.pagesCount || (tpl.pages ? tpl.pages.length : 1)} Pages
                            </span>
                            <span className="px-[0.5vw] py-[0.12vw] bg-orange-50 text-[#F05338] rounded-[0.35vw] font-medium">
                              {tpl.badge || tpl.category}
                            </span>
                          </div>
                        </div>
                      </div>
                      );
                    })}
                  </div>

                  {/* Empty state */}
                  {filteredTemplates.length === 0 && (
                    <div className="py-[6vw] flex flex-col items-center justify-center text-center">
                      <div className="w-[4vw] h-[4vw] bg-red-50 text-[#ea543a] rounded-full flex items-center justify-center mb-[1vw]">
                        <Search size="1.8vw" />
                      </div>
                      <p className="text-[1.1vw] font-bold text-gray-800">No templates found</p>
                      <p className="text-[0.75vw] text-gray-400 mt-[0.3vw]">
                        No templates matched "{searchQuery}" in category "{activeTab}".
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

export default TemplateModal;
