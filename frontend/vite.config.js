import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
  root: 'frontend',
  server: {
    host: '0.0.0.0',
    port: Number(process.env.DEV_WEB_PORT) || 5173,
    strictPort: true,
    fs: { allow: [projectRoot] },
    proxy: {
      '/api': { target: `http://127.0.0.1:${Number(process.env.GATEWAY_PORT) || 3000}`, changeOrigin: true }
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
