/**
 * Orange loading spinner drawn over a newly added video.
 * It lives in a <style> tag in <head> (pseudo-elements only), never in the page markup,
 * so it can't be saved, exported or recorded in undo history.
 */
const FRAME_TIMEOUT_MS = 20000;

export const showVideoSpinner = (groupId) => {
  const box = `[id="${groupId}"] .video-container`;
  const styleEl = document.createElement('style');
  // Opaque while there is no picture yet (hides the black box), see-through once there is one.
  const paint = (hasPicture) => {
    styleEl.textContent = `
      @keyframes video-loading-spin { to { transform: rotate(360deg); } }
      ${box}::before {
        content: ""; position: absolute; inset: 0; z-index: 100000; pointer-events: none;
        background: ${hasPicture ? 'rgba(0, 0, 0, 0.35)' : '#f3f4f6'};
      }
      ${box}::after {
        content: ""; position: absolute; inset: 0; margin: auto; z-index: 100001; pointer-events: none;
        box-sizing: border-box; width: 14%; aspect-ratio: 1; height: fit-content; border-radius: 50%;
        border: 2px solid rgba(234, 84, 58, 0.25); border-top-color: #ea543a;
        animation: video-loading-spin 0.8s linear infinite;
      }`;
  };
  paint(false);
  document.head.appendChild(styleEl);
  return { setHasPicture: paint, stop: () => styleEl.remove() };
};

/** Resolves true once the video on the canvas can show a frame, false if it failed or took too long. */
export const waitForVideoFrame = (groupId) => new Promise((resolve) => {
  const startedAt = Date.now();
  const check = () => {
    // Looked up every time: canvas updates and undo can replace the node
    const video = document.getElementById(groupId)?.querySelector('video');
    if (!video || video.error || Date.now() - startedAt > FRAME_TIMEOUT_MS) resolve(false);
    else if (video.readyState >= 2) resolve(true);
    else setTimeout(check, 100);
  };
  setTimeout(check, 100);
});
