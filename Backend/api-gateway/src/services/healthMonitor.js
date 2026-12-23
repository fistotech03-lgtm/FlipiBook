const { SERVICES } = require('../config/gatewayConfig');
const { emailPort } = require('../../../shared/emailClient');
const { isReady: redisReady } = require('../../../shared/redisClient');
const metrics = require('../../../shared/metrics');

const critical = new Set(['auth', 'myflipibook', 'customizedEditor']);
const intervalMs = 15000;

function targets() {
  const email = 'http://127.0.0.1:' + emailPort();
  return {
    auth: SERVICES.AUTH + '/health/ready',
    myflipibook: SERVICES.MYFLIPIBOOK + '/health/ready',
    customizedEditor: SERVICES.CUSTOMIZED_EDITOR + '/health/ready',
    pageEditor: SERVICES.PAGE_EDITOR + '/health',
    pdfEditor: SERVICES.PDF_EDITOR + '/health',
    threedEditor: SERVICES.THREED_EDITOR + '/health',
    payment: SERVICES.PAYMENT + '/health',
    app: SERVICES.APP + '/health',
    adminUser: SERVICES.ADMIN_USER + '/health',
    notification: SERVICES.NOTIFICATION + '/health',
    communication: SERVICES.COMMUNICATION + '/health',
    email: email + '/health/ready',
    smtp: email + '/health/smtp'
  };
}

async function probe(url, name) {
  // Leave room for the downstream services' own 800ms Redis checks.
  const response = await fetch(url, { signal: AbortSignal.timeout(1500), redirect: 'error' });
  if (response.headers.get('content-type')?.includes('application/json')) {
    const { status, checkedAt, latencyMs, consecutiveFailures } = await response.json();
    if (url.endsWith('/health/smtp')) {
      return {
        status: response.ok && status === 'READY' ? 'ready' : 'unavailable',
        checkedAt, latencyMs, consecutiveFailures
      };
    }
    if (status === 'DEGRADED' && response.ok) return 'degraded';
    if (!['READY', 'UP'].includes(status)) return 'unavailable';
  } else {
    await response.body?.cancel();
    // Only the mail readiness endpoint intentionally returns an empty 200.
    if (name !== 'email' || response.headers.get('content-type')) return 'unavailable';
  }
  return response.ok ? 'ready' : 'unavailable';
}

function createHealthMonitor({ check = probe, ping = redisReady,
  redisEnabled = Boolean(process.env.REDIS_URL || process.env.REDIS_URL_FILE) } = {}) {
  const urls = targets();
  const failures = new Map();
  let timer, latest, running;

  async function measure(name, fn) {
    const start = performance.now();
    let status;
    try {
      status = await fn();
    } catch {
      status = 'unavailable';
    }
    // SMTP has its own cadence. Keep the provider measurement distinct from HTTP polling.
    if (name === 'smtp' && typeof status === 'object') {
      failures.delete(name);
      return [name, { ...status, critical: false }];
    }
    const latencyMs = Math.round(performance.now() - start);
    metrics.observeLatency('health_' + name, latencyMs);
    const previous = failures.get(name) || 0;
    const consecutiveFailures = status === 'ready' ? 0 : previous + 1;
    failures.set(name, consecutiveFailures);
    if (consecutiveFailures === 3) console.warn('[Health] Three consecutive failed checks:', name);
    if (previous >= 3 && !consecutiveFailures) console.info('[Health] Recovered:', name);
    return [name, { status, latencyMs, consecutiveFailures, critical: critical.has(name) }];
  }

  async function sample() {
    const jobs = Object.entries(urls).map(([name, url]) => measure(name, () => check(url, name)));
    if (redisEnabled) jobs.push(measure('redis', async () => await ping(1000) ? 'ready' : 'unavailable'));
    const dependencies = Object.fromEntries(await Promise.all(jobs));
    if (!redisEnabled) dependencies.redis = { status: 'disabled', critical: false };
    const states = Object.values(dependencies);
    const down = states.some(d => d.critical && d.status === 'unavailable');
    const degraded = states.some(d => d.status === 'degraded' || (!d.critical && d.status === 'unavailable'));
    latest = {
      status: down ? 'UNAVAILABLE' : degraded ? 'DEGRADED' : 'READY',
      degraded, dependencies, timestamp: new Date().toISOString()
    };
    return latest;
  }

  // Concurrent probes share one sample. Public requests cannot multiply the polling rate.
  function refresh() {
    if (!running) running = sample().finally(() => { running = null; });
    return running;
  }
  return {
    read: () => latest || refresh(),
    refresh,
    start() {
      if (timer) return;
      timer = setInterval(refresh, intervalMs);
      timer.unref();
    },
    stop() {
      clearInterval(timer);
      timer = null;
    }
  };
}

module.exports = { createHealthMonitor, probe };
