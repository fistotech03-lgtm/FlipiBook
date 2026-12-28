/**
 * historyEcho.js
 * After an undo or redo the property panels re-read the item and may save it again on their own.
 * That "echo" would add the undone step back, so undo could never get past it. These helpers tell
 * such a save apart from a real edit.
 */
import { useRef } from 'react';

const ECHO_MS = 1500;
let historyStamp = 0;
let historyAt = -Infinity;
let lastInputAt = -Infinity;

if (typeof window !== 'undefined') {
  const onInput = () => { lastInputAt = performance.now(); };
  ['pointerdown', 'keydown', 'wheel', 'drop', 'paste'].forEach((type) => {
    window.addEventListener(type, onInput, { capture: true, passive: true });
  });
}

/** Call right when an undo / redo snapshot is applied. */
export const markHistoryApplied = () => {
  historyStamp += 1;
  historyAt = performance.now();
};

/** True for a save that follows an undo / redo without any user action in between. */
export const isHistoryEcho = () => historyAt > lastInputAt && performance.now() - historyAt < ECHO_MS;

/**
 * Ref that says whether the user changed something in this panel. It starts over when another item
 * is selected and after an undo / redo (`onHistory` runs then, e.g. to cancel a waiting save).
 */
export const useUserEditRef = (selectedLayerId, onHistory) => {
  const editedRef = useRef(false);
  const seenRef = useRef({ id: selectedLayerId, stamp: historyStamp });
  const seen = seenRef.current;
  if (seen.id !== selectedLayerId) {
    seen.id = selectedLayerId;
    editedRef.current = false;
  }
  if (seen.stamp !== historyStamp) {
    seen.stamp = historyStamp;
    editedRef.current = false;
    onHistory?.();
  }
  return editedRef;
};
