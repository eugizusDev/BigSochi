import { pgTable, uuid, integer, primaryKey } from 'drizzle-orm/pg-core';
import { route } from './route';
import { poi } from './poi';

// Ordered POIs that make up a route.
export const routePoi = pgTable(
  'route_poi',
  {
    routeId: uuid('route_id')
      .notNull()
      .references(() => route.id, { onDelete: 'cascade' }),
    poiId: uuid('poi_id')
      .notNull()
      .references(() => poi.id, { onDelete: 'cascade' }),
    ord: integer('ord').notNull(),
  },
  (t) => [primaryKey({ columns: [t.routeId, t.poiId] })],
);
