/**
 * Lightweight process-local observability metrics store.
 * Keeps userIDs, sessionIds, emails, and tokens strictly out of metric names/labels.
 */
const counters = Object.create(null);
const gauges = Object.create(null);
const histograms = Object.create(null);

const MAX_SAMPLES = 200;

const incCounter = (name, delta = 1) => {
  if (!name) return;
  counters[name] = (counters[name] || 0) + Number(delta || 0);
};

const setGauge = (name, value) => {
  if (!name) return;
  gauges[name] = Number(value);
};

const observeLatency = (name, durationMs) => {
  if (!name || !Number.isFinite(durationMs)) return;
  const val = Math.max(0, Number(durationMs));
  let bucket = histograms[name];
  if (!bucket) {
    bucket = { count: 0, sum: 0, min: val, max: val, last: val, samples: [] };
    histograms[name] = bucket;
  }
  bucket.count += 1;
  bucket.sum += val;
  if (val < bucket.min) bucket.min = val;
  if (val > bucket.max) bucket.max = val;
  bucket.last = val;
  if (bucket.samples.length >= MAX_SAMPLES) {
    bucket.samples.shift();
  }
  bucket.samples.push(val);
};

const percentile = (sorted, p) => {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
};

const snapshot = () => {
  const latencyMs = {};
  for (const [name, b] of Object.entries(histograms)) {
    const sorted = [...b.samples].sort((a, c) => a - c);
    latencyMs[name] = {
      count: b.count,
      avg: b.count > 0 ? Math.round((b.sum / b.count) * 100) / 100 : 0,
      min: b.min,
      max: b.max,
      last: b.last,
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      p99: percentile(sorted, 99)
    };
  }
  return {
    counters: { ...counters },
    gauges: { ...gauges },
    latencyMs
  };
};

const reset = () => {
  for (const k of Object.keys(counters)) delete counters[k];
  for (const k of Object.keys(gauges)) delete gauges[k];
  for (const k of Object.keys(histograms)) delete histograms[k];
};

module.exports = {
  incCounter,
  setGauge,
  observeLatency,
  snapshot,
  reset
};
