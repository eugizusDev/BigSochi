'use client';

// Client boundary required: motion/react animations run in the browser.

import { motion } from 'motion/react';
import type { Poi } from '@bigsochi/domain';
import { PoiCard, listContainer, type LinkedRouteChip } from '@bigsochi/ui';

type Props = {
  readonly pois: readonly Poi[];
  // Optional per-POI hydrated linked routes. Absent = no routes chip row.
  // Map key is poi.id.
  readonly linkedRoutesByPoi?: ReadonlyMap<string, readonly LinkedRouteChip[]>;
};

// Standalone listing - no map to sync with. onHover/onSelect are intentionally
// omitted; the interaction model here is browse, not map-driven exploration.
export function PlacesList({ pois, linkedRoutesByPoi }: Props) {
  if (pois.length === 0) {
    return null;
  }

  return (
    <motion.ul
      className="places-list"
      role="list"
      variants={listContainer}
      initial="hidden"
      whileInView="visible"
      // 0.05 prevents the reveal from stalling on tall viewports.
      viewport={{ once: true, amount: 0.05 }}
    >
      {pois.map((poi) => (
        <li key={poi.id}>
          <PoiCard poi={poi} linkedRoutes={linkedRoutesByPoi?.get(poi.id)} />
        </li>
      ))}
    </motion.ul>
  );
}
