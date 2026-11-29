import { describe, expect, it, vi } from 'vitest';
import {
  checkForAppUpdate,
  extractEntryScriptFromHtml,
} from '@/services/app/updateChecker';

describe('Cloudflare realtime updateChecker', () => {
  it('returns hasUpdate=false when remote version matches current build version', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: 'sha-1001', builtAt: '2026-11-29T00:00:00Z' }),
    }) as unknown as typeof fetch;

    const res = await checkForAppUpdate('sha-1001', mockFetch, null);
    expect(res).toEqual({ hasUpdate: false, remoteVersion: 'sha-1001' });
  });

  it('returns hasUpdate=true when Cloudflare serves a newer version.json commit sha', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: 'sha-2002', builtAt: '2026-11-29T02:00:00Z' }),
    }) as unknown as typeof fetch;

    const res = await checkForAppUpdate('sha-1001', mockFetch, null);
    expect(res).toEqual({ hasUpdate: true, remoteVersion: 'sha-2002' });
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringMatching(/^\/version\.json\?t=\d+$/),
      expect.objectContaining({ cache: 'no-store' })
    );
  });

  it('falls back to index.html entry bundle hash when version.json is cached or fails', async () => {
    const mockFetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.startsWith('/version.json')) {
        return {
          ok: true,
          json: async () => ({ version: 'sha-1001' }),
        };
      }
      return {
        ok: true,
        text: async () =>
          '<!doctype html><html><head><script type="module" src="/assets/index-NEW456.js"></script></head></html>',
      };
    }) as unknown as typeof fetch;

    const res = await checkForAppUpdate('sha-1001', mockFetch, '/assets/index-OLD123.js');
    expect(res).toEqual({ hasUpdate: true, remoteVersion: '/assets/index-NEW456.js' });
    expect(extractEntryScriptFromHtml('<script type="module" src="/assets/index-ABC.js">')).toBe(
      '/assets/index-ABC.js'
    );
  });

  it('degrades gracefully when network fails or response is non-ok', async () => {
    const failingFetch = vi.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch;
    expect(await checkForAppUpdate('sha-1001', failingFetch, null)).toEqual({
      hasUpdate: false,
      remoteVersion: null,
    });

    const notFoundFetch = vi.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch;
    expect(await checkForAppUpdate('sha-1001', notFoundFetch, null)).toEqual({
      hasUpdate: false,
      remoteVersion: null,
    });
  });
});
