'use client';

import { useReducedMotion } from 'motion/react';
import { Reorder } from 'motion/react';
import type { Waypoint } from '@bigsochi/domain';

// Badge letter for waypoint index: 0->A, 1->B, ... 25->Z, 26->AA, ...
function badgeLetter(index: number): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (index < 26) {
    return letters[index] ?? String(index + 1);
  }
  return String(index + 1);
}

export type WaypointListProps = {
  readonly waypoints: readonly Waypoint[];
  // Called with the new ordering of waypoint ids after a drag-and-drop reorder.
  readonly onReorder: (nextOrder: string[]) => void;
  readonly onRemove: (id: string) => void;
  // Reverse swaps first and last waypoints (A <-> last).
  readonly onReverse: () => void;
  // Disable the reverse button when there are fewer than 2 waypoints.
  readonly canReverse: boolean;
};

type StaticRowProps = {
  readonly waypoint: Waypoint;
  readonly index: number;
  readonly total: number;
  readonly onMoveUp: (id: string) => void;
  readonly onMoveDown: (id: string) => void;
  readonly onRemove: (id: string) => void;
};

// Keyboard-accessible row used when prefers-reduced-motion is on.
// Up/down buttons replace drag interaction.
function StaticRow({ waypoint, index, total, onMoveUp, onMoveDown, onRemove }: StaticRowProps) {
  return (
    <li className="wp-row" data-testid={`wp-row-${waypoint.id}`}>
      <span className="wp-badge" aria-label={`Waypoint ${badgeLetter(index)}`}>
        {badgeLetter(index)}
      </span>
      {/* See DragRow: an unnamed stop shows coordinates only. */}
      {waypoint.label !== null && <span className="wp-label">{waypoint.label}</span>}
      <span className="wp-coords">
        {waypoint.point.lat.toFixed(4)}, {waypoint.point.lng.toFixed(4)}
      </span>
      <div className="wp-reorder-btns" role="group" aria-label="Reorder waypoint">
        <button
          type="button"
          className="wp-btn wp-btn--icon"
          onClick={() => onMoveUp(waypoint.id)}
          disabled={index === 0}
          aria-label="Move up"
        >
          &#x25B2;
        </button>
        <button
          type="button"
          className="wp-btn wp-btn--icon"
          onClick={() => onMoveDown(waypoint.id)}
          disabled={index === total - 1}
          aria-label="Move down"
        >
          &#x25BC;
        </button>
      </div>
      <button
        type="button"
        className="wp-btn wp-btn--remove"
        onClick={() => onRemove(waypoint.id)}
        aria-label={`Remove waypoint ${badgeLetter(index)}`}
      >
        &#x2715;
      </button>
    </li>
  );
}

type DragRowProps = {
  readonly waypoint: Waypoint;
  readonly index: number;
  readonly total: number;
  readonly onMoveUp: (id: string) => void;
  readonly onMoveDown: (id: string) => void;
  readonly onRemove: (id: string) => void;
};

