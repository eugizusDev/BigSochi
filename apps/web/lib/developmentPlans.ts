// Real footprints, storeys and relief, joined by scripts/build-development-plans.mjs
// from data/development-plans/*.json into one file per development.

import { modelLevelFor } from './developmentArchitecture';

export type PlanPoint = readonly [east: number, north: number];
export type FacadePattern =
  | 'balcony-bands'
  | 'loggia-grid'
  | 'curtain-wall'
  | 'vertical-fins'
  | 'punched-windows'
  | 'classical';

export type PlanSection = {
  readonly floors: number;
  readonly footprint: readonly PlanPoint[];
};

export type PlanBuilding = {
  readonly id: string;
  readonly kind: 'residential' | 'hotel' | 'parking' | 'villa' | 'podium';
  readonly sections: readonly PlanSection[];
};

export type PlanLine = {
  readonly kind: 'road' | 'river';
  readonly width: number;
  readonly points: readonly PlanPoint[];
};

export type PlanTerrain = {
  readonly half: number;
  readonly cells: number;
  // Metres above the origin, rows from north to south, columns from west to east.
  readonly heights: readonly number[];
  readonly seaLevel: number;
};

export type DevelopmentPlan = {
  readonly origin: { readonly lat: number; readonly lng: number };
  readonly reach: number;
  readonly buildings: readonly PlanBuilding[];
  readonly features: readonly { readonly kind: string; readonly footprint: readonly PlanPoint[] }[];
  readonly facade: {
    readonly base: string;
    readonly accent: string;
    readonly glass: string;
    readonly roof: 'flat' | 'pitched' | 'terraced';
    readonly roofColor: string;
    readonly pattern: FacadePattern;
  };
  readonly terrain: PlanTerrain;
  // OpenStreetMap neighbours, drawn plain so the development stands out.
  readonly surroundings: {
    readonly buildings: readonly PlanSection[];
    readonly lines: readonly PlanLine[];
  };
};

/** Null when no reliable footprints are known. */
export async function loadPlan(slug: string): Promise<DevelopmentPlan | null> {
  if (modelLevelFor(slug) === 'schematic') return null;
  const file = (await import(`./development-plans/${slug}.json`)) as { readonly default: DevelopmentPlan };
  return file.default;
}

/** Ground height above the origin at a point of the plan, bilinear. */
export function groundAt({ half, cells, heights }: PlanTerrain, east: number, north: number): number {
  const step = (half * 2) / cells;
  const clamp = (v: number) => Math.min(cells - 1e-6, Math.max(0, v));
  const col = clamp((east + half) / step);
  const row = clamp((half - north) / step);
  const [c, r] = [Math.floor(col), Math.floor(row)];
  const [u, v] = [col - c, row - r];
  const at = (rr: number, cc: number) => heights[rr * (cells + 1) + cc] ?? 0;
  return (
    (at(r, c) * (1 - u) + at(r, c + 1) * u) * (1 - v) +
    (at(r + 1, c) * (1 - u) + at(r + 1, c + 1) * u) * v
  );
}

/** Even-odd test. */
export function insideRing(ring: readonly PlanPoint[], x: number, y: number): boolean {
  let inside = false;
  ring.forEach(([ax, ay], i) => {
    const [bx, by] = ring[(i + ring.length - 1) % ring.length]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}
