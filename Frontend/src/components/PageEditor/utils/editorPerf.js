/**
 * editorPerf.js — lightweight timing for the Page Editor hot paths (Phase 0 baseline).
 *
 * Off by default (zero cost beyond one boolean check). Enable in the browser console:
 *   localStorage.editorPerf = '1'; location.reload();
 * Then edit for a while and run:
 *   __editorPerf()        -> table of count / avg / p95 / max ms per span
 *   __editorPerf.reset()  -> clear samples
 */

const enabled = (() => {
  try { return typeof window !== 'undefined' && window.localStorage?.getItem('editorPerf') === '1'; } catch { return false; }
})();

const samples = new Map(); // name -> number[]
const MAX_SAMPLES = 500;

const record = (name, ms) => {
  let arr = samples.get(name);
  if (!arr) { arr = []; samples.set(name, arr); }
  arr.push(ms);
  if (arr.length > MAX_SAMPLES) arr.shift();
};

/** Start a span; returns a function that ends it. No-op when disabled. */
export const perfSpan = (name) => {
  if (!enabled) return () => {};
  const t0 = performance.now();
  return () => record(name, performance.now() - t0);
};

/** Wrap a synchronous function call in a span. */
export const perfMeasure = (name, fn) => {
  if (!enabled) return fn();
  const end = perfSpan(name);
  try { return fn(); } finally { end(); }
};

const report = () => {
  const rows = {};
  samples.forEach((arr, name) => {
    const sorted = [...arr].sort((a, b) => a - b);
    const sum = arr.reduce((s, v) => s + v, 0);
    rows[name] = {
      count: arr.length,
      avgMs: +(sum / arr.length).toFixed(2),
      p95Ms: +sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))].toFixed(2),
      maxMs: +sorted[sorted.length - 1].toFixed(2),
    };
  });
  console.table(rows);
  return rows;
};
report.reset = () => samples.clear();

if (enabled && typeof window !== 'undefined') {
  window.__editorPerf = report;
  console.info('[editorPerf] enabled — run __editorPerf() for a timing table');
}

/** Run work when the main thread is idle (falls back to a timeout). */
export const runWhenIdle = (fn, timeout = 1000) => {
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    return window.requestIdleCallback(fn, { timeout });
  }
  return setTimeout(fn, 1);
};
