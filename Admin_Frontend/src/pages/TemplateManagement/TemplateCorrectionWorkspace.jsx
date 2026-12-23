import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowUpLeft,
  Check,
  Circle,
  Loader2,
  MousePointer,
  Send,
  Square,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import CustomColorPicker from '../../components/CustomColorPicker';
import DesignerTemplateThumbnail from '../../components/DesignerTemplateThumbnail';
import FlipbookPreviewBar from '../../components/FlipbookPreviewBar';
import TurnBook from '../../components/TurnBook';
import { uploadCorrectionReferenceAsset } from '../../services/api/designerApi';
import ReferencePreviewModal from '../../components/common/ReferencePreviewModal';

const DEFAULT_COLOR = '#EF4444';

const getPageLabelForIndex = (pageIdx, totalPages) => {
  if (!totalPages || totalPages <= 1) return 'Page 1';
  return `Page ${pageIdx + 1}`;
};

const getVisiblePageIndices = (currentPageIdx, totalPages) => {
  if (!totalPages || totalPages <= 0) return [];
  if (totalPages === 1 || currentPageIdx === 0) return [0];
  if (totalPages % 2 === 0 && currentPageIdx >= totalPages - 1) return [totalPages - 1];
  const left = currentPageIdx % 2 === 1 ? currentPageIdx : currentPageIdx - 1;
  return [left, Math.min(totalPages - 1, left + 1)];
};

const clampPct = (v) => Number(Math.max(0, Math.min(100, v)).toFixed(2));

const getPageSlotInOverlay = (targetPageIdx, currentPageIdx, totalPages, displayMode = 'double') => {
  if (displayMode === 'single' || !totalPages || totalPages <= 1) {
    return { xStart: 0, xSpan: 100 };
  }
  if (currentPageIdx === 0) {
    // Lone front cover sits on the right half of TurnBook (shiftRef translates -25%)
    return { xStart: 50, xSpan: 50 };
  }
  if (totalPages % 2 === 0 && currentPageIdx >= totalPages - 1) {
    // Lone back cover sits on the left half of TurnBook (shiftRef translates +25%)
    return { xStart: 0, xSpan: 50 };
  }
  const visible = getVisiblePageIndices(currentPageIdx, totalPages);
  const isRightPage = visible.length > 1 && Number(targetPageIdx) === visible[1];
  return { xStart: isRightPage ? 50 : 0, xSpan: 50 };
};

const overlayToPageCoords = (overlayPt, targetPageIdx, currentPageIdx, totalPages, displayMode = 'double') => {
  const { xStart, xSpan } = getPageSlotInOverlay(targetPageIdx, currentPageIdx, totalPages, displayMode);
  return {
    x: clampPct(((overlayPt.x - xStart) / xSpan) * 100),
    y: clampPct(overlayPt.y),
  };
};

const pageToOverlayCoords = (pagePt, targetPageIdx, currentPageIdx, totalPages, displayMode = 'double') => {
  const { xStart, xSpan } = getPageSlotInOverlay(targetPageIdx, currentPageIdx, totalPages, displayMode);
  return {
    x: Number((xStart + (Number(pagePt.x || 0) / 100) * xSpan).toFixed(2)),
    y: Number(Number(pagePt.y || 0).toFixed(2)),
  };
};

const projectAnnotationToOverlay = (annotation, pageIndex, currentPageIdx, totalPages, displayMode = 'double') => {
  if (!annotation) return null;
  const pc = annotation.pageCoords;
  if (!pc || typeof pc.x1 !== 'number' || typeof pc.y1 !== 'number') {
    return annotation;
  }
  const p1 = pageToOverlayCoords({ x: pc.x1, y: pc.y1 }, pageIndex, currentPageIdx, totalPages, displayMode);
  const p2 = pageToOverlayCoords(
    {
      x: typeof pc.x2 === 'number' ? pc.x2 : pc.x1,
      y: typeof pc.y2 === 'number' ? pc.y2 : pc.y1,
    },
    pageIndex,
    currentPageIdx,
    totalPages,
    displayMode
  );
  const points = Array.isArray(pc.points)
    ? pc.points.map((pt) => pageToOverlayCoords(pt, pageIndex, currentPageIdx, totalPages, displayMode))
    : [];
  return {
    ...annotation,
    x1: p1.x,
    y1: p1.y,
    x2: p2.x,
    y2: p2.y,
    points,
  };
};

const getNextLabel = (list) => {
  const used = new Set(list.map((item) => item.label));
  for (let i = 0; i < 26; i += 1) {
    const ch = String.fromCharCode(65 + i);
    if (!used.has(ch)) return ch;
  }
  return `C${list.length + 1}`;
};