// Draggable row used when reduced motion is NOT preferred.
function DragRow({ waypoint, index, total, onMoveUp, onMoveDown, onRemove }: DragRowProps) {
  return (
    <Reorder.Item
      key={waypoint.id}
      value={waypoint}
      className="wp-row wp-row--draggable"
      data-testid={`wp-row-${waypoint.id}`}
      // Suppress the default spring animation since we apply CSS transitions.
      transition={{ duration: 0.15, ease: 'easeOut' }}
    >
      {/* Decoration only. A drag handle cannot be operated by keyboard, so the
          accessible way to reorder is the up/down buttons below - which are
          present in BOTH paths rather than only the reduced-motion one. */}
      <span className="wp-drag-handle" aria-hidden="true">
        &#x2261;
      </span>
      <span className="wp-badge" aria-label={`Waypoint ${badgeLetter(index)}`}>
        {badgeLetter(index)}
      </span>
      {/* Unnamed stops show only coordinates: repeating the badge letter as the
          label was pure noise next to the badge itself. */}
      {waypoint.label !== null && <span className="wp-label">{waypoint.label}</span>}
      <span className="wp-coords">
        {waypoint.point.lat.toFixed(4)}, {waypoint.point.lng.toFixed(4)}
      </span>
      <div className="wp-reorder-btns">
        <button
          type="button"
          className="wp-btn wp-btn--icon"
          onClick={() => onMoveUp(waypoint.id)}
          disabled={index === 0}
          aria-label={`Move waypoint ${badgeLetter(index)} up`}
        >
          &#x25B2;
        </button>
        <button
          type="button"
          className="wp-btn wp-btn--icon"
          onClick={() => onMoveDown(waypoint.id)}
          disabled={index === total - 1}
          aria-label={`Move waypoint ${badgeLetter(index)} down`}
        >
          &#x25BC;
        </button>
      </div>
      <button
        type="button"
        className="wp-btn wp-btn--remove"
        onClick={() => onRemove(waypoint.id)}
        aria-label={`Remove waypoint ${badgeLetter(index)}`}
      >
        &#x2715;
      </button>
    </Reorder.Item>
  );
}

export function WaypointList({
  waypoints,
  onReorder,
  onRemove,
  onReverse,
  canReverse,
}: WaypointListProps) {
  const prefersReduced = useReducedMotion();

  // Convert Waypoint[] to id[] for the onReorder callback.
  const handleReorder = (next: Waypoint[]) => {
    onReorder(next.map((w) => w.id));
  };

  // Produce a mutable copy so we can splice and re-emit ids.
  const moveUp = (id: string) => {
    const next = [...waypoints];
    const idx = next.findIndex((w) => w.id === id);
    if (idx <= 0) return;
    const tmp = next[idx - 1];
    if (!tmp) return;
    next[idx - 1] = next[idx] as Waypoint;
    next[idx] = tmp;
    onReorder(next.map((w) => w.id));
  };

  const moveDown = (id: string) => {
    const next = [...waypoints];
    const idx = next.findIndex((w) => w.id === id);
    if (idx < 0 || idx >= next.length - 1) return;
    const tmp = next[idx + 1];
    if (!tmp) return;
    next[idx + 1] = next[idx] as Waypoint;
    next[idx] = tmp;
    onReorder(next.map((w) => w.id));
  };

  // Immutable copy to pass into Reorder.Group (motion needs the same reference
  // type it uses internally; spread produces a new array without cloning items).
  const mutableWaypoints = waypoints as Waypoint[];

  return (
    <div className="wp-container">
      <div className="wp-toolbar">
        <button
          type="button"
          className="wp-btn wp-btn--reverse"
          onClick={onReverse}
          disabled={!canReverse}
          aria-label="Reverse route direction"
          title="Reverse direction"
        >
          {/* Simple bidirectional arrow using ASCII entities */}
          &#x21C5; Reverse
        </button>
      </div>

      {prefersReduced ? (
        // Reduced-motion: plain ordered list with keyboard-accessible up/down buttons.
        <ol className="wp-list" aria-label="Route waypoints">
          {waypoints.map((wp, i) => (
            <StaticRow
              key={wp.id}
              waypoint={wp}
              index={i}
              total={waypoints.length}
              onMoveUp={moveUp}
              onMoveDown={moveDown}
              onRemove={onRemove}
            />
          ))}
        </ol>
      ) : (
        // Standard: drag-and-drop with motion/react Reorder.
        <Reorder.Group
          as="ol"
          axis="y"
          values={mutableWaypoints}
          onReorder={handleReorder}
          className="wp-list"
          aria-label="Route waypoints (drag to reorder)"
        >
          {waypoints.map((wp, i) => (
            <DragRow
              key={wp.id}
              waypoint={wp}
              index={i}
              total={waypoints.length}
              onMoveUp={moveUp}
              onMoveDown={moveDown}
              onRemove={onRemove}
            />
          ))}
        </Reorder.Group>
      )}
    </div>
  );
}
