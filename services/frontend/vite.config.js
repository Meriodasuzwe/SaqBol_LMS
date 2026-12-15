import { defineConfig } from 'vite'
import { ocrAssets } from './ocrAssets.mjs'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [
    ocrAssets(),
    react(),
    tailwindcss(), // БЕЗ ЭТОЙ СТРОКИ РАБОТАТЬ НЕ БУДЕТ
  ],
  server: {
    host: true,
    port: 5173,
    allowedHosts: ['lvh.me', 'saqbol.asia', 'www.saqbol.asia', 'localhost'],
    watch: {
      usePolling: true,
    },
  },
})
