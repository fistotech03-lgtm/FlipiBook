/**
 * Shared MongoDB reconnect scheduler with a single-timer guard,
 * exponential backoff (3s -> 6s -> 12s -> 24s -> 30s), and log deduplication.
 */
function createReconnectController(serviceLabel, mongooseInstance, connectFn) {
  let reconnectTimer = null;
  let retryAttempt = 0;
  let hasLoggedOffline = false;

  const scheduleReconnect = (reason = 'disconnected', errorMessage = null) => {
    if (mongooseInstance.connection.readyState === 1 || reconnectTimer) return;

    const delayMs = Math.min(3000 * Math.pow(2, retryAttempt), 30000);
    retryAttempt += 1;

    if (!hasLoggedOffline) {
      hasLoggedOffline = true;
      const delaySec = Math.round(delayMs / 1000);
      if (errorMessage) {
        console.error(
          `[${serviceLabel}] Database connection error: ${errorMessage}. Retrying with backoff (max 30s)...`
        );
      } else {
        console.warn(`[${serviceLabel}] MongoDB ${reason}. Reconnecting in ${delaySec}s...`);
      }
    }

    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connectFn();
    }, delayMs);
  };

  const resetBackoff = () => {
    retryAttempt = 0;
    hasLoggedOffline = false;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  return { scheduleReconnect, resetBackoff };
}

module.exports = { createReconnectController };
