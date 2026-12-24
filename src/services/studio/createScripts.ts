import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { db } from '@/services/storage/db';
import { getActiveScopeIds } from '@/services/ai/managedAiProxyClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBrandsStore } from '@/stores/useBrandsStore';

export interface ScriptContent {
  title: string;
  slides: { headline: string; body: string }[];
}

export interface CreateScript extends ScriptContent {
  id: string;
  scope: string;
  updatedAt: string;
}

export function useCreateScriptLibrary() {
  useAuthStore((s) => s.user?.uid);
  const brandId = useBrandsStore((s) => s.activeBrandId);
  const { ownerId, workspaceId } = getActiveScopeIds();
  const scope = JSON.stringify([ownerId, workspaceId, brandId]);
  const [result, setResult] = useState<{
    scope: string;
    scripts: CreateScript[];
    error?: boolean;
  }>();
  useEffect(() => {
    const subscription = liveQuery(() =>
      db.createScripts.where('scope').equals(scope).sortBy('updatedAt')
    ).subscribe({
      next: (rows) => setResult({ scope, scripts: rows.reverse() }),
      error: () => setResult({ scope, scripts: [], error: true }),
    });
    return () => subscription.unsubscribe();
  }, [scope]);
  return {
    scope,
    scripts: result?.scope === scope ? result.scripts : [],
    error: result?.scope === scope && result.error,
  };
}
