import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react()],
  base: '/', // assets resolve at /assets/* for both / and /zoom
  server: {
    proxy: {
      '/socket.io': { target: 'http://localhost:3000', ws: true },
      '/api': 'http://localhost:3000',
      '/zoom/api': 'http://localhost:3000',
    },
  },
  build: {
    outDir: '../server/public',
    emptyOutDir: true,
    rollupOptions: { input: { main: resolve(__dirname, 'index.html'), zoom: resolve(__dirname, 'zoom.html') } },
  },
});
