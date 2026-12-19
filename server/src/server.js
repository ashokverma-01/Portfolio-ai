require('./config/loadEnv');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { createProxyMiddleware } = require('http-proxy-middleware');
const { createHealthCheck } = require('./health');

const app = express();
const serviceTargets = {
  portfolio: process.env.PORTFOLIO_SERVICE_URL || `http://127.0.0.1:${process.env.PORTFOLIO_SERVICE_PORT || 5001}`,
  contact: process.env.CONTACT_SERVICE_URL || `http://127.0.0.1:${process.env.CONTACT_SERVICE_PORT || 5002}`,
  media: process.env.MEDIA_SERVICE_URL || `http://127.0.0.1:${process.env.MEDIA_SERVICE_PORT || 5003}`
};

app.disable('x-powered-by');
if (process.env.TRUSTED_PROXY) app.set('trust proxy', process.env.TRUSTED_PROXY);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map((value) => value.trim()) }));
const checkHealth = createHealthCheck(serviceTargets);
app.get('/api/health', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const services = await checkHealth();
  const healthy = Object.values(services).every((status) => status === 'online');
  res.status(healthy ? 200 : 503).json({ success: healthy, service: 'portfolio-api-gateway', services, timestamp: new Date().toISOString() });
});

app.use('/api', createProxyMiddleware({
  router: (req) => {
    const path = req.originalUrl || req.url;
    if (path.startsWith('/api/contact')) return serviceTargets.contact;
    if (path.startsWith('/api/upload')) return serviceTargets.media;
    return serviceTargets.portfolio;
  },
  pathRewrite: (_path, req) => (req.originalUrl || req.url).replace(/^\/api/, ''),
  changeOrigin: true,
  proxyTimeout: 15000,
  timeout: 15000,
  on: {
    proxyReq: (proxyReq, req) => {
      proxyReq.setHeader('x-forwarded-for', req.ip);
    },
    error: (error, req, res) => {
      console.error(`[gateway] ${req.method} ${req.path}: ${error.code || 'proxy error'}`);
      if (!res.headersSent) res.status(503).set('Retry-After', '1').json({ success: false, error: 'Requested service is unavailable.' });
    }
  }
}));

const fs = require('node:fs');
const path = require('node:path');
const distDir = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(path.join(distDir, 'index.html'))) {
  app.use(express.static(distDir));
  app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

app.use((req, res) => res.status(404).json({ success: false, error: 'Route not found.' }));

const port = Number(process.env.GATEWAY_PORT || process.env.PORT) || 3000;
const server = app.listen(port, process.env.GATEWAY_HOST || '0.0.0.0', () => console.log(`[gateway] listening on ${port}`));
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') console.error(`[gateway] port ${port} is already in use. Stop its existing process or set GATEWAY_PORT in .env.`);
  else console.error(`[gateway] failed to listen: ${error.message}`);
  process.exit(1);
});
