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

export function scriptPaths(urls: readonly string[], origin: string): readonly string[] {
  return urls
    .map((url) => new URL(url))
    .filter(
      (url) =>
        url.origin === origin &&
        url.pathname.startsWith('/_next/static/') &&
        url.pathname.endsWith('.js'),
    )
    .map((url) => url.pathname);
}

// Include lazy chunks mounted after SSR, especially the WebGL renderer. The
// browser's own list stops at 250 requests, which map tiles soon fill, so
// scripts are noted as they arrive.
const scripts = new Set<string>();
let watcher: PerformanceObserver | undefined;

const note = (entries: PerformanceEntryList) => {
  const names = entries.map((entry) => entry.name);
  for (const path of scriptPaths(names, location.origin)) scripts.add(path);
};

function watchScripts() {
  if (watcher) return;
  watcher = new PerformanceObserver((list) => note(list.getEntries()));
  watcher.observe({ type: 'resource', buffered: true });
}

function loadedScripts(): readonly string[] {
  note(watcher?.takeRecords() ?? []);
  return [...scripts];
}

/** The browser may end a slow download without a word; offer a retry then. */
const SILENCE_MS = 60_000;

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
    watchScripts();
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

  // Every progress message is a new status, so the clock restarts with it.
  useEffect(() => {
    if (status.kind !== 'downloading') return;
    const timer = setTimeout(() => setStatus({ kind: 'error', message: 'No progress' }), SILENCE_MS);
    return () => clearTimeout(timer);
  }, [status]);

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
