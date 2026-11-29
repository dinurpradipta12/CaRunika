import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const APP_BUILD_VERSION =
  process.env.WORKERS_CI_COMMIT_SHA ||
  process.env.CF_PAGES_COMMIT_SHA ||
  process.env.GITHUB_SHA ||
  `local-${Date.now().toString(36)}`;

function emitVersionManifestPlugin(version: string): Plugin {
  return {
    name: 'cozel-version-manifest',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify(
          {
            version,
            builtAt: new Date().toISOString(),
          },
          null,
          2
        ),
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), emitVersionManifestPlugin(APP_BUILD_VERSION)],
  define: {
    __APP_BUILD_VERSION__: JSON.stringify(APP_BUILD_VERSION),
  },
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
