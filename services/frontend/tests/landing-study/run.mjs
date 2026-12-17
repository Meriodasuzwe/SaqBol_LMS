import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, build } from 'vite';
import react from '@vitejs/plugin-react';

const root = dirname(fileURLToPath(import.meta.url));
const host = '127.0.0.1';
const port = 4196;
const config = {
  root, configFile: false, envDir: false, envPrefix: '__SAQBOL_PREVIEW__',
  plugins: [react()], publicDir: false,
  cacheDir: resolve(root, '../../node_modules/.vite/landing-study'),
  build: {outDir: resolve(root, '../../dist/landing-study'), emptyOutDir: false},
  server: {
    host, port, strictPort: true,
    fs: {allow: [root, resolve(root, '../../src/landing/study'), resolve(root, '../../src/landing/assets'), resolve(root, '../../node_modules')]},
    headers: {'Content-Security-Policy': `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self' ws://${host}:${port}; frame-src 'none'; object-src 'none'; base-uri 'none'`},
  },
};
if (process.argv.includes('--build')) {
  await build(config);
} else {
  const server = await createServer(config);
  await server.listen();
  server.printUrls();
}
