import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCircle2, ChevronDown } from 'lucide-react';
import ReferencePreviewModal from '../../../../../components/common/ReferencePreviewModal';

export function ViewCorrectionToggle({
  enabled,
  totalCount = 0,
  corrections = [],
  activePageIndex = 0,
  onToggle,
  onSelectPage,
}) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    if (!dropdownOpen) return undefined;
    const handleOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [dropdownOpen]);

  const pageGroups = useMemo(() => {
    const map = new Map();
    (Array.isArray(corrections) ? corrections : []).forEach((item, idx) => {
      if (!item) return;
      const pIdx = Number.isFinite(Number(item.pageIndex)) ? Number(item.pageIndex) : 0;
      const label = item.label || String.fromCharCode(65 + idx);
      if (!map.has(pIdx)) {
        map.set(pIdx, {
          pageIndex: pIdx,
          pageLabel: item.pageLabel || `Page ${pIdx + 1}`,
          items: [],
        });
      }
      map.get(pIdx).items.push({ ...item, label });
    });
    return Array.from(map.values()).sort((a, b) => a.pageIndex - b.pageIndex);
  }, [corrections]);

  return (
    <div
      ref={dropdownRef}
      className="relative select-none"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Single View Correction Pill matching Page Box UI */}
      <div className="bg-white border border-gray-200 shadow-sm rounded-full px-[1.1vw] py-[0.45vw] flex items-center gap-[0.8vw]">
        <div className="flex items-center gap-[0.55vw]">
          <span className="text-[0.82vw] font-semibold text-[#111827] whitespace-nowrap">
            View Correction
          </span>
          {pageGroups.length > 0 ? (
            <button
              type="button"
              onClick={() => setDropdownOpen((prev) => !prev)}
              className="inline-flex items-center gap-[0.25vw] px-[0.55vw] py-[0.15vw] rounded-full bg-slate-100 hover:bg-orange-50 text-[0.72vw] font-medium text-[#4B5563] hover:text-[#F05338] transition cursor-pointer whitespace-nowrap"
              title="View pages with corrections"
            >
              <span>Total : {totalCount}</span>
              <ChevronDown
                className={`w-[0.78vw] h-[0.78vw] transition-transform duration-150 ${
                  dropdownOpen ? 'rotate-180 text-[#F05338]' : 'text-slate-400'
                }`}
              />
            </button>
          ) : (
            <span className="px-[0.55vw] py-[0.15vw] rounded-full bg-slate-100 text-[0.72vw] font-medium text-[#4B5563] whitespace-nowrap">
              Total : {totalCount}
            </span>
          )}
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={onToggle}
          className={`relative inline-flex h-[1.15vw] w-[2.05vw] shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
            enabled ? 'bg-[#F05338]' : 'bg-slate-300'
          }`}
          title={enabled ? 'Hide corrections' : 'Show corrections'}
        >
          <span
            className={`pointer-events-none inline-block h-[0.9vw] w-[0.9vw] transform rounded-full bg-white shadow ring-0 transition duration-200 ${
              enabled ? 'translate-x-[0.9vw]' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Dropdown directly above View Correction card */}
      {dropdownOpen && pageGroups.length > 0 && (
        <div className="absolute right-0 bottom-[calc(100%+6px)] min-w-full w-[215px] bg-white border border-slate-200 rounded-xl shadow-[0_10px_28px_rgba(15,23,42,0.12)] py-1.5 px-1.5 z-50 max-h-[240px] overflow-y-auto">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Pages with Corrections
          </div>
          {pageGroups.map((group) => {
            const isActive = group.pageIndex === Number(activePageIndex);
            return (
              <button
                key={group.pageIndex}
                type="button"
                onClick={() => {
                  onSelectPage?.(group.pageIndex);
                  setDropdownOpen(false);
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-[11.5px] transition cursor-pointer ${
                  isActive
                    ? 'bg-orange-50 text-[#F05338] font-semibold'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="truncate">{group.pageLabel}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    {group.items.slice(0, 3).map((c, idx) => (
                      <span
                        key={c.id || idx}
                        className="w-4 h-4 rounded-full bg-[#F5B82E] text-white text-[9.5px] font-bold flex items-center justify-center"
                      >
                        {c.label}
                      </span>
                    ))}
                    {group.items.length > 3 && (
                      <span className="text-[10px] text-slate-400">
                        +{group.items.length - 3}
                      </span>
                    )}
                  </div>
                </div>
                {isActive && <Check className="w-3.5 h-3.5 text-[#F05338] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Keeps the badge on a circle's line (not on the corner of the box around it)
const CIRCLE_INSET = (1 - Math.SQRT1_2) / 2;

const getMarkerGeometry = (item, fallbackIdx) => {
  const ann = item?.annotation;
  const coords = ann?.pageCoords || ann;
  if (!coords || typeof coords.x1 !== 'number' || typeof coords.y1 !== 'number') {
    const fy = Math.min(85, 16 + fallbackIdx * 12);
    return {
      hasShape: false,
      tool: 'callout',
      color: '#EF4444',
      strokeWidth: 2,
      opacity: 1,
      x1: 72,
      y1: fy + 4,
      x2: 84,
      y2: fy,
      points: [],
      badgeX: 84,
      badgeY: fy,
      arrowTailX: 84,
      arrowTailY: fy,
      arrowTipX: 72,
      arrowTipY: fy + 4,
    };
  }

  const tool = ann?.tool || 'callout';
  const color = ann?.color || '#EF4444';
  const strokeWidth = ann?.strokeWidth || 2;
  const opacity = Math.max(0, Math.min(1, Number(ann?.opacity ?? 100) / 100));
  const x1 = coords.x1;
  const y1 = coords.y1;
  const x2 = typeof coords.x2 === 'number' ? coords.x2 : x1;
  const y2 = typeof coords.y2 === 'number' ? coords.y2 : y1;
  const points = Array.isArray(coords.points) ? coords.points : [];

  const isArrow = tool === 'arrow';
  const hasArrowDrag = Math.hypot(x2 - x1, y2 - y1) > 1.5;
  const arrowTailX = isArrow && !hasArrowDrag ? Math.min(92, x1 + 8) : x1;
  const arrowTailY = isArrow && !hasArrowDrag ? Math.min(92, y1 + 8) : y1;
  const arrowTipX = isArrow && !hasArrowDrag ? x1 : x2;
  const arrowTipY = isArrow && !hasArrowDrag ? y1 : y2;

  const badgeX =
    tool === 'callout'
      ? Math.hypot(x2 - x1, y2 - y1) > 1.5
        ? x2
        : Math.min(92, x1 + 12)
      : isArrow
      ? arrowTailX
      : tool === 'pen' && points.length > 0
      ? points[points.length - 1].x
      : Math.max(x1, x2) - (tool === 'circle' ? Math.abs(x2 - x1) * CIRCLE_INSET : 0);

  const badgeY =
    tool === 'callout'
      ? Math.hypot(x2 - x1, y2 - y1) > 1.5
        ? y2
        : Math.max(8, y1 - 8)
      : isArrow
      ? arrowTailY
      : tool === 'pen' && points.length > 0
      ? points[points.length - 1].y
      : Math.min(y1, y2) + (tool === 'circle' ? Math.abs(y2 - y1) * CIRCLE_INSET : 0);

  return {
    hasShape: true,
    tool,
    color,
    strokeWidth,
    opacity,
    x1,
    y1,
    x2,
    y2,
    points,
    badgeX,
    badgeY,
    arrowTailX,
    arrowTailY,
    arrowTipX,
    arrowTipY,
  };
};

export function DesignerCorrectionCanvasOverlay({
  corrections = [],
  activePageIndex = 0,
  visible = false,
  onStatusChange, // async (item, 'Completed' | 'Pending')
}) {
  const [hoveredId, setHoveredId] = useState(null);
  const [savingId, setSavingId] = useState(null);

  const changeStatus = async (item, status) => {
    setSavingId(item.id);
    try {
      await onStatusChange(item, status);
    } finally {
      setSavingId(null);
    }
  };
  const [previewReference, setPreviewReference] = useState(null);
  const hoverTimeoutRef = useRef(null);

  const openHover = (key) => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
    setHoveredId(key);
  };

  const scheduleCloseHover = (key) => {
    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    hoverTimeoutRef.current = setTimeout(() => {
      setHoveredId((prev) => (prev === key ? null : prev));
    }, 150);
  };

  useEffect(() => {
    return () => {
      if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    };
  }, []);

  const pageCorrections = useMemo(() => {
    if (!visible || !Array.isArray(corrections)) return [];
    return corrections
      .filter((c) => c && Number(c.pageIndex || 0) === Number(activePageIndex))
      .map((c, idx) => ({
        ...c,
        _geo: getMarkerGeometry(c, idx),
      }));
  }, [visible, corrections, activePageIndex]);

  if (!visible || pageCorrections.length === 0) {
    return null;
  }

  return (
    <div
      className="absolute inset-0 w-full h-full pointer-events-none z-40 overflow-visible"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Shapes & Leader Lines Layer */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible">
        {pageCorrections.map((item, idx) => {
          const g = item._geo;
          const safeKey = String(item.id || item.label || idx).replace(/[^a-zA-Z0-9_-]/g, '');
          const arrowMarkerId = `designer-corr-arrow-${safeKey}-${idx}`;
          const arrowStrokeWidth = Math.max(1.5, g.strokeWidth);
          const arrowMarkerSize = Math.max(12, arrowStrokeWidth * 4.5 + 4);
          return (
            <g key={`shape-${item.id || item.label || idx}`} opacity={g.opacity}>
              {g.tool === 'callout' && (
                <>
                  {/* Straight line like the admin's view (a polyline can't use % coordinates) */}
                  <line
                    x1={`${g.x1}%`}
                    y1={`${g.y1}%`}
                    x2={`${g.badgeX}%`}
                    y2={`${g.badgeY}%`}
                    stroke={g.color}
                    strokeWidth={Math.max(1.5, g.strokeWidth)}
                    strokeLinecap="round"
                  />
                  <circle
                    cx={`${g.x1}%`}
                    cy={`${g.y1}%`}
                    r={6.5}
                    fill={g.color}
                    fillOpacity="0.9"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                </>
              )}

              {g.hasShape && g.tool === 'circle' && (
                <ellipse
                  cx={`${(g.x1 + g.x2) / 2}%`}
                  cy={`${(g.y1 + g.y2) / 2}%`}
                  rx={`${Math.max(1.5, Math.abs(g.x2 - g.x1) / 2)}%`}
                  ry={`${Math.max(1.5, Math.abs(g.y2 - g.y1) / 2)}%`}
                  fill={g.color}
                  fillOpacity="0.08"
                  stroke={g.color}
                  strokeWidth={Math.max(1.5, g.strokeWidth)}
                />
              )}

              {g.hasShape && g.tool === 'rect' && (
                <rect
                  x={`${Math.min(g.x1, g.x2)}%`}
                  y={`${Math.min(g.y1, g.y2)}%`}
                  width={`${Math.max(1.5, Math.abs(g.x2 - g.x1))}%`}
                  height={`${Math.max(1.5, Math.abs(g.y2 - g.y1))}%`}
                  rx="4"
                  fill={g.color}
                  fillOpacity="0.08"
                  stroke={g.color}
                  strokeWidth={Math.max(1.5, g.strokeWidth)}
                />
              )}

              {g.hasShape && g.tool === 'arrow' && (
                <>
                  <defs>
                    <marker
                      id={arrowMarkerId}
                      viewBox="0 0 24 24"
                      markerWidth={arrowMarkerSize}
                      markerHeight={arrowMarkerSize}
                      refX="16"
                      refY="12"
                      orient="auto"
                      markerUnits="userSpaceOnUse"
                    >
                      <path
                        d="M8 4l8 8l-8 8"
                        fill="none"
                        stroke={g.color}
                        strokeWidth="2.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </marker>
                  </defs>
                  <line
                    x1={`${g.arrowTailX}%`}
                    y1={`${g.arrowTailY}%`}
                    x2={`${g.arrowTipX}%`}
                    y2={`${g.arrowTipY}%`}
                    stroke={g.color}
                    strokeWidth={arrowStrokeWidth}
                    strokeLinecap="round"
                    markerEnd={`url(#${arrowMarkerId})`}
                  />
                </>
              )}

              {g.hasShape && g.tool === 'pen' && g.points.slice(1).map((p, pIdx) => (
                <line
                  key={pIdx}
                  x1={`${g.points[pIdx].x}%`}
                  y1={`${g.points[pIdx].y}%`}
                  x2={`${p.x}%`}
                  y2={`${p.y}%`}
                  stroke={g.color}
                  strokeWidth={Math.max(1.5, g.strokeWidth)}
                  strokeLinecap="round"
                />
              ))}
            </g>
          );
        })}
      </svg>

      {/* Highlighted Lettered Circles + Hover Correction Message Boxes */}
      {pageCorrections.map((item, idx) => {
        const g = item._geo;
        const itemKey = item.id || `${item.label || idx}-${idx}`;
        const isHovered = hoveredId === itemKey;
        const isDone = item.status === 'Resolved' || item.status === 'Completed';
        const isSaving = savingId === item.id;
        const openLeft = g.badgeX > 55;
        const openUp = g.badgeY > 68;

        return (
          <div
            key={itemKey}
            className="absolute pointer-events-auto"
            style={{
              left: `${g.badgeX}%`,
              top: `${g.badgeY}%`,
              transform: 'translate(-50%, -50%)',
              zIndex: isHovered ? 60 : 45,
            }}
            onMouseEnter={() => openHover(itemKey)}
            onMouseLeave={() => scheduleCloseHover(itemKey)}
          >
            {/* Highlighted Yellow Letter Circle. No scale / transform animation on hover: it gets its own
                GPU layer, which makes the browser redraw the zoomed page (content shifts or blurs) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setHoveredId((prev) => (prev === itemKey ? null : itemKey));
              }}
              className={`w-7 h-7 rounded-full border-2 border-white text-white text-xs font-bold flex items-center justify-center cursor-pointer ${
                isDone
                  ? `bg-[#22A559] shadow-[0_3px_10px_rgba(34,165,89,0.45)] ${isHovered ? 'ring-4 ring-[#22A559]/45' : 'ring-2 ring-[#22A559]/25'}`
                  : `bg-[#F5B82E] shadow-[0_3px_10px_rgba(245,184,46,0.55)] ${isHovered ? 'ring-4 ring-[#F5B82E]/45' : 'ring-2 ring-[#F5B82E]/25'}`
              }`}
              aria-label={`Correction ${item.label || String.fromCharCode(65 + idx)}`}
            >
              {item.label || String.fromCharCode(65 + idx)}
            </button>

            {/* Hover Message Box (wrapped with padding bridge so moving mouse across gap never closes it) */}
            {isHovered && (
              <div
                onClick={(e) => e.stopPropagation()}
                onMouseEnter={() => openHover(itemKey)}
                onMouseLeave={() => scheduleCloseHover(itemKey)}
                className={`absolute ${
                  openLeft ? 'right-full pr-2.5' : 'left-full pl-2.5'
                } ${openUp ? 'bottom-0' : 'top-0'}`}
              >
                <div className="w-[260px] bg-white rounded-xl border border-slate-200 shadow-[0_12px_32px_rgba(15,23,42,0.16)] p-3.5 text-left space-y-2.5">
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                  <span className="text-[12px] font-semibold text-[#F05338]">
                    Correction {item.label ? `(${item.label})` : ''}
                  </span>
                  <CheckCircle2
                    style={{ width: '16px', height: '16px', minWidth: '16px', minHeight: '16px' }}
                    className={`svg-icon-override shrink-0 ${
                      isDone
                        ? 'text-emerald-500'
                        : 'text-slate-300'
                    }`}
                  />
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-slate-800 mb-0.5">
                    Description
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed whitespace-pre-wrap break-words">
                    {item.text || 'Please review the marked section.'}
                  </p>
                </div>

                {Array.isArray(item.references) && item.references.filter((r) => r && r.url).length > 0 && (
                  <div>
                    <div className="text-[11px] font-semibold text-slate-800 mb-1.5">
                      Reference
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {item.references
                        .filter((r) => r && r.url)
                        .map((r, rIdx) => (
                          <button
                            key={`${r.name || 'ref'}-${rIdx}`}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewReference(r);
                            }}
                            className="w-11 h-11 rounded-md border border-slate-200 overflow-hidden block bg-slate-50 hover:border-[#F05338] transition cursor-pointer"
                            title={r.name || 'View reference'}
                          >
                            {/\.pdf$/i.test(r.name || '') || r.type === 'application/pdf' ? (
                              <span className="w-full h-full flex items-center justify-center text-[10px] font-semibold text-slate-600">
                                PDF
                              </span>
                            ) : (
                              <img
                                src={r.url}
                                alt={r.name || 'Reference'}
                                className="w-full h-full object-cover"
                              />
                            )}
                          </button>
                        ))}
                    </div>
                  </div>
                )}

                {/* Done / Undo (a resolved correction was closed by the reviewer) */}
                {onStatusChange && item.id && item.status !== 'Resolved' && (
                  isDone ? (
                    <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700">
                      <span>Completed</span>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => changeStatus(item, 'Pending')}
                        className="font-medium text-slate-500 hover:text-[#F05338] hover:underline cursor-pointer disabled:opacity-50 disabled:cursor-wait"
                      >
                        {isSaving ? 'Saving...' : 'Undo'}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => changeStatus(item, 'Completed')}
                      className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#22A559] hover:bg-[#1b8a49] px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                    >
                      <Check style={{ width: '13px', height: '13px' }} className="svg-icon-override shrink-0" />
                      <span>{isSaving ? 'Saving...' : 'Done'}</span>
                    </button>
                  )
                )}
                </div>
              </div>
            )}
          </div>
        );
      })}
      <ReferencePreviewModal
        reference={previewReference}
        onClose={() => setPreviewReference(null)}
      />
    </div>
  );
}