function AnnotationSvgShape({ annotation, label, isSelected, onClick }) {
  const rawMarkerId = useId();
  if (!annotation) return null;
  const { tool = 'callout', color = DEFAULT_COLOR, opacity = 100, strokeWidth = 2, x1 = 50, y1 = 50, x2 = 60, y2 = 40, points = [] } = annotation;
  const strokeAlpha = Math.max(0, Math.min(1, Number(opacity ?? 100) / 100));
  const arrowMarkerId = `corr-arrow-${rawMarkerId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const isArrow = tool === 'arrow';
  const hasArrowDrag = Math.hypot(x2 - x1, y2 - y1) > 1.5;
  const arrowTailX = isArrow && !hasArrowDrag ? Math.min(92, x1 + 8) : x1;
  const arrowTailY = isArrow && !hasArrowDrag ? Math.min(92, y1 + 8) : y1;
  const arrowTipX = isArrow && !hasArrowDrag ? x1 : x2;
  const arrowTipY = isArrow && !hasArrowDrag ? y1 : y2;
  const arrowStrokeWidth = Math.max(1.5, strokeWidth);
  const arrowMarkerSize = Math.max(12, arrowStrokeWidth * 4.5 + 4);

  const badgeX =
    tool === 'callout'
      ? Math.hypot(x2 - x1, y2 - y1) > 1.5
        ? x2
        : Math.min(92, x1 + 10)
      : isArrow
      ? arrowTailX
      : tool === 'pen' && points.length > 0
      ? points[points.length - 1].x
      : Math.max(x1, x2);

  const badgeY =
    tool === 'callout'
      ? Math.hypot(x2 - x1, y2 - y1) > 1.5
        ? y2
        : Math.max(8, y1 - 8)
      : isArrow
      ? arrowTailY
      : tool === 'pen' && points.length > 0
      ? points[points.length - 1].y
      : Math.min(y1, y2);

  const elbowX = x1 + (badgeX - x1) * 0.35;

  return (
    <g
      className={onClick ? 'cursor-pointer pointer-events-auto' : 'pointer-events-none'}
      opacity={strokeAlpha}
      onClick={(e) => {
        if (onClick) {
          e.stopPropagation();
          onClick();
        }
      }}
    >
      {tool === 'callout' && (
        <>
          <polyline
            points={`${x1}%,${y1}% ${elbowX}%,${badgeY}% ${badgeX}%,${badgeY}%`}
            fill="none"
            stroke={color}
            strokeWidth={Math.max(1.5, strokeWidth)}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx={`${x1}%`}
            cy={`${y1}%`}
            r={6.5}
            fill={color}
            fillOpacity="0.88"
            stroke="#FFFFFF"
            strokeWidth="1.5"
          />
        </>
      )}

      {tool === 'circle' && (
        <ellipse
          cx={`${(x1 + x2) / 2}%`}
          cy={`${(y1 + y2) / 2}%`}
          rx={`${Math.max(1.2, Math.abs(x2 - x1) / 2)}%`}
          ry={`${Math.max(1.2, Math.abs(y2 - y1) / 2)}%`}
          fill={color}
          fillOpacity="0.08"
          stroke={color}
          strokeWidth={Math.max(1.5, strokeWidth)}
        />
      )}

      {tool === 'rect' && (
        <rect
          x={`${Math.min(x1, x2)}%`}
          y={`${Math.min(y1, y2)}%`}
          width={`${Math.max(1.5, Math.abs(x2 - x1))}%`}
          height={`${Math.max(1.5, Math.abs(y2 - y1))}%`}
          rx="4"
          fill={color}
          fillOpacity="0.08"
          stroke={color}
          strokeWidth={Math.max(1.5, strokeWidth)}
        />
      )}

      {tool === 'arrow' && (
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
                stroke={color}
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </marker>
          </defs>
          <line
            x1={`${arrowTailX}%`}
            y1={`${arrowTailY}%`}
            x2={`${arrowTipX}%`}
            y2={`${arrowTipY}%`}
            stroke={color}
            strokeWidth={arrowStrokeWidth}
            strokeLinecap="round"
            markerEnd={`url(#${arrowMarkerId})`}
          />
        </>
      )}

      {tool === 'pen' && points.length > 1 && (
        <polyline
          points={points.map((p) => `${p.x}%,${p.y}%`).join(' ')}
          fill="none"
          stroke={color}
          strokeWidth={Math.max(1.5, strokeWidth)}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Yellow Lettered Notifier Badge (A, B, C...) */}
      <g>
        {isSelected && (
          <circle
            cx={`${badgeX}%`}
            cy={`${badgeY}%`}
            r={18}
            fill="none"
            stroke="#F05338"
            strokeWidth="2"
            strokeDasharray="3 2"
          />
        )}
        <circle
          cx={`${badgeX}%`}
          cy={`${badgeY}%`}
          r={13}
          fill="#F5B82E"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.22))' }}
        />
        <text
          x={`${badgeX}%`}
          y={`${badgeY}%`}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#FFFFFF"
          fontSize="12"
          fontWeight="700"
          style={{ userSelect: 'none', pointerEvents: 'none' }}
        >
          {label || 'A'}
        </text>
      </g>
    </g>
  );
}

