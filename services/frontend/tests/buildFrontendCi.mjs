// Build the real application using the existing plugins, without local .env/config.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {ocrAssets} from '../ocrAssets.mjs';

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..');

await build({
    root: frontend,
    configFile: false,
    envDir: false,
    envPrefix: '__SAQBOL_CI_UNUSED_ENV__',
    plugins: [ocrAssets(), react(), tailwindcss()],
    build: {
        outDir: resolve(frontend, 'dist/frontend-ci'),
        emptyOutDir: false,
    },
});
