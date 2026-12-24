import { describe, expect, it } from 'vitest';
import { architectureFor, modelLevelFor } from './developmentArchitecture';
import { documentsFor, sourcesFor } from './developmentDocuments';
import { DEVELOPMENT_FACTS, factsFor } from './developmentFacts';
import { groundAt, insideRing, loadPlan, type DevelopmentPlan, type PlanPoint } from './developmentPlans';

const slugs = Object.keys(DEVELOPMENT_FACTS);
const plans: readonly (readonly [string, DevelopmentPlan])[] = (
  await Promise.all(slugs.map(async (slug) => [slug, await loadPlan(slug)] as const))
).flatMap(([slug, plan]) => (plan ? [[slug, plan] as const] : []));

function selfIntersects(ring: readonly PlanPoint[]): boolean {
  const side = (a: PlanPoint, b: PlanPoint, c: PlanPoint) =>
    Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  const edges = ring.map((p, i) => [p, ring[(i + 1) % ring.length]!] as const);
  return edges.some(([a, b], i) =>
    edges.some(([c, d], j) => {
      if (j <= i + 1 || (i === 0 && j === edges.length - 1)) return false;
      return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
    }),
  );
}

describe('model level', () => {
  it('matches the data behind it', () => {
    for (const slug of slugs) {
      const level = modelLevelFor(slug);
      expect(architectureFor(slug)!.level).toBe(level);
      // "By documents" is a promise: a document with a link must stand behind it.
      if (level === 'documented') expect(documentsFor(slug).length, slug).toBeGreaterThan(0);
    }
  });

  it('lists every source once', () => {
    for (const slug of slugs) {
      const urls = sourcesFor(slug).map((s) => s.url);
      expect(new Set(urls).size, slug).toBe(urls.length);
    }
  });

  it('links documents over https only', () => {
    for (const { label, url } of slugs.flatMap(documentsFor)) {
      expect(label).toBeTruthy();
      expect(url).toMatch(/^https:\/\//);
    }
  });
});

describe.each(plans)('plan of %s', (slug, plan) => {
  const sections = plan.buildings.flatMap((b) => b.sections);

  it('stands in Greater Sochi on complete relief', () => {
    expect(plan.origin.lat).toBeGreaterThan(43.3);
    expect(plan.origin.lat).toBeLessThan(44);
    expect(plan.origin.lng).toBeGreaterThan(39);
    expect(plan.origin.lng).toBeLessThan(40.5);
    expect(plan.terrain.heights).toHaveLength((plan.terrain.cells + 1) ** 2);
    expect(Math.abs(groundAt(plan.terrain, 0, 0))).toBeLessThan(8);
  });

  it('has sound footprints', () => {
    for (const { footprint } of sections) expect(selfIntersects(footprint)).toBe(false);
  });

  it('agrees with, or explains a difference from, the published storeys', () => {
    const published = factsFor(slug)!.floors;
    const homes = plan.buildings.filter((b) => b.kind !== 'parking' && b.kind !== 'podium');
    const highest = Math.max(...homes.flatMap((b) => b.sections.map((s) => s.floors)));
    if (published && highest !== published[1]) {
      // Allowed only for a model taken from the map, and the reader must be told.
      expect(modelLevelFor(slug)).toBe('siteplan');
      expect(factsFor(slug)!.note).toMatch(/модел/i);
    }
  });
});

describe('plan geometry', () => {
  const terrain = { half: 10, cells: 1, seaLevel: -50, heights: [4, 4, 0, 0] };

  it('reads the relief north up', () => {
    expect(groundAt(terrain, 0, 10)).toBeCloseTo(4);
    expect(groundAt(terrain, 0, -10)).toBeCloseTo(0);
    expect(groundAt(terrain, 5, 0)).toBeCloseTo(2);
  });

  it('knows inside from outside', () => {
    const ring: readonly PlanPoint[] = [[0, 0], [4, 0], [4, 4], [0, 4]];
    expect(insideRing(ring, 2, 2)).toBe(true);
    expect(insideRing(ring, 5, 2)).toBe(false);
  });
});
