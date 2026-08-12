'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  deleteRoute,
  listRoutes,
  renameRoute,
  saveRoute,
  type SavedRoutePack,
} from './offlineRoutes';

// React-side view of the offline route store. Mirrors IDB into local state so
// the panel can render without a per-op DB round-trip; every mutation writes
// through to IDB first, then updates state on success. That order matters -
// an optimistic-then-rollback path would corrupt state if IDB rejected a write
// (quota exceeded, private mode with no storage, etc.) and the rollback
// itself failed to reach the user.

export type OfflineRoutesApi = {
  readonly items: readonly SavedRoutePack[];
  readonly isReady: boolean;
  readonly error: string | null;
  // Every mutating operation propagates its error up. The caller (the panel
  // UI) is responsible for turning a rejection into a visible message — a
  // silent catch here would let a full-disk save look successful and a user
  // in the field would learn about it only when the route is missing.
  save(pack: SavedRoutePack): Promise<void>;
  remove(id: string): Promise<void>;
  rename(id: string, name: string): Promise<void>;
  downloadJson(id: string): void;
  clearError(): void;
};

export function useOfflineRoutes(): OfflineRoutesApi {
  const [items, setItems] = useState<readonly SavedRoutePack[]>([]);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Initial load. IndexedDB is browser-only, so this only runs client-side;
  // an error here (private mode, quota) puts the panel into read-only mode
  // rather than crashing the planner.
  useEffect(() => {
    let cancelled = false;
    listRoutes()
      .then((rows) => {
        if (cancelled) return;
        setItems(rows);
        setIsReady(true);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'unknown');
        setIsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const save = useCallback(async (pack: SavedRoutePack) => {
    await saveRoute(pack);
    // Refetch rather than splice into state: keeps sort order (newest first)
    // consistent with what a fresh load would show, and avoids duplicating
    // the sort logic in two places.
    const rows = await listRoutes();
    setItems(rows);
  }, []);

  const remove = useCallback(async (id: string) => {
    await deleteRoute(id);
    setItems((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const rename = useCallback(async (id: string, name: string) => {
    const trimmed = name.trim();
    if (trimmed.length === 0) return;
    const next = await renameRoute(id, trimmed);
    if (!next) return;
    setItems((prev) => prev.map((p) => (p.id === id ? next : p)));
  }, []);

  const downloadJson = useCallback(
    (id: string) => {
      const pack = items.find((p) => p.id === id);
      if (!pack) return;
      // Encode as a Blob and drive a hidden anchor click. object URL is
      // revoked in the microtask after click so we do not leak memory even
      // if the user cancels the download dialog.
      const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName = pack.name.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 64) || 'route';
      a.href = url;
      a.download = `${safeName}.bigsochi.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Delay just past the click handler so Safari's download picker
      // has time to read the URL before it is revoked.
      setTimeout(() => URL.revokeObjectURL(url), 0);
    },
    [items],
  );

  const clearError = useCallback(() => setError(null), []);

  return { items, isReady, error, save, remove, rename, downloadJson, clearError };
}
