// Bounded, read-only smoke test. Use a dedicated local gateway and disposable DB.
const { performance } = require('node:perf_hooks');
const assert = require('node:assert/strict');

async function run() {
  const port = Number(process.env.LOAD_TEST_PORT);
  assert(Number.isInteger(port) && port > 0 && port <= 65535, 'Set LOAD_TEST_PORT to the isolated local gateway port.');
  const base = 'http://127.0.0.1:' + port + '/api/';
  const endpoints = ['projects', 'blogs', 'stats', 'chat/session'];
  const health = await fetch(base + 'health', { redirect: 'error', signal: AbortSignal.timeout(5000) });
  assert(health.ok && (await health.json()).service === 'portfolio-api-gateway', 'Gateway not ready');
  const times = [];
  const statuses = {};
  let failures = 0;
  const start = performance.now();
  await Promise.all(Array.from({ length: 10 }, async (_, worker) => {
    for (let i = 0; i < 20; i++) {
      const path = endpoints[(i + worker) % endpoints.length];
      const t = performance.now();
      try {
        const response = await fetch(base + path, { redirect: 'error', signal: AbortSignal.timeout(5000) });
        statuses[response.status] = (statuses[response.status] || 0) + 1;
        const data = await response.json();
        if (!response.ok || !(path === 'chat/session' ? Array.isArray(data.turns) : data.success && data[path])) failures++;
      } catch { failures++; }
      times.push(performance.now() - t);
    }
  }));
  const duration = performance.now() - start;
  times.sort((a,b) => a-b);
  const ms = q => Math.round(times[Math.ceil(times.length * q) - 1]);
  console.log({ requests: times.length, concurrency: 10, failures, statuses, p50ms: ms(.5),
    p95ms: ms(.95), maxMs: ms(1), requestsPerSecond: Math.round(1000 * times.length / duration) });
  if (failures) process.exitCode = 1;
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
