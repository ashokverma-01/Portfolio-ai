const { setTimeout: delay } = require('node:timers/promises');

// Allow brief listener restarts, but finish before the dev client's 3.5s deadline.
async function probe(name, target, signal) {
  for (const wait of [0, 150, 350, 700, 1000]) {
    try {
      if (wait) await delay(wait, undefined, { signal });
      const response = await fetch(`${target}/health`, { signal, redirect: 'error' });
      const health = await response.json();
      return response.ok && health?.success === true && health.service === name ? 'online' : 'degraded';
    } catch (error) {
      if (signal.aborted) return 'offline';
      if (error instanceof SyntaxError) return 'degraded';
      // Only retry a failed connection. A service reporting a fault is authoritative.
      if (!['ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'UND_ERR_SOCKET'].includes(error.cause?.code)) return 'offline';
    }
  }
  return 'offline';
}

function createHealthCheck(targets, timeoutMs = 2500) {
  let pending;
  return function check() {
    // Share concurrent probes without caching a stale result after recovery.
    if (!pending) {
      const signal = AbortSignal.timeout(timeoutMs);
      pending = Promise.all(Object.entries(targets).map(async ([name, target]) =>
        [name, await probe(name, target, signal)]
      )).then(Object.fromEntries).finally(() => { pending = undefined; });
    }
    return pending;
  };
}

module.exports = { createHealthCheck };
