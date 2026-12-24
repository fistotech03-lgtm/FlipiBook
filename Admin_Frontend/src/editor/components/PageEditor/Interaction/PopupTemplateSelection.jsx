import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Search, X, Check } from 'lucide-react';
import { getDesignerTemplates } from '../../../../services/api/designerApi';

// Populated dynamically from approved designer popup templates (no dummy fallback data)
export const TEMPLATES = [];

const svgPreviewCache = {};

const resolveRelativeSvgAssets = (svgText, assetBaseUrl) => {
  if (!svgText || !assetBaseUrl) return svgText;
  const base = assetBaseUrl.endsWith('/') ? assetBaseUrl : `${assetBaseUrl}/`;
  return svgText.replace(/(href|xlink:href|src)=(["'])\.\.\/assets\//gi, `$1=$2${base}`);
};

function SvgPagePreview({ url, assetBaseUrl = '', alt = '', className = '' }) {
  const isSvg = Boolean(url && /\.svg(\?|$)/i.test(url));
  const cacheKey = `${url}::${assetBaseUrl}`;
  const [svgMarkup, setSvgMarkup] = useState(() =>
    isSvg && svgPreviewCache[cacheKey] ? svgPreviewCache[cacheKey] : null
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isSvg || !url) {
      setSvgMarkup(null);
      setFailed(false);
      return undefined;
    }
    if (svgPreviewCache[cacheKey]) {
      setSvgMarkup(svgPreviewCache[cacheKey]);
      setFailed(false);
      return undefined;
    }
    let active = true;
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((text) => {
        if (!active) return;
        if (text && text.includes('<svg')) {
          let normalized = text.replace(/<svg([^>]*)>/i, (_m, attrs) => {
            const cleaned = attrs
              .replace(/\swidth=(['"])[^'"]*\1/gi, '')
              .replace(/\sheight=(['"])[^'"]*\1/gi, '');
            return `<svg${cleaned} width="100%" height="100%">`;
          });
          normalized = resolveRelativeSvgAssets(normalized, assetBaseUrl);
          svgPreviewCache[cacheKey] = normalized;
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
  }, [isSvg, url, cacheKey, assetBaseUrl]);

  if (!isSvg || failed) {
    return url ? (
      <img src={url} alt={alt} className={className} loading="lazy" />
    ) : (
      <div className={`${className} bg-slate-100 flex items-center justify-center text-slate-400 text-[0.75vw]`}>
        No Preview
      </div>
    );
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

export async function fetchApprovedPopupTemplates(backendUrlOverride) {
  const backendUrl = (backendUrlOverride ?? import.meta.env.VITE_BACKEND_URL ?? '').replace(/\/+$/, '');
  const data = await getDesignerTemplates({
    status: 'Approved',
    scope: 'management',
    mineOnly: 'false',
  });
  const list = Array.isArray(data?.templates) ? data.templates : [];
  const approvedPopups = list.filter(
    (t) =>
      String(t?.templateType || '').toLowerCase() === 'popup' &&
      String(t?.status || '') === 'Approved'
  );

  const toFull = (u) => {
    if (!u) return '';
    return u.startsWith('http') ? u : `${backendUrl}${u.startsWith('/') ? '' : '/'}${u}`;
  };

  const mapped = approvedPopups.map((t) => {
    const normStorage = String(t.storagePath || '')
      .replace(/\\/g, '/')
      .replace(/^\/+/, '');
    const defaultPageUrl = normStorage ? `/storage/${normStorage}/pages/Page 1.svg` : '';
    const rawThumb = t.thumbnailUrl || defaultPageUrl;
    const rawPage = defaultPageUrl || t.thumbnailUrl || '';
    const assetBaseUrl = normStorage ? toFull(`/storage/${normStorage}/assets/`) : '';

    return {
      id: t.templateCode || t.bookVId || t.id || t._id,
      objectId: t.id || t._id,
      name: t.title || 'Popup Template',
      desc: t.description || 'Approved popup template.',
      image: toFull(rawThumb),
      pageUrl: toFull(rawPage),
      assetBaseUrl,
      category: t.category || 'Popup',
      width: Number(t.editorWidth) || 800,
      height: Number(t.editorHeight) || 600,
    };
  });

  TEMPLATES.splice(0, TEMPLATES.length, ...mapped);
  return mapped;
}

const PopupTemplateSelection = ({ isOpen, onClose, onSelect, onCustomize, selectedTemplateId }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [localSelectedId, setLocalSelectedId] = useState(selectedTemplateId || null);
  const [templates, setTemplates] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const categoriesList = useMemo(() => {
    const dynamicCats = templates.map((t) => t.category).filter(Boolean);
    return ['All', ...Array.from(new Set(dynamicCats))];
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    return templates.filter((tpl) => {
      const matchesCategory = activeCategory === 'All' || tpl.category === activeCategory;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        (tpl.name && tpl.name.toLowerCase().includes(q)) ||
        (tpl.desc && tpl.desc.toLowerCase().includes(q)) ||
        (tpl.category && tpl.category.toLowerCase().includes(q)) ||
        String(tpl.id).toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [templates, activeCategory, searchQuery]);

  const selectedTplObj = useMemo(
    () => templates.find((t) => t.id === localSelectedId) || null,
    [templates, localSelectedId]
  );

  useEffect(() => {
    if (!isOpen) return;
    setLocalSelectedId(selectedTemplateId || null);
    setActiveCategory('All');
    setSearchQuery('');

    let cancelled = false;
    setIsLoading(true);
    fetchApprovedPopupTemplates()
      .then((mapped) => {
        if (!cancelled) {
          setTemplates(mapped);
        }
      })
      .catch((err) => {
        console.error('[PopupTemplateSelection] Failed to fetch approved popup templates:', err);
        if (!cancelled) {
          setTemplates([]);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedTemplateId]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen && onClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100000] w-screen h-screen bg-black/60 backdrop-blur-sm flex items-center justify-center p-[2vw]"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-[1vw] w-[85vw] max-w-[1280px] h-[85vh] shadow-2xl overflow-hidden flex flex-col border border-slate-200/80 text-slate-800 antialiased"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Section matching Frontend TemplateModal */}
        <div className="px-[1.8vw] py-[1.25vw] border-b border-slate-100 flex items-center justify-between flex-shrink-0">
          <div>
            <h2 className="text-[1.35vw] font-semibold text-slate-900 tracking-tight leading-tight">
              Popup Templates
            </h2>
            <p className="text-[0.76vw] text-slate-500 font-normal mt-[0.15vw]">
              Select an approved popup template to apply or customize.
            </p>
          </div>

          <div className="flex items-center gap-[0.8vw]">
            <div className="relative">
              <Search
                size="0.95vw"
                className="absolute left-[0.8vw] top-1/2 -translate-y-1/2 text-[#F05338] pointer-events-none"
              />
              <input
                type="text"
                placeholder="Search popup templates..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-[2.3vw] pr-[1vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 placeholder-slate-400 w-[18vw] focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all shadow-xs"
              />
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-[0.4vw] hover:bg-slate-100 rounded-[0.45vw] transition-colors cursor-pointer"
              title="Close modal"
            >
              <X size="1.2vw" className="text-slate-400 hover:text-slate-700" />
            </button>
          </div>
        </div>

        {/* Category Pills */}
        <div className="px-[1.8vw] py-[0.75vw] flex gap-[0.5vw] overflow-x-auto border-b border-slate-100 flex-shrink-0 bg-white">
          {categoriesList.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`px-[0.95vw] py-[0.38vw] rounded-[0.45vw] text-[0.74vw] font-medium whitespace-nowrap transition-all cursor-pointer ${
                activeCategory === cat
                  ? 'bg-[#F05338] text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Templates Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto p-[1.8vw] bg-[#FDFBF9]">
          {isLoading ? (
            <div className="py-[7vw] flex flex-col items-center justify-center text-center">
              <div className="animate-spin rounded-full h-[2.4vw] w-[2.4vw] border-[3px] border-slate-200 border-t-[#F05338] mb-[0.9vw]" />
              <p className="text-[0.95vw] font-semibold text-slate-800">Loading popup templates...</p>
              <p className="text-[0.74vw] text-slate-400 mt-[0.2vw]">
                Fetching approved popup templates from the library
              </p>
            </div>
          ) : filteredTemplates.length === 0 ? (
            <div className="py-[6vw] flex flex-col items-center justify-center text-center">
              <div className="w-[4vw] h-[4vw] bg-red-50 text-[#ea543a] rounded-full flex items-center justify-center mb-[1vw]">
                <Search size="1.8vw" />
              </div>
              <p className="text-[1.1vw] font-bold text-gray-800">No popup templates found</p>
              <p className="text-[0.75vw] text-gray-400 mt-[0.3vw]">
                {searchQuery.trim()
                  ? `No approved popup templates matched "${searchQuery}" in category "${activeCategory}".`
                  : 'No approved popup templates are available yet.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-[1.1vw] pb-[2vw]">
              {filteredTemplates.map((tpl) => {
                const isSelected = localSelectedId === tpl.id;

                return (
                  <div
                    key={tpl.id}
                    onClick={() => setLocalSelectedId(tpl.id)}
                    className={`group bg-white rounded-[0.75vw] overflow-hidden cursor-pointer transition-all duration-200 flex flex-col relative ${
                      isSelected
                        ? 'border-2 border-[#F05338] ring-2 ring-[#F05338]/15 shadow-md'
                        : 'border border-slate-200/90 hover:border-[#F05338] shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md hover:-translate-y-[0.15vw]'
                    }`}
                  >
                    {isSelected && (
                      <span className="absolute top-[0.5vw] right-[0.5vw] z-20 w-[1.5vw] h-[1.5vw] rounded-full bg-[#F05338] text-white shadow-sm flex items-center justify-center">
                        <Check size="0.85vw" strokeWidth={3} />
                      </span>
                    )}

                    {/* Thumbnail Cover */}
                    <div className="relative w-full aspect-[4/3] bg-slate-50/70 flex items-center justify-center overflow-hidden border-b border-slate-100 p-[0.5vw]">
                      <SvgPagePreview
                        url={tpl.image || tpl.pageUrl}
                        assetBaseUrl={tpl.assetBaseUrl}
                        alt={tpl.name}
                        className="w-full h-full transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>

                    {/* Card Meta */}
                    <div className="p-[0.9vw] flex flex-col flex-1 justify-between">
                      <div>
                        <h4 className="font-semibold text-slate-900 text-[0.82vw] truncate" title={tpl.name}>
                          {tpl.name}
                        </h4>
                        <p className="text-[0.7vw] text-slate-500 font-normal line-clamp-2 mt-[0.2vw] leading-relaxed">
                          {tpl.desc}
                        </p>
                      </div>

                      <div className="flex items-center justify-between mt-[0.7vw] pt-[0.5vw] border-t border-slate-100 text-[0.7vw]">
                        <span className="text-slate-500 font-medium">
                          {tpl.width} × {tpl.height}
                        </span>
                        <span className="px-[0.5vw] py-[0.12vw] bg-orange-50 text-[#F05338] rounded-[0.35vw] font-medium">
                          {tpl.category}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="px-[1.8vw] py-[0.9vw] border-t border-slate-100 bg-white flex items-center justify-between flex-shrink-0">
          <div className="text-[0.78vw] text-slate-500 font-medium">
            {selectedTplObj ? (
              <span>
                Selected: <strong className="text-slate-800">{selectedTplObj.name}</strong>
              </span>
            ) : (
              <span>Select a popup template to continue</span>
            )}
          </div>

          <div className="flex items-center gap-[0.6vw]">
            <button
              type="button"
              className="h-[2.2vw] px-[1.2vw] flex items-center gap-[0.35vw] rounded-[0.45vw] bg-white border border-slate-300 text-slate-700 font-medium text-[0.78vw] hover:bg-slate-50 shadow-xs transition-all cursor-pointer"
              onClick={() => {
                setLocalSelectedId(null);
                if (onClose) onClose();
              }}
            >
              <X size="0.85vw" />
              Cancel
            </button>

            <button
              type="button"
              disabled={!localSelectedId}
              className="h-[2.2vw] px-[1.2vw] flex items-center gap-[0.35vw] rounded-[0.45vw] bg-white border border-[#F05338] text-[#F05338] font-medium text-[0.78vw] hover:bg-[#F05338]/5 shadow-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              onClick={async () => {
                if (!localSelectedId) return;
                if (localSelectedId !== selectedTemplateId) {
                  if (onSelect) await onSelect(localSelectedId, selectedTplObj);
                }
                if (onCustomize) onCustomize(localSelectedId, selectedTplObj);
              }}
            >
              <svg width="0.8vw" height="0.8vw" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 20h9"></path>
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
              </svg>
              {localSelectedId && localSelectedId === selectedTemplateId ? 'Customize the Popup' : 'Apply & Customize'}
            </button>

            <button
              type="button"
              disabled={!localSelectedId}
              className="h-[2.2vw] px-[1.3vw] flex items-center gap-[0.35vw] rounded-[0.45vw] bg-[#F05338] text-white font-medium text-[0.78vw] hover:bg-[#d9482f] shadow-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              onClick={async () => {
                if (!localSelectedId) return;
                if (onSelect) await onSelect(localSelectedId, selectedTplObj);
                if (onClose) onClose();
              }}
            >
              <Check size="0.85vw" strokeWidth={2.5} />
              Apply Popup
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default PopupTemplateSelection;
