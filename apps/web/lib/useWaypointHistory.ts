'use client';

import { useCallback, useMemo, useState } from 'react';
import type { LngLat, Waypoint } from '@bigsochi/domain';

// Undo/redo for route edits, the way Komoot's planner behaves: every structural
// change to the stop list is a discrete step the user can walk back.
// History holds only waypoint arrays - mode changes are not undoable because
// they do not destroy user input.
type Snapshot = readonly Waypoint[];

type History = {
  readonly past: readonly Snapshot[];
  readonly present: Snapshot;
  readonly future: readonly Snapshot[];
};

const EMPTY: History = { past: [], present: [], future: [] };

// A cap keeps memory bounded on long planning sessions; 50 steps is far beyond
// what anyone walks back by hand.
const MAX_DEPTH = 50;

const commit = (h: History, next: readonly Waypoint[]): History => ({
  past: [...h.past, h.present].slice(-MAX_DEPTH),
  present: next,
  // Any new edit invalidates the redo branch - standard editor semantics.
  future: [],
});

export type WaypointHistory = {
  readonly waypoints: readonly Waypoint[];
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  add(point: LngLat, label: string | null): void;
  // Inserts a stop mid-route (a suggested detour). Index is clamped so a stale
  // suggestion can never land before the start or after the finish.
  insertAt(index: number, point: LngLat, label: string | null): void;
  remove(id: string): void;
  reorder(orderedIds: readonly string[]): void;
  reverse(): void;
  undo(): void;
  redo(): void;
  clear(): void;
  // Seeds the plan from an external source (a shared URL). Deliberately resets
  // history rather than pushing a step: there is nothing meaningful to undo back
  // to when the page has just loaded.
  hydrate(stops: readonly { point: LngLat; label: string | null }[]): void;
};

export function useWaypointHistory(): WaypointHistory {
  const [history, setHistory] = useState<History>(EMPTY);

  const add = useCallback((point: LngLat, label: string | null) => {
    setHistory((h) => commit(h, [...h.present, { id: crypto.randomUUID(), point, label }]));
  }, []);

  const insertAt = useCallback((index: number, point: LngLat, label: string | null) => {
    setHistory((h) => {
      const at = Math.min(Math.max(index, 1), h.present.length);
      const next = [...h.present];
      next.splice(at, 0, { id: crypto.randomUUID(), point, label });
      return commit(h, next);
    });
  }, []);

  const remove = useCallback((id: string) => {
    setHistory((h) =>
      commit(
        h,
        h.present.filter((w) => w.id !== id),
      ),
    );
  }, []);

  const reorder = useCallback((orderedIds: readonly string[]) => {
    setHistory((h) => {
      const byId = new Map(h.present.map((w) => [w.id, w]));
      const next = orderedIds
        .map((id) => byId.get(id))
        .filter((w): w is Waypoint => w !== undefined);
      // Guard against a caller dropping ids: never let a reorder lose stops.
      return next.length === h.present.length ? commit(h, next) : h;
    });
  }, []);

  const reverse = useCallback(() => {
    setHistory((h) => commit(h, [...h.present].reverse()));
  }, []);

  const undo = useCallback(() => {
    setHistory((h) => {
      const previous = h.past[h.past.length - 1];
      if (previous === undefined) {
        return h;
      }
      return {
        past: h.past.slice(0, -1),
        present: previous,
        future: [h.present, ...h.future],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((h) => {
      const next = h.future[0];
      if (next === undefined) {
        return h;
      }
      return {
        past: [...h.past, h.present],
        present: next,
        future: h.future.slice(1),
      };
    });
  }, []);

  const clear = useCallback(() => setHistory(EMPTY), []);

  const hydrate = useCallback((stops: readonly { point: LngLat; label: string | null }[]) => {
    setHistory({
      past: [],
      present: stops.map((s) => ({ id: crypto.randomUUID(), point: s.point, label: s.label })),
      future: [],
    });
  }, []);

  return useMemo(
    () => ({
      waypoints: history.present,
      canUndo: history.past.length > 0,
      canRedo: history.future.length > 0,
      add,
      insertAt,
      remove,
      reorder,
      reverse,
      undo,
      redo,
      clear,
      hydrate,
    }),
    [history, add, insertAt, remove, reorder, reverse, undo, redo, clear, hydrate],
  );
}
