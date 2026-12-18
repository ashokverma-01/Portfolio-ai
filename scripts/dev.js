const { concurrently } = require('concurrently');
const webPort = Number(process.env.DEV_WEB_PORT) || 5173;
const gatewayPort = Number(process.env.GATEWAY_PORT) || 3000;

async function runningGateway() {
  // Going through Vite checks the frontend, gateway and all three services.
  try {
    const response = await fetch(`http://127.0.0.1:${webPort}/api/health`, {
      signal: AbortSignal.timeout(3500),
      redirect: 'error'
    });
    const health = await response.json();
    return health?.service === 'portfolio-api-gateway' && health.success && response.ok ? 'ready' : 'busy';
  } catch (error) {
    // A timeout or a Vite proxy error does not mean the web port is free.
    return error.cause?.code === 'ECONNREFUSED' ? null : 'busy';
  }
}

async function start() {
  let running = await runningGateway();
  if (running === 'busy') {
    // An unhealthy service does not mean the ports are free for a second stack.
    console.log('Web port in use. Waiting for Portfolio services to recover...');
    for (let attempt = 0; attempt < 3 && running === 'busy'; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      running = await runningGateway();
    }
    if (running === 'busy') throw new Error(`Web port in use but Portfolio is not ready. Check http://localhost:${webPort}/api/health`);
  }
  console.log(running ? 'Portfolio is already running.' : 'Starting Portfolio...');
  console.log(`Admin    http://localhost:${webPort}/admin`);
  console.log(`Website  http://localhost:${webPort}/`);
  console.log(`API      http://localhost:${gatewayPort}/api/health`);
  if (running) return;

  // Let Node verify Atlas certificates against the Windows trust store too.
  if (process.platform === 'win32') process.env.NODE_USE_SYSTEM_CA ??= '1';

  const names = ['web', 'gateway', 'portfolio', 'contact', 'media'];
  const commands = names.map(name => ({ name, command: `npm run dev:${name}` }));
  await concurrently(commands, { killOthersOn: ['failure', 'success'] }).result;
}

start().catch(error => {
  // Concurrently already prints each child process's exit status.
  if (!Array.isArray(error)) console.error(error);
  process.exitCode = 1;
});
