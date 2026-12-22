import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { apiFetch } from '../../../../utils/auth/tokenRefreshCoordinator';

const BACKEND_URL = (import.meta.env.VITE_BACKEND_URL || '').replace(/\/+$/, '');
const HISTORY_CHUNK_LIMIT = 6;

const ASPECT_OPTIONS = [
  { id: 'square', label: 'Square', shortLabel: '1:1', icon: 'lucide:square', wRatio: 1, hRatio: 1 },
  { id: 'portrait', label: 'Portrait', shortLabel: '2:3', icon: 'lucide:rectangle-vertical', wRatio: 2, hRatio: 3 },
  { id: 'landscape', label: 'Landscape', shortLabel: '3:2', icon: 'lucide:rectangle-horizontal', wRatio: 3, hRatio: 2 },
  { id: 'wide', label: 'Wide', shortLabel: '16:9', icon: 'lucide:monitor', wRatio: 16, hRatio: 9 },
];

const RESOLUTION_OPTIONS = [
  { id: '512', label: '512px', sub: 'Fast', base: 512 },
  { id: '768', label: '768px', sub: 'Balanced', base: 768 },
  { id: '1024', label: '1024px', sub: 'HD', base: 1024 },
];

const snap16 = (val) => Math.max(256, Math.round(val / 16) * 16);

const computeDimensions = (aspectId, resolutionId) => {
  const aspect = ASPECT_OPTIONS.find((a) => a.id === aspectId) || ASPECT_OPTIONS[0];
  const res = RESOLUTION_OPTIONS.find((r) => r.id === resolutionId) || RESOLUTION_OPTIONS[0];
  const base = res.base;

  if (aspect.wRatio === aspect.hRatio) {
    return { width: base, height: base, aspectLabel: aspect.label, shortLabel: aspect.shortLabel };
  }
  if (aspect.wRatio > aspect.hRatio) {
    return {
      width: base,
      height: snap16((base * aspect.hRatio) / aspect.wRatio),
      aspectLabel: aspect.label,
      shortLabel: aspect.shortLabel,
    };
  }
  return {
    width: snap16((base * aspect.wRatio) / aspect.hRatio),
    height: base,
    aspectLabel: aspect.label,
    shortLabel: aspect.shortLabel,
  };
};

