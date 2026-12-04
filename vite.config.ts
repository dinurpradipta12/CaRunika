import { execSync } from 'node:child_process';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

interface GitReleaseEntry {
  hash: string;
  date: string;
  subject: string;
}

function collectRecentGitReleases(limit = 30): GitReleaseEntry[] {
  try {
    const raw = execSync(
      `git log -n ${limit} --no-merges --pretty=format:%h%x1f%cI%x1f%s`,
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    ).trim();
    if (!raw) return [];
    return raw
      .split(/\r?\n/)
      .map((line) => {
        const [hash, date, ...subjectParts] = line.split('\x1f');
        const subject = subjectParts.join('\x1f').trim();
        if (!hash || !subject) return null;
        return {
          hash: hash.trim(),
          date: (date || '').trim(),
          subject,
        };
      })
      .filter((entry): entry is GitReleaseEntry => entry !== null);
  } catch {
    return [];
  }
}

const RECENT_GIT_RELEASES = collectRecentGitReleases(30);

const APP_BUILD_VERSION =
  process.env.WORKERS_CI_COMMIT_SHA ||
  process.env.CF_PAGES_COMMIT_SHA ||
  process.env.GITHUB_SHA ||
  RECENT_GIT_RELEASES[0]?.hash ||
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
            latestCommit: RECENT_GIT_RELEASES[0] || null,
            releaseCount: RECENT_GIT_RELEASES.length,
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
    __APP_GIT_RELEASE_LOG__: JSON.stringify(RECENT_GIT_RELEASES),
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
