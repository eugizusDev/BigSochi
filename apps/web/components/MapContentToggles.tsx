'use client';

import { MAP_CONTENT_REGISTRY } from '@bigsochi/ui';

export type MapContentTogglesProps = {
  readonly activeIds: ReadonlySet<string>;
  readonly onToggle: (id: string) => void;
};

// Komoot's "Map content" dropdown, flattened into a chip row: with ten buckets a
// dropdown would hide the state, and which layers are on is exactly what the
// user needs to see at a glance.
export function MapContentToggles({ activeIds, onToggle }: MapContentTogglesProps) {
  return (
    <fieldset className="content-toggles">
      <legend className="content-toggles__legend">Что показывать</legend>
      <div className="content-toggles__chips">
        {MAP_CONTENT_REGISTRY.map((entry) => {
          const active = activeIds.has(entry.id);
          return (
            <button
              key={entry.id}
              type="button"
              aria-pressed={active}
              className={`chip chip--sm${active ? ' chip--active' : ''}`}
              onClick={() => onToggle(entry.id)}
            >
              {entry.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
