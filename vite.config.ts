import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        aqua: resolve(import.meta.dirname, 'aqua.html'),
      },
    },
  },
});
