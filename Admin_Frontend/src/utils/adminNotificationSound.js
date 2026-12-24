import notificationSound from '../assets/Notification/Notification.mp3';

const VOLUME = 0.7;
const BURST_MS = 3000; // alerts that arrive together make one sound
const START_TIMEOUT_MS = 1500;
const LAST_PLAYED_KEY = 'admin_notif_sound_last';
const MUTED_KEY_PREFIX = 'admin_notif_muted_';
const UNLOCK_EVENTS = ['pointerdown', 'click', 'keydown', 'touchstart'];

let context = null;
let bufferPromise = null;
let unlocked = false; // true once the browser allows sound in this tab

const getContext = () => {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!context && AudioContextClass) context = new AudioContextClass();
  return context;
};

/** The decoded sound, loaded once. Web Audio also works in tabs that are in the background. */
const loadBuffer = () => {
  if (!bufferPromise) {
    bufferPromise = fetch(notificationSound)
      .then((res) => {
        if (!res.ok) throw new Error(`Sound file: HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((data) => getContext().decodeAudioData(data))
      .catch((err) => {
        bufferPromise = null; // try again next time
        throw err;
      });
  }
  return bufferPromise;
};

/** Browsers allow sound only after the first click or key press: use it to unlock this tab. */
export const initAdminNotificationSound = () => {
  if (unlocked) return () => {};
  const remove = () => UNLOCK_EVENTS.forEach((name) => window.removeEventListener(name, unlock));
  function unlock() {
    const ctx = getContext();
    if (!ctx || unlocked) {
      remove();
      return;
    }
    ctx
      .resume()
      .then(() => {
        unlocked = true;
        remove();
        loadBuffer().catch(() => {});
        return ctx.suspend(); // no open audio device while nothing plays
      })
      .catch(() => {});
  }
  UNLOCK_EVENTS.forEach((name) => window.addEventListener(name, unlock, { passive: true }));
  return remove;
};

const read = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode: the sound still works, only without memory
  }
};

export const isAdminSoundMuted = (userKey) => read(MUTED_KEY_PREFIX + userKey) === '1';
export const setAdminSoundMuted = (userKey, muted) =>
  write(MUTED_KEY_PREFIX + userKey, muted ? '1' : '0');

/** @returns {Promise<boolean>} whether the sound really started */
const startPlaying = async () => {
  let timer = null;
  try {
    const ctx = getContext();
    const buffer = await Promise.race([
      Promise.all([loadBuffer(), ctx.resume()]).then(([loaded]) => loaded),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Sound did not start')), START_TIMEOUT_MS);
      }),
    ]);
    const gain = ctx.createGain();
    gain.gain.value = VOLUME;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain).connect(ctx.destination);
    source.onended = () => ctx.suspend().catch(() => {});
    source.start();
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

const playOnce = async (id) => {
  let last = {};
  try {
    last = JSON.parse(read(LAST_PLAYED_KEY)) || {};
  } catch {
    last = {};
  }
  const ids = Array.isArray(last.ids) ? last.ids : [];
  if (ids.includes(id)) return;

  const isBurst = Date.now() - (Number(last.at) || 0) < BURST_MS;
  if (!isBurst && !(await startPlaying())) return; // another tab may still play it
  write(
    LAST_PLAYED_KEY,
    JSON.stringify({ at: isBurst ? last.at : Date.now(), ids: [...ids, id].slice(-30) })
  );
};

/** Plays once for an alert, in one tab only: tabs take turns and see what was already played. */
export const playAdminNotificationSound = (id, userKey) => {
  if (!id || !unlocked || isAdminSoundMuted(userKey)) return;
  const run = () => playOnce(String(id));
  if (!navigator.locks) {
    run();
    return;
  }
  navigator.locks.request('flipibook-admin-sound', run).catch(() => {});
};
