import { customType } from 'drizzle-orm/pg-core';

// PostGIS geometry columns. The app-side value is treated as GeoJSON text; the
// actual ST_ conversions live in src/geo.ts. These customTypes exist so the
// Drizzle table shape matches the real (hand-migrated) schema.
export const geometryPoint = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'geometry(Point, 4326)';
  },
});

export const geometryLineString = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'geometry(LineString, 4326)';
  },
});
