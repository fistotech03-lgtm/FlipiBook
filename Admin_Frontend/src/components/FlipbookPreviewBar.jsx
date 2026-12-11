import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { Maximize2, Minimize2, Music } from 'lucide-react';
import bgMusicUrl from '../editor/assets/Audios/bg music1.mp3';

/**
 * Compact bottom flipbook playback/progress bar used inside Template Details previews.
 * Includes: Backward, Play/Pause (auto-flip), Forward, interactive progress bar,
 * Music toggle, and Fullscreen toggle on the right edge.
 */
export default function FlipbookPreviewBar({
  bookRef,
  containerRef,
  currentPageIdx = 0,
  totalPages = 0,
  onPageChange,
  onOpenPreview,
}) {
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [isMusicPlaying, setIsMusicPlaying] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const progressRef = useRef(null);
  const isDraggingRef = useRef(false);
  const audioRef = useRef(null);

  const goToPage = useCallback(
    (targetIdx) => {
      if (totalPages <= 0) return;
      const clamped = Math.max(0, Math.min(totalPages - 1, targetIdx));
      if (bookRef?.current?.pageFlip) {
        bookRef.current.pageFlip().turnToPage(clamped);
      }
      onPageChange?.(clamped);
    },
    [bookRef, totalPages, onPageChange]
  );

  // Auto-flip timer when Play is active
  useEffect(() => {
    if (!isAutoPlaying || totalPages <= 1) return undefined;
    if (currentPageIdx >= totalPages - 1) {
      setIsAutoPlaying(false);
      return undefined;
    }

    const timer = setTimeout(() => {
      if (bookRef?.current?.pageFlip) {
        bookRef.current.pageFlip().flipNext();
      }
    }, 2500);

    return () => clearTimeout(timer);
  }, [isAutoPlaying, currentPageIdx, totalPages, bookRef]);

  // Background music lifecycle
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const toggleMusic = () => {
    if (!audioRef.current) {
      const audio = new Audio(bgMusicUrl);
      audio.loop = true;
      audio.volume = 0.35;
      audioRef.current = audio;
    }

    if (isMusicPlaying) {
      audioRef.current.pause();
      setIsMusicPlaying(false);
    } else {
      audioRef.current
        .play()
        .then(() => setIsMusicPlaying(true))
        .catch(() => setIsMusicPlaying(false));
    }
  };

  // Native fullscreen sync
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(containerRef?.current && document.fullscreenElement === containerRef.current));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, [containerRef]);

  const toggleFullscreen = async () => {
    const el = containerRef?.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen errors if blocked by browser
    }
  };

  const seekFromClientX = (clientX) => {
    if (!progressRef.current || totalPages <= 1) return;
    const rect = progressRef.current.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const targetIdx = Math.round(ratio * (totalPages - 1));
    goToPage(targetIdx);
  };

  if (totalPages <= 0) return null;

  const progressPct =
    totalPages <= 1
      ? 100
      : Math.min(100, Math.max(0, (currentPageIdx / (totalPages - 1)) * 100));

  const pageLabel = `${Math.min(totalPages, currentPageIdx + 1)}/${totalPages}`;

  return (
    <div className="mt-[1.1vw] w-full max-w-[44vw] mx-auto flex items-center gap-[0.8vw]">
      {/* Transport Controls: Backward | Play/Pause | Forward */}
      <div className="flex items-center gap-[0.45vw] shrink-0">
        <button
          type="button"
          title="First Page"
          aria-label="Backward to first page"
          disabled={currentPageIdx <= 0}
          onClick={() => {
            setIsAutoPlaying(false);
            goToPage(0);
          }}
          className={`w-[1.6vw] h-[1.6vw] min-w-[24px] min-h-[24px] rounded-full flex items-center justify-center transition ${
            currentPageIdx <= 0
              ? 'text-slate-400/70 cursor-not-allowed'
              : 'text-slate-700 hover:text-[#F05338] hover:bg-black/5 cursor-pointer'
          }`}
        >
          <Icon icon="ph:skip-back-fill" className="w-[0.95vw] h-[0.95vw]" />
        </button>

        <button
          type="button"
          title={isAutoPlaying ? 'Pause Auto-Flip' : 'Play Auto-Flip'}
          aria-label={isAutoPlaying ? 'Pause' : 'Play'}
          disabled={totalPages <= 1}
          onClick={() => {
            if (currentPageIdx >= totalPages - 1) {
              goToPage(0);
              setIsAutoPlaying(true);
            } else {
              setIsAutoPlaying((prev) => !prev);
            }
          }}
          className={`w-[1.75vw] h-[1.75vw] min-w-[26px] min-h-[26px] rounded-full flex items-center justify-center transition ${
            totalPages <= 1
              ? 'text-slate-400/70 cursor-not-allowed'
              : isAutoPlaying
              ? 'bg-[#F05338] text-white shadow-2xs cursor-pointer'
              : 'text-[#F05338] hover:bg-black/5 cursor-pointer'
          }`}
        >
          <Icon
            icon={isAutoPlaying ? 'ph:pause-fill' : 'ph:play-fill'}
            className="w-[0.95vw] h-[0.95vw]"
          />
        </button>

        <button
          type="button"
          title="Last Page"
          aria-label="Forward to last page"
          disabled={currentPageIdx >= totalPages - 1}
          onClick={() => {
            setIsAutoPlaying(false);
            goToPage(totalPages - 1);
          }}
          className={`w-[1.6vw] h-[1.6vw] min-w-[24px] min-h-[24px] rounded-full flex items-center justify-center transition ${
            currentPageIdx >= totalPages - 1
              ? 'text-slate-400/70 cursor-not-allowed'
              : 'text-slate-700 hover:text-[#F05338] hover:bg-black/5 cursor-pointer'
          }`}
        >
          <Icon icon="ph:skip-forward-fill" className="w-[0.95vw] h-[0.95vw]" />
        </button>
      </div>

      {/* Interactive Progress Bar */}
      <div
        ref={progressRef}
        onClick={(e) => seekFromClientX(e.clientX)}
        onPointerDown={(e) => {
          isDraggingRef.current = true;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          seekFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!isDraggingRef.current) return;
          seekFromClientX(e.clientX);
        }}
        onPointerUp={(e) => {
          isDraggingRef.current = false;
          e.currentTarget.releasePointerCapture?.(e.pointerId);
        }}
        className="flex-1 py-[0.45vw] cursor-pointer flex items-center select-none"
        title={pageLabel}
      >
        <div className="w-full h-[0.26vw] min-h-[4px] rounded-full bg-slate-300/90 relative">
          <div
            className="absolute top-0 left-0 h-full rounded-full bg-[#F05338] transition-all duration-150 ease-out"
            style={{ width: `${progressPct}%` }}
          />
          <div
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[0.68vw] h-[0.68vw] min-w-[10px] min-h-[10px] rounded-full bg-[#F05338] border-2 border-white shadow-xs transition-all duration-150 ease-out"
            style={{ left: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Compact Page Number on Right Side of Progress Bar */}
      <span className="text-[0.74vw] font-medium text-slate-700 tabular-nums whitespace-nowrap shrink-0">
        {pageLabel}
      </span>

      {/* Right Edge: Music + Fullscreen (last) */}
      <div className="flex items-center gap-[0.35vw] shrink-0">
        <button
          type="button"
          onClick={toggleMusic}
          title={isMusicPlaying ? 'Mute Background Music' : 'Play Background Music'}
          aria-label={isMusicPlaying ? 'Mute Background Music' : 'Play Background Music'}
          className={`w-[1.65vw] h-[1.65vw] min-w-[25px] min-h-[25px] rounded-full flex items-center justify-center transition cursor-pointer ${
            isMusicPlaying
              ? 'bg-[#F05338] text-white shadow-2xs'
              : 'text-slate-700 hover:text-[#F05338] hover:bg-black/5'
          }`}
        >
          <Music className="w-[0.9vw] h-[0.9vw]" />
        </button>

        <button
          type="button"
          onClick={typeof onOpenPreview === 'function' ? onOpenPreview : toggleFullscreen}
          title={
            typeof onOpenPreview === 'function'
              ? 'Open Interactive Preview'
              : isFullscreen
              ? 'Exit Fullscreen'
              : 'Fullscreen'
          }
          aria-label={
            typeof onOpenPreview === 'function'
              ? 'Open Interactive Preview'
              : isFullscreen
              ? 'Exit Fullscreen'
              : 'Fullscreen'
          }
          className={`w-[1.65vw] h-[1.65vw] min-w-[25px] min-h-[25px] rounded-full flex items-center justify-center transition cursor-pointer ${
            isFullscreen && typeof onOpenPreview !== 'function'
              ? 'text-[#F05338] bg-black/5'
              : 'text-slate-700 hover:text-[#F05338] hover:bg-black/5'
          }`}
        >
          {isFullscreen && typeof onOpenPreview !== 'function' ? (
            <Minimize2 className="w-[0.9vw] h-[0.9vw]" />
          ) : (
            <Maximize2 className="w-[0.9vw] h-[0.9vw]" />
          )}
        </button>
      </div>
    </div>
  );
}
