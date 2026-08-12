// Offline route packs: browser-local storage for user-built routes so a
// planned route can be recalled and used in the field without connectivity.
// Vanilla IndexedDB (no `idb` dependency) because the surface is small and
// we already pay the bundle cost for MapLibre / motion / TanStack Query.
//
// Storage shape: db `bigsochi-offline` v1, object store `routes` keyed by id.
// Each record carries the full ComputedRoute (geometry, profile, metrics) plus
// the waypoints and travel mode, which is everything needed to redraw the
// route and hydrate the planner UI on load - even with the routing API down.

import type { ComputedRoute, TravelMode, Waypoint } from '@bigsochi/domain';

const DB_NAME = 'bigsochi-offline';
const DB_VERSION = 1;
const STORE = 'routes';

export type SavedRoutePack = {
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
  readonly mode: TravelMode;
  readonly waypoints: readonly Waypoint[];
  readonly computed: ComputedRoute;
};

// Guard against SSR and JSDOM environments. Callers get a rejected promise
// they can catch, not a synchronous throw that crashes the render pass.
function ensureBrowser(): void {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    throw new Error('offline_routes:no_indexeddb');
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    ensureBrowser();
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('offline_routes:open_failed'));
  });
}

// Every operation opens the DB fresh: the connection is cheap after the first
// upgrade, and holding a long-lived connection would block a future version
// bump. Reads run in `readonly` so multiple lists can overlap without lock
// contention. Writes resolve on `tx.oncomplete` (not `req.onsuccess`) - the
// spec says a write is durable only when the transaction completes; a
// subsequent read on a fresh connection could otherwise miss the just-written
// row, which broke save->list refetch in the hook.
function withStore<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const store = tx.objectStore(STORE);
        const req = work(store);
        let value: T;
        let captured = false;
        req.onsuccess = () => {
          value = req.result;
          captured = true;
          if (mode === 'readonly') {
            // Read result is immediately valid; do not wait for tx.oncomplete
            // to reduce read latency. Cleanup still happens on oncomplete.
            resolve(value);
          }
        };
        req.onerror = () => reject(req.error ?? new Error('offline_routes:tx_failed'));
        tx.oncomplete = () => {
          db.close();
          if (mode !== 'readonly' && captured) {
            resolve(value);
          }
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error('offline_routes:tx_failed'));
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error ?? new Error('offline_routes:tx_aborted'));
        };
      }),
  );
}

export function listRoutes(): Promise<SavedRoutePack[]> {
  return withStore<SavedRoutePack[]>('readonly', (store) => store.getAll() as IDBRequest<SavedRoutePack[]>).then(
    // Newest first, so a freshly saved pack appears at the top of the list.
    (rows) => [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  );
}

export function saveRoute(pack: SavedRoutePack): Promise<void> {
  return withStore<IDBValidKey>('readwrite', (store) => store.put(pack)).then(() => undefined);
}

export function deleteRoute(id: string): Promise<void> {
  return withStore<undefined>('readwrite', (store) => store.delete(id)).then(() => undefined);
}

export function renameRoute(id: string, name: string): Promise<SavedRoutePack | null> {
  return openDb().then(
    (db) =>
      new Promise<SavedRoutePack | null>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        const store = tx.objectStore(STORE);
        const getReq = store.get(id) as IDBRequest<SavedRoutePack | undefined>;
        let nextValue: SavedRoutePack | null = null;
        getReq.onsuccess = () => {
          const current = getReq.result;
          if (!current) {
            // Nothing to write; oncomplete will resolve with null.
            return;
          }
          const next: SavedRoutePack = { ...current, name };
          const putReq = store.put(next);
          putReq.onsuccess = () => {
            nextValue = next;
          };
          putReq.onerror = () => reject(putReq.error ?? new Error('offline_routes:rename_failed'));
        };
        getReq.onerror = () => reject(getReq.error ?? new Error('offline_routes:rename_failed'));
        tx.oncomplete = () => {
          db.close();
          resolve(nextValue);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error('offline_routes:rename_failed'));
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error ?? new Error('offline_routes:rename_aborted'));
        };
      }),
  );
}