const getLocalDateKey = (dateObj = new Date()) => {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatDayLabel = (dateKey) => {
  if (!dateKey) return '';
  const todayKey = getLocalDateKey();
  const [y, m, d] = todayKey.split('-').map(Number);
  const yesterdayDt = new Date(Date.UTC(y, m - 1, d - 1));
  const yesterdayKey = yesterdayDt.toISOString().slice(0, 10);

  if (dateKey === todayKey) return 'Today';
  if (dateKey === yesterdayKey) return 'Yesterday';

  const parsed = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateKey;
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

const resolveAssetUrl = (url) => {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  return BACKEND_URL ? `${BACKEND_URL}${url}` : url;
};

const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

const mapServerHistoryItem = (item) => ({
  id: item.id || `ai_${Date.now()}`,
  prompt: item.prompt,
  isEdited: Boolean(item.isEdited),
  imageUrl: item.imageUrl,
  sourceImageUrl: item.sourceImageUrl || null,
  sourceTag: item.sourceTag || null,
  parentHistoryId: item.parentHistoryId || null,
  width: item.width,
  height: item.height,
  seed: item.seed ?? null,
  dateKey: item.dateKey || getLocalDateKey(),
  createdAt: item.createdAt || new Date().toISOString(),
});

const AiImagePanel = ({ pageIndex, initialEditSource = null, onClearInitialEditSource }) => {
  const [prompt, setPrompt] = useState('');
  const [aspectPreset, setAspectPreset] = useState('square');
  const [resolutionPreset, setResolutionPreset] = useState('512');
  const [configOpen, setConfigOpen] = useState(false);

  // Edit context (when clicking "Edit" on a history card or attaching a local photo)
  const [editSource, setEditSource] = useState(() =>
    initialEditSource?.dataUrl
      ? {
          id: null,
          imageUrl: null,
          localDataUri: initialEditSource.dataUrl,
          previewUrl: initialEditSource.dataUrl,
          name: initialEditSource.name || 'Source image',
          seed: null,
          turnNum: null,
        }
      : null
  );

  const [messages, setMessages] = useState([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [historyCursor, setHistoryCursor] = useState({
    hasMore: false,
    nextDateKey: null,
    nextBefore: null,
  });

  const [pendingTurn, setPendingTurn] = useState(null);
  const [loading, setLoading] = useState(false);
  const [insertingId, setInsertingId] = useState(null);
  const [addedId, setAddedId] = useState(null);
  const [error, setError] = useState('');

  const fileInputRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const chatEndRef = useRef(null);
  const promptInputRef = useRef(null);
  const configRef = useRef(null);
  const configBtnRef = useRef(null);
  const stickBottomRef = useRef(true);

  const dims = useMemo(() => computeDimensions(aspectPreset, resolutionPreset), [aspectPreset, resolutionPreset]);

  useEffect(() => {
    if (initialEditSource?.dataUrl) {
      setEditSource({
        id: null,
        imageUrl: null,
        localDataUri: initialEditSource.dataUrl,
        previewUrl: initialEditSource.dataUrl,
        name: initialEditSource.name || 'Source image',
        seed: null,
        turnNum: null,
      });
      setError('');
      if (typeof onClearInitialEditSource === 'function') {
        onClearInitialEditSource();
      }
      setTimeout(() => promptInputRef.current?.focus(), 60);
    }
  }, [initialEditSource, onClearInitialEditSource]);

  // Initial lightweight history fetch: Today first, else Yesterday
  useEffect(() => {
    let active = true;
    const todayKey = getLocalDateKey();

    setInitialLoading(true);
    fetch(
      `${BACKEND_URL}/api/page-editor/ai-image/history?limit=${HISTORY_CHUNK_LIMIT}&todayKey=${encodeURIComponent(todayKey)}`,
      { credentials: 'include' }
    )
      .then((r) => r.json().catch(() => ({})))
      .then((data) => {
        if (!active) return;
        if (data.success && Array.isArray(data.items)) {
          stickBottomRef.current = true;
          setMessages(data.items.map(mapServerHistoryItem));
          setHistoryCursor({
            hasMore: Boolean(data.hasMore),
            nextDateKey: data.nextDateKey || null,
            nextBefore: data.nextBefore || null,
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setInitialLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Scroll to bottom only on initial load or when user adds/sends a new turn
  useEffect(() => {
    if (!stickBottomRef.current) return;
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, pendingTurn]);

  // Incremental day-by-day older history load on top scroll
  const loadOlderDayChunk = useCallback(async () => {
    if (loadingOlder || initialLoading || !historyCursor.hasMore || !historyCursor.nextDateKey) return;

    const scroller = scrollContainerRef.current;
    const prevHeight = scroller ? scroller.scrollHeight : 0;
    const prevTop = scroller ? scroller.scrollTop : 0;

    setLoadingOlder(true);
    stickBottomRef.current = false;

    try {
      const todayKey = getLocalDateKey();
      const params = new URLSearchParams({
        dateKey: historyCursor.nextDateKey,
        limit: String(HISTORY_CHUNK_LIMIT),
        todayKey,
      });
      if (historyCursor.nextBefore) {
        params.set('before', historyCursor.nextBefore);
      }

      const resp = await fetch(`${BACKEND_URL}/api/page-editor/ai-image/history?${params.toString()}`, {
        credentials: 'include',
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data.success && Array.isArray(data.items)) {
        const incoming = data.items.map(mapServerHistoryItem);
        if (incoming.length > 0) {
          setMessages((prev) => {
            const seen = new Set(prev.map((m) => m.id));
            const uniqueOlder = incoming.filter((m) => !seen.has(m.id));
            return [...uniqueOlder, ...prev];
          });
        }
        setHistoryCursor({
          hasMore: Boolean(data.hasMore),
          nextDateKey: data.nextDateKey || null,
          nextBefore: data.nextBefore || null,
        });

        requestAnimationFrame(() => {
          if (scroller) {
            const heightDiff = scroller.scrollHeight - prevHeight;
            scroller.scrollTop = Math.max(0, prevTop + heightDiff);
          }
        });
      }
    } catch (_) {
    } finally {
      setLoadingOlder(false);
    }
  }, [loadingOlder, initialLoading, historyCursor]);

  const handleChatScroll = (e) => {
    if (e.currentTarget.scrollTop <= 24 && historyCursor.hasMore && !loadingOlder) {
      loadOlderDayChunk();
    }
  };

  // Close config popover on outside click inside modal
  useEffect(() => {
    if (!configOpen) return;
    const handleOutside = (e) => {
      if (
        configRef.current &&
        !configRef.current.contains(e.target) &&
        configBtnRef.current &&
        !configBtnRef.current.contains(e.target)
      ) {
        setConfigOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside, true);
    return () => document.removeEventListener('pointerdown', handleOutside, true);
  }, [configOpen]);

  const handleSelectSourceFile = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a PNG, JPG, or WEBP image.');
      return;
    }
    try {
      const dataUri = await fileToDataUrl(file);
      setEditSource({
        id: null,
        imageUrl: null,
        localDataUri: dataUri,
        previewUrl: dataUri,
        name: file.name,
        seed: null,
        turnNum: null,
      });
      setError('');
      setConfigOpen(false);
      promptInputRef.current?.focus();
    } catch (e) {
      setError(e.message || 'Could not load image file');
    }
  };

  const handleRun = async () => {
    const trimmed = prompt.trim();
    if (!trimmed) {
      setError(editSource ? 'Describe how you want to edit this image.' : 'Enter a prompt to generate an image.');
      return;
    }

    const activeSource = editSource;
    const isEdit = Boolean(activeSource && (activeSource.localDataUri || activeSource.imageUrl));
    const sourceTag = isEdit
      ? activeSource.turnNum
        ? `Image #${activeSource.turnNum}`
        : activeSource.name || 'Attached image'
      : null;

    const endpoint = isEdit ? '/api/page-editor/ai-image/edit' : '/api/page-editor/ai-image/generate';
    const rawContextSeed = isEdit ? activeSource?.seed : undefined;
    const contextSeed =
      rawContextSeed !== '' && rawContextSeed !== undefined && rawContextSeed !== null
        ? Number(rawContextSeed)
        : undefined;
    const hasContextSeed = typeof contextSeed === 'number' && !Number.isNaN(contextSeed);
    const todayKey = getLocalDateKey();

    // Clear composer prompt and attached preview immediately on send
    stickBottomRef.current = true;
    setLoading(true);
    setError('');
    setConfigOpen(false);
    setEditSource(null);
    setPrompt('');
    setPendingTurn({
      prompt: trimmed,
      sourcePreviewUrl: isEdit ? activeSource.previewUrl || resolveAssetUrl(activeSource.imageUrl) : null,
      sourceTag,
      width: dims.width,
      height: dims.height,
    });

    try {
      const body = isEdit
        ? {
            prompt: trimmed,
            ...(activeSource.localDataUri
              ? { image_base64: activeSource.localDataUri }
              : { sourceImageUrl: activeSource.imageUrl }),
            ...(activeSource.id ? { parentHistoryId: activeSource.id } : {}),
            sourceTag,
            aspectLabel: dims.aspectLabel,
            resolutionPreset,
            pageIndex,
            todayKey,
            num_inference_steps: 4,
            guidance_scale: 1.0,
            ...(hasContextSeed ? { seed: contextSeed } : {}),
            output_format: 'png',
          }
        : {
            prompt: trimmed,
            width: dims.width,
            height: dims.height,
            aspectLabel: dims.aspectLabel,
            resolutionPreset,
            pageIndex,
            todayKey,
            num_inference_steps: 4,
            guidance_scale: 1.0,
            output_format: 'png',
          };

      const resp = await apiFetch(`${BACKEND_URL}${endpoint}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }, { backendUrl: BACKEND_URL });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.success || !data.historyItem) {
        throw new Error(data.message || data.detail || 'Image generation failed');
      }

      stickBottomRef.current = true;
      setMessages((prev) => [...prev, mapServerHistoryItem(data.historyItem)]);
    } catch (e) {
      setPrompt(trimmed);
      if (isEdit) setEditSource(activeSource);
      setError(e.message || 'Could not generate image');
    } finally {
      setPendingTurn(null);
      setLoading(false);
    }
  };

  const handleAddToBook = async (msg) => {
    if (!msg || insertingId) return;
    setInsertingId(msg.id);
    try {
      const imgUrl = resolveAssetUrl(msg.imageUrl);
      const res = await fetch(imgUrl, { credentials: 'include' });
      if (!res.ok) throw new Error('Could not fetch generated image');
      const blob = await res.blob();
      const mime = blob.type || 'image/png';
      const ext = mime.includes('jpeg') ? '.jpg' : mime.includes('webp') ? '.webp' : '.png';
      const safeSlug = (msg.prompt || 'ai_image').replace(/[^a-z0-9_-]+/gi, '_').slice(0, 32);
      const file = new File([blob], `${safeSlug}_${msg.seed || Date.now()}${ext}`, { type: mime });
      const dataUrl = URL.createObjectURL(blob);

      window.dispatchEvent(
        new CustomEvent('upload-image-to-editor', {
          detail: {
            pageIndex,
            dataUrl,
            dataType: 'image',
            file,
          },
        })
      );
      setAddedId(msg.id);
      setTimeout(() => setAddedId((prev) => (prev === msg.id ? null : prev)), 1800);
    } catch (e) {
      setError(e.message || 'Failed to add image to book');
    } finally {
      setInsertingId(null);
    }
  };

  const handleSelectForEdit = (msg, turnNum) => {
    if (!msg) return;
    setEditSource({
      id: msg.id,
      imageUrl: msg.imageUrl,
      localDataUri: null,
      previewUrl: resolveAssetUrl(msg.imageUrl),
      name: `Image #${turnNum}`,
      seed: msg.seed,
      turnNum,
    });
    setError('');
    setConfigOpen(false);
    promptInputRef.current?.focus();
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#FAFAFB] relative">
      {/* Scrollable Chat History Feed */}
      <div
        ref={scrollContainerRef}
        onScroll={handleChatScroll}
        data-scrollable="true"
        onWheel={(e) => e.stopPropagation()}
        className="flex-1 min-h-0 overflow-y-auto px-[0.85vw] py-[0.9vh] space-y-[1.1vh] [scrollbar-width:thin] custom-scrollbar"
      >
        {/* Top Older-Day Lazy Load Trigger / Status */}
        {historyCursor.hasMore && historyCursor.nextDateKey && (
          <div className="flex justify-center pb-[0.3vh]">
            {loadingOlder ? (
              <span className="inline-flex items-center gap-[0.3vw] px-[0.6vw] py-[0.35vh] rounded-full bg-white border border-gray-200 text-[0.58vw] text-gray-500 shadow-2xs">
                <Icon icon="lucide:loader-2" className="w-[0.7vw] h-[0.7vw] animate-spin" />
                <span>Loading {formatDayLabel(historyCursor.nextDateKey)}...</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={loadOlderDayChunk}
                className="inline-flex items-center gap-[0.25vw] px-[0.65vw] py-[0.35vh] rounded-full bg-white border border-gray-200 hover:border-gray-300 text-[0.58vw] font-medium text-gray-500 hover:text-gray-800 shadow-2xs transition-colors cursor-pointer"
              >
                <Icon icon="lucide:arrow-up" className="w-[0.65vw] h-[0.65vw]" />
                <span>Load {formatDayLabel(historyCursor.nextDateKey)}</span>
              </button>
            )}
          </div>
        )}

        {initialLoading ? (
          <div className="h-full min-h-[20vh] flex flex-col items-center justify-center gap-[0.6vh] text-gray-400">
            <Icon icon="lucide:loader-2" className="w-[1.2vw] h-[1.2vw] animate-spin" />
            <span className="text-[0.64vw]">Loading images...</span>
          </div>
        ) : messages.length === 0 && !pendingTurn ? (
          <div className="h-full min-h-[22vh] flex flex-col items-center justify-center text-center px-[1vw] py-[2vh]">
            <div className="w-[2.4vw] h-[2.4vw] min-w-[34px] min-h-[34px] rounded-xl bg-white border border-gray-200 shadow-2xs flex items-center justify-center mb-[0.8vh]">
              <Icon icon="lucide:sparkles" className="w-[1.1vw] h-[1.1vw] min-w-[16px] min-h-[16px] text-gray-800" />
            </div>
            <p className="text-[0.76vw] font-semibold text-gray-800">Generate or edit images in chat</p>
            <p className="text-[0.64vw] text-gray-400 mt-[0.3vh] max-w-[240px] leading-relaxed">
              Describe what you want below, or attach a photo to refine it turn by turn.
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const turnNum = idx + 1;
            const isAdded = addedId === msg.id;
            const isInserting = insertingId === msg.id;
            const showDateHeader = idx === 0 || messages[idx - 1].dateKey !== msg.dateKey;
            const attachedSrcUrl = msg.sourceImageUrl ? resolveAssetUrl(msg.sourceImageUrl) : null;
            const mainImgUrl = resolveAssetUrl(msg.imageUrl);

            return (
              <React.Fragment key={msg.id}>
                {showDateHeader && msg.dateKey && (
                  <div className="flex items-center justify-center py-[0.2vh]">
                    <span className="px-[0.55vw] py-[0.2vh] rounded-full bg-gray-200/70 text-gray-600 text-[0.56vw] font-medium">
                      {formatDayLabel(msg.dateKey)}
                    </span>
                  </div>
                )}

                <div className="space-y-[0.75vh]">
                  {/* User Turn (ChatGPT-style attached image + tag stacked above prompt bubble) */}
                  <div className="flex flex-col items-end gap-[0.45vh]">
                    {attachedSrcUrl && (
                      <div className="relative w-[7.8vw] min-w-[104px] h-[6.2vw] min-h-[84px] rounded-[0.55vw] overflow-hidden border border-gray-200 bg-white shadow-xs">
                        <img
                          src={attachedSrcUrl}
                          alt={msg.sourceTag || 'Attached reference'}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-[0.35vh] left-[0.3vw] right-[0.3vw] truncate px-[0.35vw] py-[0.18vh] rounded-[0.3vw] bg-black/70 text-white text-[0.54vw] font-medium flex items-center gap-[0.2vw]">
                          <Icon icon="lucide:paperclip" className="w-[0.62vw] h-[0.62vw] shrink-0" />
                          <span className="truncate">{msg.sourceTag || 'Attached image'}</span>
                        </span>
                      </div>
                    )}
                    <div className="max-w-[88%] rounded-2xl rounded-tr-sm bg-[#0c0f17] text-white px-[0.7vw] py-[0.55vh] text-[0.68vw] leading-relaxed shadow-2xs">
                      <span className="break-words select-text">{msg.prompt}</span>
                    </div>
                  </div>

                  {/* Generated Image Card */}
                  <div className="rounded-[0.6vw] border border-gray-200 bg-white overflow-hidden shadow-2xs">
                    <div className="relative bg-gray-100 p-[0.35vw] flex items-center justify-center">
                      <img
                        src={mainImgUrl}
                        alt={msg.prompt}
                        loading="lazy"
                        className="w-full max-h-[24vh] object-contain rounded-[0.35vw] bg-white"
                      />
                      <span className="absolute top-[0.65vh] left-[0.55vw] px-[0.35vw] py-[0.15vh] rounded bg-black/55 text-white text-[0.56vw] font-medium">
                        #{turnNum}
                      </span>
                    </div>

                    {/* Single Footer Row: Resolution Left | Add to Book & Edit Right */}
                    <div className="px-[0.55vw] py-[0.5vh] border-t border-gray-100 flex items-center justify-between gap-[0.4vw]">
                      <span className="text-[0.62vw] font-medium text-gray-500 tabular-nums shrink-0">
                        {msg.width && msg.height ? `${msg.width}×${msg.height}` : ''}
                      </span>

                      <div className="flex items-center gap-[0.3vw]">
                        <button
                          type="button"
                          disabled={Boolean(insertingId)}
                          onClick={() => handleAddToBook(msg)}
                          className={`flex items-center justify-center gap-[0.22vw] py-[0.45vh] px-[0.55vw] rounded-[0.38vw] text-white text-[0.64vw] font-semibold cursor-pointer transition-colors ${
                            isAdded ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-[#4c5add] hover:bg-[#3f4cc9]'
                          }`}
                        >
                          <Icon
                            icon={isAdded ? 'lucide:check' : 'lucide:plus'}
                            className="w-[0.72vw] h-[0.72vw] min-w-[12px] min-h-[12px]"
                          />
                          <span>{isInserting ? 'Adding...' : isAdded ? 'Added' : 'Add to Book'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSelectForEdit(msg, turnNum)}
                          title="Edit this image"
                          className="flex items-center justify-center gap-[0.2vw] py-[0.45vh] px-[0.5vw] rounded-[0.38vw] border border-gray-200 hover:border-indigo-300 hover:bg-indigo-50/60 text-gray-700 hover:text-indigo-700 text-[0.64vw] font-medium cursor-pointer transition-colors"
                        >
                          <Icon icon="lucide:wand-sparkles" className="w-[0.72vw] h-[0.72vw] min-w-[12px] min-h-[12px]" />
                          <span>Edit</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}

        {/* Active Generating Placeholder Turn */}
        {pendingTurn && (
          <div className="space-y-[0.7vh]">
            <div className="flex flex-col items-end gap-[0.45vh]">
              {pendingTurn.sourcePreviewUrl && (
                <div className="relative w-[7.8vw] min-w-[104px] h-[6.2vw] min-h-[84px] rounded-[0.55vw] overflow-hidden border border-gray-200 bg-white shadow-xs">
                  <img
                    src={pendingTurn.sourcePreviewUrl}
                    alt={pendingTurn.sourceTag || 'Attached reference'}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-[0.35vh] left-[0.3vw] right-[0.3vw] truncate px-[0.35vw] py-[0.18vh] rounded-[0.3vw] bg-black/70 text-white text-[0.54vw] font-medium flex items-center gap-[0.2vw]">
                    <Icon icon="lucide:paperclip" className="w-[0.62vw] h-[0.62vw] shrink-0" />
                    <span className="truncate">{pendingTurn.sourceTag || 'Attached image'}</span>
                  </span>
                </div>
              )}
              <div className="max-w-[88%] rounded-2xl rounded-tr-sm bg-[#0c0f17] text-white px-[0.7vw] py-[0.55vh] text-[0.68vw] leading-relaxed shadow-2xs">
                <span className="break-words select-text">{pendingTurn.prompt}</span>
              </div>
            </div>
            <div className="rounded-[0.6vw] border border-gray-200 bg-white p-[0.65vw]">
              <div className="w-full h-[14vh] rounded-[0.4vw] bg-gray-100 animate-pulse flex flex-col items-center justify-center gap-[0.4vh] text-gray-500">
                <Icon icon="lucide:loader-2" className="w-[1.1vw] h-[1.1vw] animate-spin text-gray-600" />
                <span className="text-[0.64vw] font-medium">
                  Generating {pendingTurn.width}×{pendingTurn.height}...
                </span>
              </div>
            </div>
          </div>
        )}

        <div ref={chatEndRef} />
      </div>

      {/* Floating Config Popover (Aspect/Orientation + Resolution only) */}
      {configOpen && (
        <div
          ref={configRef}
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-[104px] left-[0.8vw] right-[0.8vw] bg-white rounded-[0.65vw] border border-gray-200 shadow-[0_10px_30px_rgba(0,0,0,0.14)] p-[0.65vw] z-30 space-y-[0.75vh]"
        >
          <div className="flex items-center justify-between border-b border-gray-100 pb-[0.45vh]">
            <span className="text-[0.68vw] font-semibold text-gray-800 flex items-center gap-[0.3vw]">
              <Icon icon="lucide:sliders-horizontal" className="w-[0.78vw] h-[0.78vw] text-[#4c5add]" />
              <span>Generation Config</span>
            </span>
            <button
              type="button"
              onClick={() => setConfigOpen(false)}
              className="text-[0.62vw] text-gray-400 hover:text-gray-700 cursor-pointer"
            >
              Done
            </button>
          </div>

          {/* Aspect / Orientation (shows live pixel size per resolution) */}
          <div>
            <label className="block text-[0.6vw] font-medium text-gray-500 mb-[0.3vh]">
              Aspect / Orientation
            </label>
            <div className="grid grid-cols-2 gap-[0.3vw]">
              {ASPECT_OPTIONS.map((opt) => {
                const active = aspectPreset === opt.id;
                const optDims = computeDimensions(opt.id, resolutionPreset);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAspectPreset(opt.id)}
                    className={`flex items-center justify-between gap-[0.25vw] py-[0.55vh] px-[0.5vw] rounded-[0.38vw] border transition-all cursor-pointer ${
                      active
                        ? 'bg-gray-900 text-white border-gray-900'
                        : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <span className="flex items-center gap-[0.24vw] text-[0.62vw] font-medium whitespace-nowrap">
                      <Icon icon={opt.icon} className="w-[0.72vw] h-[0.72vw] min-w-[12px] min-h-[12px] shrink-0" />
                      <span>{opt.label}</span>
                    </span>
                    <span
                      className={`text-[0.55vw] font-mono tabular-nums whitespace-nowrap ${
                        active ? 'text-gray-300' : 'text-gray-400'
                      }`}
                    >
                      {optDims.width}×{optDims.height}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Resolution */}
          <div>
            <label className="block text-[0.6vw] font-medium text-gray-500 mb-[0.3vh]">
              Resolution
            </label>
            <div className="grid grid-cols-3 gap-[0.25vw]">
              {RESOLUTION_OPTIONS.map((res) => {
                const active = resolutionPreset === res.id;
                return (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => setResolutionPreset(res.id)}
                    className={`py-[0.45vh] px-[0.3vw] rounded-[0.35vw] border text-[0.6vw] font-medium transition-all cursor-pointer ${
                      active
                        ? 'bg-gray-900 text-white border-gray-900'
                        : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    {res.label} {res.sub}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Docked Prompt Composer */}
      <div className="p-[0.65vw] bg-white border-t border-gray-200/80 shrink-0 space-y-[0.45vh]">
        {error && (
          <div className="text-[0.62vw] text-red-600 bg-red-50 border border-red-200 rounded-[0.38vw] px-[0.5vw] py-[0.4vh] flex items-center justify-between gap-[0.3vw]">
            <span className="truncate">{error}</span>
            <button
              type="button"
              onClick={() => setError('')}
              className="text-red-400 hover:text-red-600 cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
        )}

        {/* Attached Image Context Pill (when editing a generated or local image) */}
        {editSource?.previewUrl && (
          <div className="px-[0.45vw] py-[0.4vh] rounded-[0.45vw] bg-indigo-50/80 border border-indigo-200 flex items-center justify-between gap-[0.4vw]">
            <div className="flex items-center gap-[0.4vw] min-w-0">
              <img
                src={editSource.previewUrl}
                alt="Edit source"
                className="w-[1.8vw] h-[1.8vw] min-w-[26px] min-h-[26px] rounded-[0.28vw] object-cover border border-indigo-200 bg-white shrink-0"
              />
              <div className="min-w-0">
                <p className="text-[0.62vw] font-semibold text-indigo-900 truncate">
                  {editSource.turnNum ? `Editing Image #${editSource.turnNum}` : `Attached: ${editSource.name}`}
                </p>
                <p className="text-[0.56vw] text-indigo-600 truncate">
                  Ready to edit with prompt
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEditSource(null)}
              title="Detach image"
              className="w-[1.2vw] h-[1.2vw] min-w-[18px] min-h-[18px] rounded-full hover:bg-indigo-100 flex items-center justify-center text-indigo-500 text-[0.62vw] cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
        )}

        {/* Main Rounded Prompt Input + Action Strip */}
        <div className="rounded-[0.6vw] bg-[#F4F5F6] border border-gray-200/90 focus-within:border-gray-400 focus-within:bg-white transition-all p-[0.5vw]">
          <textarea
            ref={promptInputRef}
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!loading) handleRun();
              }
            }}
            placeholder={
              editSource
                ? 'Describe how to edit this image...'
                : 'Describe image to generate, or click Edit on any card...'
            }
            className="w-full bg-transparent text-[0.7vw] text-gray-800 placeholder-gray-400 outline-none resize-none leading-relaxed cursor-text select-text"
          />

          {/* Composer Footer: Attach Image Left | Config + Generate Right */}
          <div className="flex items-center justify-between gap-[0.4vw] pt-[0.4vh] mt-[0.3vh] border-t border-gray-200/70">
            <div className="flex items-center gap-[0.35vw]">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleSelectSourceFile(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Attach an image from your computer to edit"
                className="w-[1.7vw] h-[1.7vw] min-w-[26px] min-h-[26px] rounded-[0.4vw] bg-white border border-gray-200 hover:border-gray-300 hover:bg-gray-50 flex items-center justify-center text-gray-600 transition-colors cursor-pointer"
              >
                <Icon icon="lucide:image-plus" className="w-[0.8vw] h-[0.8vw] min-w-[13px] min-h-[13px]" />
              </button>
              <span className="text-[0.6vw] text-gray-400">
                {editSource ? 'Edit mode' : 'New image'}
              </span>
            </div>

            <div className="flex items-center gap-[0.3vw]">
              <button
                ref={configBtnRef}
                type="button"
                onClick={() => setConfigOpen((prev) => !prev)}
                title="Change orientation & resolution"
                className={`flex items-center gap-[0.25vw] px-[0.45vw] py-[0.42vh] rounded-[0.4vw] border text-[0.62vw] font-medium transition-all cursor-pointer ${
                  configOpen
                    ? 'bg-indigo-50/70 border-indigo-400 text-indigo-700'
                    : 'bg-white border-gray-200 hover:border-gray-300 text-gray-700'
                }`}
              >
                <Icon icon="lucide:sliders-horizontal" className="w-[0.72vw] h-[0.72vw] min-w-[12px] min-h-[12px]" />
                <span>
                  {dims.shortLabel} · {resolutionPreset}
                </span>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={handleRun}
                className="flex items-center justify-center gap-[0.25vw] px-[0.6vw] py-[0.42vh] rounded-[0.4vw] bg-[#0c0f17] hover:bg-black disabled:opacity-60 text-white text-[0.64vw] font-semibold transition-all cursor-pointer shadow-2xs"
              >
                {loading ? (
                  <Icon icon="lucide:loader-2" className="w-[0.8vw] h-[0.8vw] min-w-[14px] min-h-[14px] animate-spin" />
                ) : (
                  <>
                    <Icon icon="lucide:sparkles" className="w-[0.75vw] h-[0.75vw] min-w-[12px] min-h-[12px]" />
                    <span>Generate</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AiImagePanel;
