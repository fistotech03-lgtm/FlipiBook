import React, { useRef, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Languages, Check, X, Minimize2, Maximize2, ExternalLink } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const AIWaveform = () => (
  <div className="flex items-center gap-[0.12vw] h-[0.95vw] flex-shrink-0">
    {[0, 0.15, 0.3, 0.45].map((delay, idx) => (
      <motion.span
        key={idx}
        animate={{ scaleY: [0.35, 1, 0.35] }}
        transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut', delay }}
        className={`w-[0.13vw] rounded-full origin-center ${
          idx % 2 === 0 ? 'h-[0.7vw] bg-[#ff7a18]' : 'h-[0.95vw] bg-[#ea543a]'
        }`}
      />
    ))}
  </div>
);

export default function TranslationTaskWidget({
  task,
  isMinimized,
  setIsMinimized,
  onDismiss
}) {
  const navigate = useNavigate();
  const constraintsRef = useRef(null);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const isCompleted = task?.status === 'completed';
  const isFailed = task?.status === 'failed';
  const totalPages = Number(task?.total) || 0;
  const currentDone = Number(task?.current) || 0;
  const rawPercent = totalPages > 0
    ? Math.min(100, Math.max(0, Math.round((currentDone / totalPages) * 100)))
    : Math.min(100, Math.max(0, task?.percent || 0));

  // Smooth micro-progress while waiting for the current page, capped strictly below next completed page %
  const [displayPercent, setDisplayPercent] = useState(() =>
    isCompleted ? 100 : Math.max(1, rawPercent)
  );

  // Reset percentage to 1 when a new translation job starts
  useEffect(() => {
    if (!task?.jobId) return;
    setDisplayPercent(isCompleted ? 100 : Math.max(1, rawPercent));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.jobId]);

  useEffect(() => {
    if (!task) return;
    if (isCompleted) {
      setDisplayPercent(100);
      return;
    }
    if (isFailed) {
      setDisplayPercent(rawPercent);
      return;
    }

    setDisplayPercent((prev) => Math.max(prev, rawPercent, 1));

    const nextPageCeiling =
      totalPages > 0
        ? Math.min(99, Math.max(1, Math.round(((currentDone + 1) / totalPages) * 100) - 1))
        : 1;

    const timer = setInterval(() => {
      setDisplayPercent((prev) => {
        const floor = Math.max(1, rawPercent);
        if (prev < floor) return floor;
        if (prev < nextPageCeiling) return prev + 1;
        return prev;
      });
    }, 900);

    return () => clearInterval(timer);
  }, [task, isCompleted, isFailed, rawPercent, currentDone, totalPages]);

  const percent = isCompleted ? 100 : displayPercent;
  const activePageDisplay = isCompleted ? totalPages : Math.min(totalPages, Math.max(1, currentDone + 1));

  if (!task) return null;

  const handleCloseClick = () => {
    if (isCompleted || isFailed) {
      onDismiss?.();
    } else {
      setShowCancelConfirm(true);
    }
  };

  const handleConfirmCancel = () => {
    setShowCancelConfirm(false);
    onDismiss?.();
  };

  const handleOpenBook = () => {
    if (task.newBook && task.newBook.v_id) {
      const folder = task.newBook.folder_id || 'default';
      navigate(`/editor/${encodeURIComponent(folder)}/${task.newBook.v_id}`);
      if (onDismiss) onDismiss();
    }
  };

  return (
    <AnimatePresence>
      <div
        ref={constraintsRef}
        className="fixed inset-[0.75vw] pointer-events-none z-[99999]"
      >
        <motion.div
          drag
          dragConstraints={constraintsRef}
          dragElastic={0.05}
          dragMomentum={false}
          initial={{ opacity: 0, y: 50, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 50, scale: 0.95 }}
          transition={{ type: 'spring', stiffness: 350, damping: 28 }}
          className={`pointer-events-auto fixed bottom-[1.5vw] right-[1.5vw] overflow-hidden font-sans text-slate-100 select-none ${
            isCompleted
              ? 'bg-gradient-to-r from-[#131926] via-[#151d2d] to-[#0d111a] rounded-full shadow-[0_14px_36px_rgba(0,0,0,0.45)] border border-emerald-500/35'
              : 'bg-gradient-to-b from-[#131926] to-[#0d111a] rounded-[1vw] shadow-[0_16px_40px_rgba(0,0,0,0.45)] border border-orange-500/30'
          }`}
          style={{ width: isCompleted ? '28vw' : isMinimized ? '20vw' : '26vw' }}
        >
        {isCompleted ? (
          /* Option C5 — Floating Capsule Complete */
          <div className="px-[0.95vw] py-[0.55vw] flex items-center justify-between gap-[0.75vw] cursor-grab active:cursor-grabbing">
            <div className="flex items-center gap-[0.65vw] min-w-0">
              <div className="w-[2vw] h-[2vw] rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-400 flex items-center justify-center flex-shrink-0">
                <Check className="w-[0.95vw] h-[0.95vw]" strokeWidth={2.5} />
              </div>
              <div className="min-w-0">
                <p className="text-[0.74vw] font-bold text-white truncate">
                  {task.newBookName || task.sourceBookName}
                </p>
                <p className="text-[0.64vw] text-slate-400 truncate">
                  English → <span className="text-[#ff7a18] font-semibold">{task.tgtName || 'Target'}</span>
                  {totalPages > 0 ? ` • ${totalPages}/${totalPages} pages` : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-[0.4vw] flex-shrink-0" onPointerDown={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={handleOpenBook}
                className="px-[0.8vw] py-[0.35vw] rounded-full bg-gradient-to-r from-[#ff7a18] to-[#ea543a] hover:brightness-110 text-white text-[0.68vw] font-semibold shadow-md shadow-orange-500/25 transition-all flex items-center gap-[0.25vw] active:scale-95 cursor-pointer"
              >
                <span>Open</span>
                <ExternalLink className="w-[0.7vw] h-[0.7vw]" />
              </button>
              <button
                type="button"
                onClick={handleCloseClick}
                className="w-[1.65vw] h-[1.65vw] rounded-full hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                title="Close"
              >
                <X className="w-[0.8vw] h-[0.8vw]" />
              </button>
            </div>
          </div>
        ) : (
        <>
        {/* Header Bar (Draggable) */}
        <div className="flex items-center justify-between px-[1vw] py-[0.7vw] border-b border-white/10 cursor-grab active:cursor-grabbing">
          <div className="flex items-center gap-[0.55vw] min-w-0">
            {isCompleted ? (
              <Check className="w-[1vw] h-[1vw] text-emerald-400 flex-shrink-0" strokeWidth={2.5} />
            ) : isFailed ? (
              <X className="w-[1vw] h-[1vw] text-red-400 flex-shrink-0" strokeWidth={2.5} />
            ) : (
              <Languages className="w-[1vw] h-[1vw] text-[#ff7a18] flex-shrink-0" strokeWidth={2} />
            )}
            <span className="text-[0.78vw] font-bold tracking-wide text-white truncate">
              {isCompleted ? 'Translation Completed' : isFailed ? 'Translation Failed' : 'AI Translator'}
            </span>
          </div>

          <div className="flex items-center gap-[0.3vw] flex-shrink-0" onPointerDown={(e) => e.stopPropagation()}>
            <button
              onClick={() => setIsMinimized(!isMinimized)}
              className="p-[0.3vw] text-slate-400 hover:text-white hover:bg-white/10 rounded-[0.3vw] transition-colors cursor-pointer"
              title={isMinimized ? 'Expand' : 'Minimize'}
            >
              {isMinimized ? (
                <Maximize2 className="w-[0.82vw] h-[0.82vw]" />
              ) : (
                <Minimize2 className="w-[0.82vw] h-[0.82vw]" />
              )}
            </button>
            <button
              onClick={handleCloseClick}
              className="p-[0.3vw] text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-[0.3vw] transition-colors cursor-pointer"
              title="Close"
            >
              <X className="w-[0.82vw] h-[0.82vw]" />
            </button>
          </div>
        </div>

        {/* Minimized Content Pill */}
        {isMinimized ? (
          <div className="px-[1vw] py-[0.65vw] flex items-center justify-between gap-[0.75vw]">
            <div className="flex items-center gap-[0.5vw] min-w-0">
              {!isCompleted && !isFailed && <AIWaveform />}
              <span className="text-[0.72vw] font-medium text-slate-200 truncate">
                {task.newBookName || 'Translated Flipbook'}
              </span>
            </div>
            {isCompleted ? (
              <button
                onClick={handleOpenBook}
                className="px-[0.6vw] py-[0.25vw] bg-gradient-to-r from-[#ff7a18] to-[#ea543a] hover:brightness-110 text-white text-[0.65vw] font-semibold rounded-[0.35vw] transition-all flex items-center gap-[0.25vw] flex-shrink-0 cursor-pointer"
              >
                Open
              </button>
            ) : (
              <span className="text-[0.72vw] font-bold text-[#ff7a18] tabular-nums flex-shrink-0">
                {percent}%
              </span>
            )}
          </div>
        ) : (
          /* Expanded Spatial Obsidian Card */
          <div className="p-[1vw] space-y-[0.8vw]">
            {/* Spatial Language Bridge Row */}
            <div className="flex items-center justify-between pb-[0.6vw] border-b border-white/10">
              <div className="flex items-center gap-[0.4vw] text-[0.68vw] font-semibold">
                <span className="px-[0.48vw] py-[0.16vw] rounded-[0.3vw] bg-white/10 text-slate-300">
                  English
                </span>
                <motion.span
                  animate={!isCompleted && !isFailed ? { x: [0, 3, 0], opacity: [0.7, 1, 0.7] } : {}}
                  transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                  className="text-[#ff7a18] inline-block"
                >
                  →
                </motion.span>
                <motion.span
                  animate={!isCompleted && !isFailed ? { backgroundPosition: ['150% 0%', '-50% 0%'] } : {}}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'linear' }}
                  className="font-bold bg-clip-text text-transparent"
                  style={{
                    backgroundImage: !isCompleted && !isFailed
                      ? 'linear-gradient(90deg, #ff7a18 0%, #ff7a18 35%, #f1f5f9 50%, #ff7a18 65%, #ff7a18 100%)'
                      : 'linear-gradient(90deg, #ff7a18, #ff7a18)',
                    backgroundSize: '200% 100%',
                  }}
                >
                  {task.tgtName || 'Target'}
                </motion.span>
              </div>
              {totalPages > 0 && (
                <span className="text-[0.68vw] font-mono text-slate-400 tabular-nums">
                  {activePageDisplay} / {totalPages}
                </span>
              )}
            </div>

            {/* Book Title, Status & Waveform + Percentage */}
            <div className="flex items-center justify-between gap-[0.75vw]">
              <div className="min-w-0">
                <p className="text-[0.76vw] font-bold text-white truncate">
                  {task.newBookName || task.sourceBookName}
                </p>
                {(isCompleted || isFailed) && (
                  <p className="text-[0.66vw] text-slate-400 mt-[0.15vw]">
                    {isCompleted
                      ? `All ${task.total || ''} pages translated into ${task.tgtName || 'target language'}`
                      : (task.error || 'Translation encountered an issue')}
                  </p>
                )}
              </div>

              {!isCompleted && !isFailed && (
                <div className="flex items-center gap-[0.45vw] flex-shrink-0">
                  <AIWaveform />
                  <span className="text-[0.85vw] font-extrabold text-[#ff7a18] tabular-nums">
                    {percent}%
                  </span>
                </div>
              )}
            </div>

            {/* Action buttons */}
            {isCompleted && (
              <div className="flex items-center gap-[0.5vw] pt-[0.2vw]">
                <button
                  onClick={handleOpenBook}
                  className="flex-1 py-[0.5vw] bg-gradient-to-r from-[#ff7a18] to-[#ea543a] hover:brightness-110 text-white text-[0.74vw] font-semibold rounded-[0.45vw] shadow-md shadow-orange-500/25 transition-all flex items-center justify-center gap-[0.4vw] active:scale-95 cursor-pointer"
                >
                  <span>Open Translated Book</span>
                  <ExternalLink className="w-[0.8vw] h-[0.8vw]" />
                </button>
              </div>
            )}
          </div>
        )}
        </>
        )}
        </motion.div>
      </div>

      {/* Cancel Confirmation Dialog */}
      {showCancelConfirm && (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center p-[1vw] bg-black/50 backdrop-blur-xs">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="w-full max-w-[24vw] rounded-[1vw] bg-gradient-to-b from-[#131926] to-[#0d111a] border border-orange-500/30 shadow-[0_20px_50px_rgba(0,0,0,0.55)] p-[1.3vw] text-slate-100 font-sans"
          >
            <div className="min-w-0">
              <h4 className="text-[0.88vw] font-bold text-white">
                Cancel Translation?
              </h4>
              <p className="text-[0.72vw] text-slate-400 mt-[0.35vw] leading-relaxed">
                Translation for <span className="text-slate-200 font-medium">{task.newBookName || task.sourceBookName}</span> is currently at <span className="text-[#ff7a18] font-semibold">{percent}%</span>. Are you sure you want to close it?
              </p>
            </div>

            <div className="flex items-center justify-end gap-[0.6vw] mt-[1.2vw]">
              <button
                type="button"
                onClick={() => setShowCancelConfirm(false)}
                className="px-[0.9vw] py-[0.45vw] text-[0.72vw] font-semibold text-slate-300 hover:text-white bg-white/10 hover:bg-white/15 rounded-[0.45vw] transition-colors cursor-pointer"
              >
                Keep Translating
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                className="px-[0.95vw] py-[0.45vw] text-[0.72vw] font-semibold text-white bg-gradient-to-r from-[#ff7a18] to-[#ea543a] hover:brightness-110 rounded-[0.45vw] shadow-md shadow-orange-500/20 transition-all cursor-pointer"
              >
                Yes, Close
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