export default function TemplateCorrectionWorkspace({
  template,
  previewPages,
  previewPageWidth,
  previewPageHeight,
  currentPageIdx,
  setCurrentPageIdx,
  bookRef,
  loading,
  saving,
  isApproved,
  isPublished = false,
  onUpdateAllCorrections,
  showToast,
}) {
  const [corrections, setCorrections] = useState(() =>
    Array.isArray(template?.corrections) ? template.corrections : []
  );
  const [editingId, setEditingId] = useState(null);
  const [selectedCorrectionId, setSelectedCorrectionId] = useState(null);
  const [draftText, setDraftText] = useState('');
  const [draftReferences, setDraftReferences] = useState([]);
  const [draftAnnotation, setDraftAnnotation] = useState(null);
  const [uploadingRef, setUploadingRef] = useState(false);

  const [activeTool, setActiveTool] = useState('pointer'); // 'pointer' | 'arrow' | 'callout' | 'circle' | 'rect'
  const [strokeWidth, setStrokeWidth] = useState(2);
  const [strokeColor, setStrokeColor] = useState(DEFAULT_COLOR);
  const [strokeOpacity, setStrokeOpacity] = useState(100);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [drawing, setDrawing] = useState(null);
  const [showNewForm, setShowNewForm] = useState(true);
  const [hasUnsavedCorrectionChanges, setHasUnsavedCorrectionChanges] = useState(false);
  const [previewReference, setPreviewReference] = useState(null);

  const overlayRef = useRef(null);
  const refInputRef = useRef(null);
  const previewContainerRef = useRef(null);
  const flipAudioRef = useRef(null);

  useEffect(() => {
    const audio = new Audio('/sounds/page-flip.mp3');
    audio.preload = 'auto';
    flipAudioRef.current = audio;
    return () => {
      audio.pause();
      flipAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    const list = Array.isArray(template?.corrections) ? template.corrections.filter(Boolean) : [];
    setCorrections(list);
    setHasUnsavedCorrectionChanges(false);
    const shouldShowSummary =
      list.length > 0 && (Boolean(template?.correctionResubmitted) || Boolean(template?.hasCorrections));
    setShowNewForm(!shouldShowSummary);
  }, [template?._id, template?.corrections, template?.correctionResubmitted, template?.hasCorrections]);

  const visibleIndices = useMemo(
    () => getVisiblePageIndices(currentPageIdx, previewPages.length),
    [currentPageIdx, previewPages.length]
  );

  const visibleCorrections = useMemo(
    () =>
      corrections.filter((c) => {
        if (!c?.annotation) return false;
        if (visibleIndices.length === 0) return true;
        return visibleIndices.includes(Number(c.pageIndex));
      }),
    [corrections, visibleIndices]
  );

  const resolvedCount = useMemo(
    () => corrections.filter((c) => c.status === 'Resolved' || c.status === 'Completed').length,
    [corrections]
  );
  const pendingCount = useMemo(
    () => corrections.filter((c) => c.status !== 'Resolved' && c.status !== 'Completed').length,
    [corrections]
  );

  const activeLabel = useMemo(() => {
    if (editingId) {
      const found = corrections.find((c) => c.id === editingId);
      if (found?.label) return found.label;
    }
    return getNextLabel(corrections);
  }, [editingId, corrections]);

  const toPctCoords = (clientX, clientY) => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return { x: 50, y: 50 };
    const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) };
  };

  const resolvePageIdxAtX = (xPct, displayMode = 'double') => {
    if (displayMode === 'single' || previewPages.length <= 1 || visibleIndices.length <= 1) {
      return visibleIndices[0] ?? currentPageIdx;
    }
    return xPct < 50 ? visibleIndices[0] : visibleIndices[1];
  };

  const handleOverlayMouseDown = (e, displayMode = 'double') => {
    if (activeTool === 'pointer' || previewPages.length === 0) return;
    const pt = toPctCoords(e.clientX, e.clientY);
    const targetPageIdx = resolvePageIdxAtX(pt.x, displayMode);
    const slot = getPageSlotInOverlay(targetPageIdx, currentPageIdx, previewPages.length, displayMode);
    if (pt.x < slot.xStart || pt.x > slot.xStart + slot.xSpan) return;
    e.preventDefault();
    e.stopPropagation();
    setDrawing({
      tool: activeTool,
      color: strokeColor,
      opacity: strokeOpacity,
      strokeWidth,
      x1: pt.x,
      y1: pt.y,
      x2: pt.x,
      y2: pt.y,
      points: [pt],
      pageIndex: targetPageIdx,
      slotStart: slot.xStart,
      slotEnd: slot.xStart + slot.xSpan,
    });
  };

  const handleOverlayMouseMove = (e) => {
    if (!drawing) return;
    const rawPt = toPctCoords(e.clientX, e.clientY);
    const clampedX =
      typeof drawing.slotStart === 'number' && typeof drawing.slotEnd === 'number'
        ? Number(Math.max(drawing.slotStart, Math.min(drawing.slotEnd, rawPt.x)).toFixed(2))
        : rawPt.x;
    const pt = { x: clampedX, y: rawPt.y };
    setDrawing((prev) => {
      if (!prev) return null;
      if (prev.tool === 'pen') {
        const last = prev.points[prev.points.length - 1];
        if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 0.8) return prev;
        return { ...prev, x2: pt.x, y2: pt.y, points: [...prev.points, pt] };
      }
      return { ...prev, x2: pt.x, y2: pt.y };
    });
  };

  const handleOverlayMouseUp = (displayMode = 'double') => {
    if (!drawing) return;
    let p1 = overlayToPageCoords(
      { x: drawing.x1, y: drawing.y1 },
      drawing.pageIndex,
      currentPageIdx,
      previewPages.length,
      displayMode
    );
    let p2 = overlayToPageCoords(
      { x: drawing.x2, y: drawing.y2 },
      drawing.pageIndex,
      currentPageIdx,
      previewPages.length,
      displayMode
    );
    const pagePoints = Array.isArray(drawing.points)
      ? drawing.points.map((pt) =>
          overlayToPageCoords(pt, drawing.pageIndex, currentPageIdx, previewPages.length, displayMode)
        )
      : [];

    if (drawing.tool === 'arrow' && Math.hypot(p2.x - p1.x, p2.y - p1.y) <= 1.5) {
      const tip = { ...p1 };
      const tail = {
        x: clampPct(tip.x > 88 ? tip.x - 8 : tip.x + 8),
        y: clampPct(tip.y > 88 ? tip.y - 8 : tip.y + 8),
      };
      p1 = tail;
      p2 = tip;
    }

    const { slotStart, slotEnd, ...cleanDrawing } = drawing;
    setDraftAnnotation({
      ...cleanDrawing,
      pageCoords: {
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
        points: pagePoints,
      },
    });
    setDrawing(null);
  };

  const handleReferenceFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const allowed = files.filter((f) =>
      /\.(pdf|png|jpe?g|webp)$/i.test(f.name) ||
      ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(f.type)
    );
    if (allowed.length === 0) {
      showToast('Supported reference formats: PDF, PNG, JPG, WEBP', 'warning');
      return;
    }

    setUploadingRef(true);
    try {
      const stagedItems = [];
      for (const file of allowed) {
        const dataUrl = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => resolve('');
          reader.readAsDataURL(file);
        });
        if (dataUrl) {
          stagedItems.push({
            name: file.name,
            url: dataUrl,
            type: file.type || '',
            file,
          });
        }
      }
      if (stagedItems.length > 0) {
        setDraftReferences((prev) => [...prev, ...stagedItems]);
      }
    } finally {
      setUploadingRef(false);
    }
  };

  const resetDraft = () => {
    setEditingId(null);
    setDraftText('');
    setDraftReferences([]);
    setDraftAnnotation(null);
  };

  const buildDraftItem = () => {
    const targetPageIndex =
      draftAnnotation?.pageIndex ?? visibleIndices[0] ?? currentPageIdx ?? 0;
    return {
      id: editingId || `corr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label: activeLabel,
      text: draftText.trim(),
      status: 'Pending',
      pageIndex: targetPageIndex,
      pageLabel: getPageLabelForIndex(targetPageIndex, previewPages.length),
      references: draftReferences,
      annotation: draftAnnotation,
      createdAt: new Date().toISOString(),
    };
  };

  const handleAddOrSaveCorrection = () => {
    if (!draftText.trim() && !draftAnnotation) {
      showToast('Please enter a correction description or mark an area on the template.', 'warning');
      return;
    }

    const item = buildDraftItem();
    setCorrections((prev) => {
      if (editingId) {
        return prev.map((c) => (c.id === editingId ? { ...c, ...item } : c));
      }
      return [...prev, item];
    });
    setHasUnsavedCorrectionChanges(true);
    setSelectedCorrectionId(item.id);
    showToast(
      editingId ? `Correction ${item.label} updated.` : `Correction ${item.label} added.`,
      'success'
    );
    resetDraft();
  };

  const handleSelectCorrection = (item) => {
    setSelectedCorrectionId(item.id);
    if (
      typeof item.pageIndex === 'number' &&
      previewPages.length > 1 &&
      bookRef.current?.pageFlip
    ) {
      bookRef.current.pageFlip().turnToPage(item.pageIndex);
      setCurrentPageIdx(item.pageIndex);
    }
  };

  const handleEditCorrection = (item) => {
    handleSelectCorrection(item);
    setShowNewForm(true);
    setEditingId(item.id);
    setDraftText(item.text || '');
    setDraftReferences(Array.isArray(item.references) ? item.references : []);
    setDraftAnnotation(item.annotation || null);
  };

  const handleDeleteCorrection = (corrId) => {
    setCorrections((prev) => prev.filter((c) => c.id !== corrId));
    setHasUnsavedCorrectionChanges(true);
    if (editingId === corrId) resetDraft();
    if (selectedCorrectionId === corrId) setSelectedCorrectionId(null);
  };

  const handleFinalUpdateAll = async () => {
    let finalList = [...corrections];
    if (draftText.trim() || draftAnnotation || draftReferences.length > 0) {
      const pendingDraft = buildDraftItem();
      if (editingId) {
        finalList = finalList.map((c) => (c.id === editingId ? { ...c, ...pendingDraft } : c));
      } else {
        finalList.push(pendingDraft);
      }
      setCorrections(finalList);
      resetDraft();
    }

    if (finalList.length === 0) {
      showToast('Add at least one correction before updating.', 'warning');
      return;
    }

    // Upload any staged local reference files only when Send Corrections is clicked
    if (template?.bookVId) {
      setUploadingRef(true);
      try {
        finalList = await Promise.all(
          finalList.map(async (corr) => {
            if (!Array.isArray(corr.references) || corr.references.length === 0) {
              return corr;
            }
            const resolvedRefs = await Promise.all(
              corr.references.map(async (ref) => {
                if (ref?.file) {
                  try {
                    const res = await uploadCorrectionReferenceAsset(template.bookVId, ref.file);
                    if (res?.url) {
                      return {
                        name: ref.name || ref.file.name,
                        url: res.url,
                        type: ref.type || ref.file.type || 'image/png',
                      };
                    }
                  } catch {
                    // Keep dataUrl fallback if upload fails
                  }
                }
                return {
                  name: ref?.name || '',
                  url: ref?.url || '',
                  type: ref?.type || '',
                };
              })
            );
            return { ...corr, references: resolvedRefs };
          })
        );
        setCorrections(finalList);
      } finally {
        setUploadingRef(false);
      }
    }

    const ok = await onUpdateAllCorrections(finalList);
    if (ok !== false) {
      setHasUnsavedCorrectionChanges(false);
      setShowNewForm(false);
    }
  };

  const toolButtons = [
    { id: 'pointer', label: 'Flip / Browse', icon: MousePointer },
    { id: 'arrow', label: 'Arrow', icon: ArrowUpLeft },
    { id: 'callout', label: 'Correction Notifier Pin', icon: Target },
    { id: 'circle', label: 'Circle Marker', icon: Circle },
    { id: 'rect', label: 'Rectangle Marker', icon: Square },
  ];

  const hasDraftContent = Boolean(draftText.trim() || draftAnnotation || draftReferences.length > 0);
  const totalCorrectionsToSend = corrections.length + (hasDraftContent && !editingId ? 1 : 0);
  const isResubmittedReviewView =
    Boolean(template?.correctionResubmitted) && corrections.length > 0 && !showNewForm;
  const isSentCorrectionsSummaryView =
    !isResubmittedReviewView &&
    Boolean(template?.hasCorrections) &&
    corrections.length > 0 &&
    !showNewForm &&
    !hasUnsavedCorrectionChanges;
  const templateIsPublished = Boolean(isPublished || template?.isPublished);
  const canUpdateAllCorrections =
    !templateIsPublished &&
    !isApproved &&
    (hasUnsavedCorrectionChanges ||
      hasDraftContent ||
      (pendingCount > 0 && !isSentCorrectionsSummaryView));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-[1.15vw] items-start">
      {/* LEFT COLUMN: Flipbook Preview + Annotation Toolbar */}
      <div className="lg:col-span-8 space-y-[0.75vw]">
        <div
          ref={previewContainerRef}
          className="w-full bg-[#EBEBEB] rounded-[0.85vw] p-[1.6vw] flex flex-col items-center justify-center border border-slate-200/80 relative overflow-hidden [&:fullscreen]:h-screen [&:fullscreen]:w-screen [&:fullscreen]:rounded-none [&:fullscreen]:justify-between"
        >
          <div
            className={`relative flex items-center justify-center ${
              previewPages.length === 1
                ? 'h-[28vw] min-h-[20.83vw] max-h-[31.94vw]'
                : previewPages.length > 1
                ? 'w-[86%] max-w-[49vw] max-h-[58vh]'
                : 'w-[75%] max-w-[50vw] aspect-[16/9]'
            }`}
            style={
              previewPages.length === 1
                ? { aspectRatio: `${previewPageWidth} / ${previewPageHeight}` }
                : previewPages.length > 1
                ? { aspectRatio: `${previewPageWidth * 2} / ${previewPageHeight}` }
                : undefined
            }
          >
            {/* Prev Arrow (hidden when loading or single page) */}
            {previewPages.length > 1 && (
              <button
                type="button"
                disabled={previewPages.length > 1 && currentPageIdx <= 0}
                onClick={() => {
                  if (previewPages.length > 1) {
                    bookRef.current?.pageFlip()?.flipPrev();
                  }
                }}
                className={`absolute -left-[2.5vw] top-1/2 -translate-y-1/2 z-30 w-[2vw] h-[2vw] rounded-full flex items-center justify-center transition ${
                  previewPages.length > 1 && currentPageIdx <= 0
                    ? 'text-gray-300 opacity-40 cursor-not-allowed'
                    : 'text-[#555555] hover:text-[#EC5137] hover:bg-black/5 cursor-pointer'
                }`}
              >
                <svg className="w-[1.2vw] h-[1.2vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
            )}

            {/* Book / Loading / Empty */}
            {previewPages.length >= 1 ? (
              <div className="w-full h-full relative flex items-center justify-center">
                <TurnBook
                  key={`${template?._id || template?.bookVId || 'tpl'}-${previewPages.length}`}
                  ref={bookRef}
                  pages={previewPages}
                  width={previewPageWidth}
                  height={previewPageHeight}
                  duration={900}
                  startPage={0}
                  singleBelow={640}
                  onTurning={() => {
                    if (flipAudioRef.current) {
                      flipAudioRef.current.currentTime = 0;
                      flipAudioRef.current.play().catch(() => {});
                    }
                  }}
                  onFlip={({ data }) => setCurrentPageIdx(data)}
                  className="mx-auto"
                  renderOverlay={({ displayMode }) => (
                    <svg
                      ref={overlayRef}
                      onMouseDown={(e) => handleOverlayMouseDown(e, displayMode)}
                      onMouseMove={handleOverlayMouseMove}
                      onMouseUp={() => handleOverlayMouseUp(displayMode)}
                      onMouseLeave={() => handleOverlayMouseUp(displayMode)}
                      className={`absolute inset-0 w-full h-full z-20 overflow-visible ${
                        activeTool === 'pointer'
                          ? 'pointer-events-none'
                          : 'pointer-events-auto cursor-crosshair'
                      }`}
                    >
                      {visibleCorrections.map((item) => (
                        <AnnotationSvgShape
                          key={item.id}
                          annotation={projectAnnotationToOverlay(
                            item.annotation,
                            Number(item.pageIndex),
                            currentPageIdx,
                            previewPages.length,
                            displayMode
                          )}
                          label={item.label}
                          isSelected={selectedCorrectionId === item.id || editingId === item.id}
                          onClick={() => handleSelectCorrection(item)}
                        />
                      ))}

                      {draftAnnotation &&
                        !drawing &&
                        (visibleIndices.length === 0 ||
                          visibleIndices.includes(Number(draftAnnotation.pageIndex ?? currentPageIdx))) && (
                          <AnnotationSvgShape
                            annotation={projectAnnotationToOverlay(
                              draftAnnotation,
                              Number(draftAnnotation.pageIndex ?? currentPageIdx),
                              currentPageIdx,
                              previewPages.length,
                              displayMode
                            )}
                            label={activeLabel}
                            isSelected
                          />
                        )}

                      {drawing && (
                        <AnnotationSvgShape
                          annotation={drawing}
                          label={activeLabel}
                          isSelected
                        />
                      )}
                    </svg>
                  )}
                />
              </div>
            ) : loading ? (
              <div className="w-full h-full flex flex-col items-center justify-center text-slate-500 gap-[0.6vw]">
                <Loader2 className="w-[1.8vw] h-[1.8vw] animate-spin text-[#F05338]" />
                <span className="text-[0.8vw] font-medium">Loading template preview...</span>
              </div>
            ) : (
              <div className="w-full h-full bg-white rounded-[0.4vw] shadow-[0_8px_30px_rgba(0,0,0,0.08)] border border-gray-200/70 flex flex-col items-center justify-center text-slate-400 gap-[0.6vw]">
                {template?.thumbnailUrl ? (
                  <DesignerTemplateThumbnail
                    title={template?.title}
                    accentColor={template?.accentColor || '#EC5137'}
                    thumbnailUrl={template?.thumbnailUrl || ''}
                    className="w-[45%] h-[65%]"
                  />
                ) : (
                  <span className="text-[0.85vw] font-medium">No preview pages available</span>
                )}
              </div>
            )}

            {/* Next Arrow (hidden when loading or single page) */}
            {previewPages.length > 1 && (
              <button
                type="button"
                disabled={previewPages.length > 1 && currentPageIdx >= previewPages.length - 1}
                onClick={() => {
                  if (previewPages.length > 1) {
                    bookRef.current?.pageFlip()?.flipNext();
                  }
                }}
                className={`absolute -right-[2.5vw] top-1/2 -translate-y-1/2 z-30 w-[2vw] h-[2vw] rounded-full flex items-center justify-center transition ${
                  previewPages.length > 1 && currentPageIdx >= previewPages.length - 1
                    ? 'text-gray-300 opacity-40 cursor-not-allowed'
                    : 'text-[#555555] hover:text-[#EC5137] hover:bg-black/5 cursor-pointer'
                }`}
              >
                <svg className="w-[1.2vw] h-[1.2vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            )}
          </div>

          {/* Bottom Book Playback & Progress Controls */}
          <FlipbookPreviewBar
            bookRef={bookRef}
            containerRef={previewContainerRef}
            currentPageIdx={currentPageIdx}
            totalPages={previewPages.length}
            onPageChange={setCurrentPageIdx}
            onOpenPreview={
              template?.bookVId
                ? () => window.open(`/preview?v_id=${encodeURIComponent(template.bookVId)}&source=backend`, '_blank')
                : undefined
            }
          />
        </div>

        {/* Bottom-Left Annotation Toolbar */}
        <div className="space-y-[0.35vw]">
          <div className="inline-flex flex-wrap items-center gap-[0.65vw] bg-white border border-slate-200/90 rounded-[0.65vw] px-[0.85vw] py-[0.45vw] shadow-2xs">
            <div className="flex items-center gap-[0.35vw] pr-[0.6vw] border-r border-slate-200">
              {toolButtons.map(({ id, label, icon: Icon }) => {
                const isActive = activeTool === id;
                return (
                  <button
                    key={id}
                    type="button"
                    title={label}
                    onClick={() => setActiveTool(id)}
                    className={`w-[2vw] h-[2vw] min-w-[1.94vw] min-h-[1.94vw] rounded-[0.45vw] flex items-center justify-center transition cursor-pointer ${
                      isActive
                        ? 'bg-orange-50 text-[#F05338] border border-[#F05338]/40 shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-100 border border-transparent'
                    }`}
                  >
                    <Icon className="w-[0.95vw] h-[0.95vw]" />
                  </button>
                );
              })}
            </div>

            {/* Stroke Width */}
            <div className="flex items-center gap-[0.4vw] pr-[0.6vw] border-r border-slate-200 text-[0.74vw] text-slate-600">
              <span>Width :</span>
              <div className="inline-flex items-center border border-slate-200 rounded-[0.4vw] overflow-hidden bg-slate-50">
                <button
                  type="button"
                  onClick={() => setStrokeWidth((w) => Math.max(1, w - 1))}
                  className="px-[0.45vw] py-[0.15vw] hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  -
                </button>
                <span className="px-[0.5vw] py-[0.15vw] bg-white font-semibold text-slate-800 min-w-[1.8vw] text-center">
                  {strokeWidth}
                </span>
                <button
                  type="button"
                  onClick={() => setStrokeWidth((w) => Math.min(12, w + 1))}
                  className="px-[0.45vw] py-[0.15vw] hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            {/* Stroke Color */}
            <div className="relative flex items-center gap-[0.4vw] text-[0.74vw] text-slate-600">
              <span>Color :</span>
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => setShowColorPicker((prev) => !prev)}
                className="w-[2.2vw] h-[1.35vw] rounded-[0.3vw] border border-slate-300 shadow-2xs inline-block cursor-pointer transition hover:border-slate-400"
                style={{
                  backgroundColor: strokeColor,
                  opacity: strokeOpacity / 100,
                }}
                title={`Color: ${strokeColor}`}
              />
              {showColorPicker && (
                <div className="absolute left-full -top-[4.5vw] ml-[0.65vw] z-50">
                  <CustomColorPicker
                    color={strokeColor}
                    onChange={(newHex) => setStrokeColor(newHex)}
                    opacity={strokeOpacity}
                    onOpacityChange={(newOpacity) => setStrokeOpacity(newOpacity)}
                    onClose={() => setShowColorPicker(false)}
                  />
                </div>
              )}
            </div>
          </div>

          <p className="text-[0.72vw] text-slate-500">
            {activeTool === 'pointer'
              ? 'Pointer mode: click or drag corners on the flipbook to turn pages.'
              : 'Click and drag on the flipbook to place a correction notifier (switch to Pointer to flip pages).'}
          </p>
        </div>
      </div>

      {/* RIGHT COLUMN: Correction Section */}
      <div className="lg:col-span-4 space-y-[0.75vw]">
        {/* Top Counts Header */}
        <div className="flex items-center justify-between gap-[0.6vw]">
          <div className="flex-1 flex rounded-[0.5vw] overflow-hidden border border-slate-200 shadow-2xs">
            {(resolvedCount > 0 || pendingCount === 0) && (
              <div className="flex-1 bg-[#22A559] text-white text-[0.8vw] font-semibold py-[0.42vw] text-center">
                {resolvedCount}
              </div>
            )}
            {(pendingCount > 0 || (resolvedCount === 0 && pendingCount === 0)) && (
              <div className="flex-1 bg-[#F5B82E] text-white text-[0.8vw] font-semibold py-[0.42vw] text-center">
                {pendingCount}
              </div>
            )}
          </div>
          <span className="text-[0.76vw] font-medium text-slate-700 whitespace-nowrap">
            Total : {corrections.length}
          </span>
        </div>

        {/* Updated / Completed Corrections Review View (after Designer Submit Correction) */}
        {isResubmittedReviewView || isSentCorrectionsSummaryView ? (
          <div className="space-y-[0.65vw]">
            {isSentCorrectionsSummaryView && (
              <div className="flex items-center justify-between px-[0.8vw] py-[0.5vw] rounded-[0.55vw] bg-amber-50 border border-amber-200 text-[0.72vw] text-amber-800 font-medium">
                <span className="inline-flex items-center gap-[0.35vw]">
                  <Send className="w-[0.85vw] h-[0.85vw] text-amber-600" />
                  <span>Sent to Designer • Awaiting Revision</span>
                </span>
                <span>{corrections.length} item{corrections.length > 1 ? 's' : ''}</span>
              </div>
            )}
            {isResubmittedReviewView && (
              <div className="flex items-center justify-between px-[0.8vw] py-[0.5vw] rounded-[0.55vw] bg-blue-50 border border-blue-200 text-[0.72vw] text-blue-700 font-medium">
                <span className="inline-flex items-center gap-[0.35vw]">
                  <Check className="w-[0.9vw] h-[0.9vw]" />
                  <span>Designer Resubmitted • Review below or Approve below</span>
                </span>
              </div>
            )}
            <div className="max-h-[26vw] overflow-y-auto space-y-[0.65vw] pr-[0.15vw]">
              {corrections.map((item, idx) => (
                <div
                  key={item.id || idx}
                  onClick={() => handleSelectCorrection(item)}
                  className={`bg-white rounded-[0.75vw] border shadow-[0_2px_10px_rgba(0,0,0,0.03)] p-[1vw] space-y-[0.7vw] cursor-pointer transition ${
                    selectedCorrectionId === item.id
                      ? 'border-[#F05338]'
                      : 'border-slate-200/90 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-[0.45vw]">
                      <span className="w-[1.35vw] h-[1.35vw] rounded-full bg-[#F5B82E] text-white text-[0.7vw] font-bold flex items-center justify-center shrink-0">
                        {item.label || String.fromCharCode(65 + idx)}
                      </span>
                      <span className="text-[0.88vw] font-semibold text-slate-900">Status</span>
                    </div>
                    <div className="flex items-center gap-[0.4vw]" onClick={(e) => e.stopPropagation()}>
                      <span
                        className={`px-[0.75vw] py-[0.18vw] rounded-full text-[0.7vw] font-medium ${
                          item.status === 'Resolved' || item.status === 'Completed'
                            ? 'bg-[#ecfdf5] text-[#10b981]'
                            : 'bg-[#fef3c7] text-[#d97706]'
                        }`}
                      >
                        {item.status === 'Resolved'
                          ? 'Resolved'
                          : item.status === 'Completed'
                          ? 'Completed'
                          : 'Pending'}
                      </span>
                      {isSentCorrectionsSummaryView && (
                        <button
                          type="button"
                          onClick={() => handleEditCorrection(item)}
                          className="text-[0.68vw] font-medium text-[#F05338] hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="text-[0.74vw] font-medium text-[#F05338] mb-[0.2vw]">
                      Correction ({item.pageLabel || getPageLabelForIndex(item.pageIndex || 0, previewPages.length)})
                    </div>
                    <p className="text-[0.73vw] text-slate-600 leading-relaxed whitespace-pre-wrap">
                      {item.text || 'Correction marked on template.'}
                    </p>
                  </div>

                  {Array.isArray(item.references) && item.references.filter((r) => r && r.url).length > 0 && (
                    <div>
                      <div className="text-[0.74vw] font-medium text-[#F05338] mb-[0.35vw]">
                        Reference
                      </div>
                      <div className="grid grid-cols-4 gap-[0.4vw]">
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
                              className="aspect-square rounded-[0.35vw] overflow-hidden border border-slate-200 bg-slate-50 block hover:border-[#F05338] cursor-pointer"
                            >
                              <img src={r.url} alt={r.name || 'Reference'} className="w-full h-full object-cover" />
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {!templateIsPublished && (
              <button
                type="button"
                onClick={() => setShowNewForm(true)}
                className="w-full py-[0.42vw] rounded-[0.5vw] border border-dashed border-slate-300 hover:border-[#F05338] text-[0.72vw] font-medium text-slate-600 hover:text-[#F05338] transition cursor-pointer"
              >
                + Add Another Correction
              </button>
            )}
          </div>
        ) : templateIsPublished ? (
          <div className="bg-amber-50/80 rounded-[0.75vw] border border-amber-200 p-[1vw] space-y-[0.35vw]">
            <div className="text-[0.82vw] font-semibold text-amber-900">
              Template Published
            </div>
            <p className="text-[0.74vw] text-amber-800 leading-relaxed">
              This template was published by Super Admin. Corrections cannot be added while it is published. Please contact Super Admin to unpublish it first.
            </p>
          </div>
        ) : (
        <>
        {/* New / Edit Correction Form Card */}
        <div className="bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_10px_rgba(0,0,0,0.03)] p-[1vw] space-y-[0.8vw]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-[0.45vw]">
              <span className="w-[1.4vw] h-[1.4vw] rounded-full bg-[#F5B82E] text-white text-[0.72vw] font-bold flex items-center justify-center shrink-0">
                {activeLabel}
              </span>
              <h3 className="text-[0.9vw] font-semibold text-slate-900">
                {editingId ? `Edit Correction ${activeLabel}` : 'New Correction'}
              </h3>
            </div>

            <div className="flex items-center gap-[0.4vw]">
              <span className="px-[0.65vw] py-[0.15vw] rounded-full bg-[#fef3c7] text-[#d97706] text-[0.68vw] font-medium">
                Pending
              </span>
              <button
                type="button"
                onClick={resetDraft}
                title="Clear draft"
                className="p-[0.25vw] text-slate-400 hover:text-red-500 transition cursor-pointer"
              >
                <Trash2 className="w-[0.9vw] h-[0.9vw]" />
              </button>
            </div>
          </div>

          {/* Enter Correction */}
          <div>
            <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.3vw]">
              Enter Correction <span className="text-[#F05338]">*</span>
            </label>
            <textarea
              rows={3}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder="Enter your Correction description..."
              className="w-full rounded-[0.5vw] border border-slate-200 px-[0.75vw] py-[0.55vw] text-[0.74vw] text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 resize-none"
            />
            {draftAnnotation && (
              <div className="mt-[0.3vw] flex items-center justify-between text-[0.68vw] text-emerald-700 bg-emerald-50 border border-emerald-200/70 rounded-[0.4vw] px-[0.55vw] py-[0.25vw]">
                <span>
                  Marker <strong>{activeLabel}</strong> placed on{' '}
                  {getPageLabelForIndex(draftAnnotation.pageIndex ?? currentPageIdx, previewPages.length)}
                </span>
                <button
                  type="button"
                  onClick={() => setDraftAnnotation(null)}
                  className="text-red-500 hover:underline cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}
          </div>

          {/* Upload Reference */}
          <div>
            <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.3vw]">
              Upload Reference
            </label>
            <input
              ref={refInputRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => {
                handleReferenceFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <div
              onClick={() => refInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleReferenceFiles(e.dataTransfer.files);
              }}
              className="border-[1.5px] border-dashed border-slate-200 hover:border-[#F05338] rounded-[0.55vw] p-[0.8vw] text-center cursor-pointer transition bg-slate-50/40"
            >
              <div className="text-[0.72vw] text-slate-500">
                Drag and drop or <span className="text-[#F05338] font-medium">Upload</span>
              </div>
              <div className="my-[0.25vw] flex justify-center text-slate-400">
                {uploadingRef ? (
                  <Loader2 className="w-[1vw] h-[1vw] animate-spin text-[#F05338]" />
                ) : (
                  <Upload className="w-[1vw] h-[1vw]" />
                )}
              </div>
              <div className="text-[0.64vw] text-slate-400">
                Supported: PDF, PNG, JPG, WEBP
              </div>
            </div>

            {draftReferences.length > 0 && (
              <div className="grid grid-cols-4 gap-[0.4vw] mt-[0.55vw]">
                {draftReferences.map((refItem, idx) => (
                  <div
                    key={`${refItem.name}-${idx}`}
                    className="relative aspect-square rounded-[0.35vw] overflow-hidden border border-slate-200 bg-slate-100 group"
                  >
                    {/\.pdf$/i.test(refItem.name) || refItem.type === 'application/pdf' ? (
                      <div className="w-full h-full flex items-center justify-center text-[0.65vw] font-semibold text-slate-600 p-[0.28vw] text-center break-all">
                        PDF
                      </div>
                    ) : (
                      <img
                        src={refItem.url}
                        alt={refItem.name}
                        className="w-full h-full object-cover"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setDraftReferences((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="absolute top-[2px] right-[2px] w-[1vw] h-[1vw] min-w-[1.11vw] min-h-[1.11vw] rounded-full bg-red-500 text-white flex items-center justify-center shadow cursor-pointer"
                    >
                      <X className="w-[0.65vw] h-[0.65vw]" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Card Footer: Cancel / Add Correction */}
          <div className="flex items-center justify-between gap-[0.55vw] pt-[0.2vw]">
            <button
              type="button"
              onClick={resetDraft}
              className="flex-1 inline-flex items-center justify-center gap-[0.3vw] px-[0.8vw] py-[0.45vw] rounded-[0.5vw] border border-slate-200 bg-white hover:bg-slate-50 text-[0.74vw] font-medium text-slate-600 cursor-pointer"
            >
              <X className="w-[0.8vw] h-[0.8vw]" />
              <span>Cancel</span>
            </button>
            <button
              type="button"
              onClick={handleAddOrSaveCorrection}
              className="flex-1 inline-flex items-center justify-center gap-[0.3vw] px-[0.8vw] py-[0.45vw] rounded-[0.5vw] bg-[#22A559] hover:bg-[#1b8a49] text-[0.74vw] font-medium text-white shadow-2xs cursor-pointer"
            >
              <Check className="w-[0.8vw] h-[0.8vw]" />
              <span>{editingId ? 'Save Correction' : 'Add Correction'}</span>
            </button>
          </div>
        </div>

        {/* Added Corrections List */}
        {corrections.length > 0 && (
          <div className="bg-white rounded-[0.75vw] border border-slate-200/90 p-[0.75vw] space-y-[0.5vw] max-h-[15vw] overflow-y-auto">
            <div className="text-[0.72vw] font-semibold text-slate-700">
              Added Corrections ({corrections.length})
            </div>
            {corrections.map((item) => (
              <div
                key={item.id}
                onClick={() => handleSelectCorrection(item)}
                className={`rounded-[0.5vw] border p-[0.55vw] transition cursor-pointer space-y-[0.3vw] ${
                  selectedCorrectionId === item.id || editingId === item.id
                    ? 'border-[#F05338] bg-orange-50/40'
                    : 'border-slate-200 hover:border-slate-300 bg-slate-50/40'
                }`}
              >
                <div className="flex items-center justify-between gap-[0.4vw]">
                  <div className="flex items-center gap-[0.4vw] min-w-0">
                    <span className="w-[1.25vw] h-[1.25vw] rounded-full bg-[#F5B82E] text-white text-[0.68vw] font-bold flex items-center justify-center shrink-0">
                      {item.label}
                    </span>
                    <span className="text-[0.7vw] font-medium text-slate-600 truncate">
                      {item.pageLabel || getPageLabelForIndex(item.pageIndex || 0, previewPages.length)}
                    </span>
                    <span
                      className={`px-[0.45vw] py-[0.08vw] rounded-full text-[0.64vw] font-medium ${
                        item.status === 'Resolved'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {item.status || 'Pending'}
                    </span>
                  </div>

                  <div className="flex items-center gap-[0.35vw]" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => handleEditCorrection(item)}
                      className="text-[0.68vw] font-medium text-[#F05338] hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCorrection(item.id)}
                      className="text-slate-400 hover:text-red-500 cursor-pointer"
                      title="Delete correction"
                    >
                      <Trash2 className="w-[0.78vw] h-[0.78vw]" />
                    </button>
                  </div>
                </div>

                {item.text && (
                  <p className="text-[0.72vw] text-slate-700 leading-snug line-clamp-2">
                    {item.text}
                  </p>
                )}

                {Array.isArray(item.references) && item.references.length > 0 && (
                  <div className="flex items-center gap-[0.3vw] flex-wrap pt-[0.15vw]">
                    {item.references.filter((r) => r && r.url).map((r, rIdx) => (
                      <img
                        key={`${r.name || 'ref'}-${rIdx}`}
                        src={r.url}
                        alt={r.name || 'Reference'}
                        className="w-[1.8vw] h-[1.8vw] rounded-[0.25vw] object-cover border border-slate-200"
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        </>
        )}

        {/* Bottom-Right Correction Submit Action */}
        <div className="space-y-[0.35vw] pt-[0.2vw]">
          <button
            type="button"
            disabled={saving || !canUpdateAllCorrections}
            onClick={handleFinalUpdateAll}
            className={`w-full inline-flex items-center justify-center gap-[0.45vw] px-[1vw] py-[0.55vw] rounded-[0.5vw] text-[0.76vw] font-semibold transition ${
              saving || !canUpdateAllCorrections
                ? isSentCorrectionsSummaryView
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                : 'bg-[#F05338] hover:bg-[#d94127] text-white shadow-xs active:scale-[0.99] cursor-pointer'
            }`}
          >
            {saving ? (
              <>
                <Loader2 className="w-[0.9vw] h-[0.9vw] animate-spin" />
                <span>Sending to Designer...</span>
              </>
            ) : isSentCorrectionsSummaryView ? (
              <>
                <Check className="w-[0.9vw] h-[0.9vw]" />
                <span>Corrections Sent to Designer</span>
              </>
            ) : (
              <>
                <Send className="w-[0.85vw] h-[0.85vw]" />
                <span>
                  {template?.hasCorrections
                    ? `Update & Send to Designer${totalCorrectionsToSend > 0 ? ` (${totalCorrectionsToSend})` : ''}`
                    : `Send Corrections to Designer${totalCorrectionsToSend > 0 ? ` (${totalCorrectionsToSend})` : ''}`}
                </span>
              </>
            )}
          </button>

          <p className="text-[0.68vw] text-slate-400 text-center">
            {templateIsPublished
              ? 'This template is published. Contact Super Admin to unpublish it.'
              : isApproved
              ? 'This template is already approved.'
              : isSentCorrectionsSummaryView
              ? 'Use Edit or + Add Another Correction above to update and resend.'
              : canUpdateAllCorrections
              ? 'Updates all marked corrections and sends the template back to the designer.'
              : 'Mark or add a correction above to send this template back to the designer.'}
          </p>
        </div>
      </div>
      <ReferencePreviewModal
        reference={previewReference}
        onClose={() => setPreviewReference(null)}
      />
    </div>
  );
}
