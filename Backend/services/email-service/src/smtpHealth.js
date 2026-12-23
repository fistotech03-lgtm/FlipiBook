// Verify TLS and authentication without sending a message. HTTP checks only read cached state.
function monitorSmtp(server, delivery) {
  let state = { status: 'UNAVAILABLE', checkedAt: null, consecutiveFailures: 0 };
  let busy = false;
  let timer;
  async function check() {
    if (busy || !delivery?.verify) return;
    busy = true;
    const start = performance.now();
    let ok = false;
    try {
      ok = await delivery.verify();
    } catch {
      // Provider errors can include credentials or host details.
    } finally {
      busy = false;
    }
    const consecutiveFailures = ok ? 0 : state.consecutiveFailures + 1;
    if (!ok && !state.consecutiveFailures) console.warn('[Email] SMTP verification failed');
    if (ok && state.consecutiveFailures) console.info('[Email] SMTP connection recovered');
    state = {
      status: ok ? 'READY' : 'UNAVAILABLE',
      checkedAt: new Date().toISOString(),
      latencyMs: Math.round(performance.now() - start),
      consecutiveFailures
    };
  }
  server.once('listening', () => {
    if (!delivery?.verify) return;
    check();
    timer = setInterval(check, 300000);
    timer.unref();
  });
  server.once('close', () => clearInterval(timer));
  // A stalled verification must not leave the previous success healthy indefinitely.
  return () => state.checkedAt && Date.now() - Date.parse(state.checkedAt) > 330000
    ? { ...state, status: 'UNAVAILABLE' }
    : state;
}

module.exports = { monitorSmtp };
