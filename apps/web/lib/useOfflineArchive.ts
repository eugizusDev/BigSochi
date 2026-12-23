'use client';

import { useCallback, useEffect, useState } from 'react';

// One archive the service worker can keep for work without a network. The
// worker answers on the same channel: `tiles` is the base map, `relief` the
// heights behind 3D, contours and sections.
export type ArchiveChannel = 'tiles' | 'relief';

export type ArchiveStatus =
  | { readonly kind: 'unknown' }
  | { readonly kind: 'absent' }
  | { readonly kind: 'downloading'; readonly received: number; readonly total: number }
  | { readonly kind: 'ready'; readonly bytes: number }
  | { readonly kind: 'error'; readonly message: string };

type WorkerMessage = { readonly type?: string; readonly [key: string]: unknown };

export function readArchiveMessage(channel: ArchiveChannel, data: WorkerMessage): ArchiveStatus | null {
  switch (data.type) {
    case `${channel}:status`:
      return data.cached ? { kind: 'ready', bytes: Number(data.bytes) } : { kind: 'absent' };
    case `${channel}:progress`:
      return { kind: 'downloading', received: Number(data.received), total: Number(data.total) };
    case `${channel}:ready`:
      return { kind: 'ready', bytes: Number(data.bytes) };
    case `${channel}:error`:
      return { kind: 'error', message: String(data.message) };
    default:
      return null;
  }
}

// Include lazy chunks mounted after SSR, especially the WebGL renderer.
const loadedScripts = () =>
  performance
    .getEntriesByType('resource')
    .map((entry) => new URL(entry.name))
    .filter(
      (url) =>
        url.origin === location.origin &&
        url.pathname.startsWith('/_next/static/') &&
        url.pathname.endsWith('.js'),
    )
    .map((url) => url.pathname);

/** `prepare` loads code the archive is useless without, so it is saved too. */
export function useOfflineArchive(
  channel: ArchiveChannel,
  url: string,
  prepare?: () => Promise<unknown>,
) {
  const [status, setStatus] = useState<ArchiveStatus>({ kind: 'unknown' });

  useEffect(() => {
    if (!('serviceWorker' in navigator)) {
      setStatus({ kind: 'absent' });
      return;
    }
    const onMessage = (event: MessageEvent<WorkerMessage | null>) => {
      const next = event.data && readArchiveMessage(channel, event.data);
      if (next) setStatus(next);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    const check = () =>
      navigator.serviceWorker.controller?.postMessage({ type: `${channel}:status`, url });
    navigator.serviceWorker.addEventListener('controllerchange', check);
    check();
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', check);
      navigator.serviceWorker.removeEventListener('message', onMessage);
    };
  }, [channel, url]);

  const download = useCallback(async () => {
    if (!('serviceWorker' in navigator)) return;
    setStatus({ kind: 'downloading', received: 0, total: 0 });
    try {
      await prepare?.();
      const { active } = await navigator.serviceWorker.ready;
      active?.postMessage({ type: `${channel}:download`, url, assets: loadedScripts() });
    } catch (error) {
      setStatus({ kind: 'error', message: String(error) });
    }
  }, [channel, url, prepare]);

  const clear = useCallback(async () => {
    const { active } = await navigator.serviceWorker.ready;
    active?.postMessage({ type: `${channel}:clear`, url });
  }, [channel, url]);

  return { status, download, clear };
}
