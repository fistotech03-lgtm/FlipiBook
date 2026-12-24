import React from 'react';
import { motion } from 'framer-motion';
import { Icon } from '@iconify/react';

const InteractionPopupModal = ({ activePopupInteraction, onClose }) => {
  if (!activePopupInteraction) return null;

  const animRaw = (activePopupInteraction?.animation || 'Fade In /Out').toLowerCase();
  const isSlideUp = animRaw.includes('slide') && animRaw.includes('up');
  const isSlideDown = animRaw.includes('slide') && animRaw.includes('down');
  const isZoomIn = animRaw.includes('zoom');

  const speedRaw = (activePopupInteraction?.speed || 'Medium').toLowerCase();
  let duration = 0.35;
  if (speedRaw === 'slow') duration = 0.75;
  else if (speedRaw === 'fast') duration = 0.18;

  const getInitial = () => {
    if (isSlideUp) return { y: 60, opacity: 0, scale: 1 };
    if (isSlideDown) return { y: -60, opacity: 0, scale: 1 };
    if (isZoomIn) return { scale: 0.6, opacity: 0, y: 0 };
    return { opacity: 0, scale: 1, y: 0 };
  };

  const getExit = () => {
    if (isSlideUp) return { y: 60, opacity: 0, scale: 1 };
    if (isSlideDown) return { y: -60, opacity: 0, scale: 1 };
    if (isZoomIn) return { scale: 0.6, opacity: 0, y: 0 };
    return { opacity: 0, scale: 1, y: 0 };
  };

  const parsedDimensions = React.useMemo(() => {
    const html = activePopupInteraction?.html || '';
    const match = html.match(/viewBox=["']\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*["']/i);
    if (match) {
      const w = parseFloat(match[3]);
      const h = parseFloat(match[4]);
      if (w > 0 && h > 0) {
        return { w, h, ratio: `${w} / ${h}`, isPortrait: h > w };
      }
    }
    return { w: 800, h: 600, ratio: '4 / 3', isPortrait: false };
  }, [activePopupInteraction?.html]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: Math.min(duration, 0.35) }}
      className="absolute inset-0 z-[100000] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-[4%]"
      onClick={onClose}
    >
      <motion.div
        initial={getInitial()}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={getExit()}
        transition={{
          duration,
          ease: [0.16, 1, 0.3, 1]
        }}
        className="relative pointer-events-auto flex items-center justify-center"
        style={{
          width: parsedDimensions.isPortrait ? 'min(76%, 440px)' : 'min(82%, 680px)',
          maxWidth: '88%',
          maxHeight: '82%',
          aspectRatio: parsedDimensions.ratio,
        }}
        onClick={e => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close popup"
          className="absolute -top-3.5 -right-3.5 z-[100001] w-9 h-9 flex items-center justify-center bg-white rounded-full shadow-lg hover:bg-gray-100 hover:scale-105 transition-all border border-gray-200 cursor-pointer"
        >
          <Icon icon="lucide:x" className="w-4 h-4 text-gray-700" />
        </button>
        <div
          className="w-full h-full rounded-xl overflow-hidden shadow-2xl bg-white border border-gray-200/80 [&>svg]:w-full [&>svg]:h-full [&>svg]:block"
          dangerouslySetInnerHTML={{ __html: activePopupInteraction.html }}
        />
      </motion.div>
    </motion.div>
  );
};

export default InteractionPopupModal;
