import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  esbuild:
    mode === 'production'
      ? {
          drop: ['console', 'debugger'],
        }
      : undefined,
  build: {
    target: 'es2022',
    sourcemap: false,
    // Raise warning threshold — fabric + jspdf are inherently large
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          // Core React runtime — always first to load
          if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/')) {
            return 'react-core';
          }
          if (id.includes('node_modules/react-router-dom') || id.includes('node_modules/react-router/')) {
            return 'react-router';
          }
          if (id.includes('node_modules/zustand')) {
            return 'state';
          }
          // Heavy canvas library — loaded lazily on editor route
          if (id.includes('node_modules/fabric')) {
            return 'canvas';
          }
          // Export utilities — loaded only on export
          if (
            id.includes('node_modules/jszip') ||
            id.includes('node_modules/jspdf') ||
            id.includes('node_modules/file-saver') ||
            id.includes('node_modules/pptxgenjs')
          ) {
            return 'export';
          }
          // Lucide icons — large but tree-shaken; keep in one chunk
          if (id.includes('node_modules/lucide-react')) {
            return 'icons';
          }
        },
      },
    },
  },
}));
