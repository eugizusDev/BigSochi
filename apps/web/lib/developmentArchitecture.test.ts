import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { architectureFor } from './developmentArchitecture';
import { DEVELOPMENT_FACTS, factsFor, formatBuildings } from './developmentFacts';

const sourcePath = path.resolve(__dirname, '../../../data/developments.source.json');
const { developments } = JSON.parse(fs.readFileSync(sourcePath, 'utf-8')) as {
  readonly developments: readonly {
    readonly slug: string;
    readonly buildingsCount?: number;
    readonly floorsMax?: number;
  }[];
};

describe('development facts', () => {
  it('covers exactly the catalogue', () => {
    expect(Object.keys(DEVELOPMENT_FACTS).sort()).toEqual(developments.map((d) => d.slug).sort());
  });

  it.each(developments.map((d) => [d.slug, d] as const))('%s is sourced and consistent', (slug, dev) => {
    const facts = factsFor(slug)!;
    expect(facts.sources.every((s) => s.url.startsWith('https://') && s.label)).toBe(true);
    for (const range of [facts.buildings, facts.floors]) {
      if (range) expect(range[0]).toBeLessThanOrEqual(range[1]);
    }
    // A gap must be explained to the reader, never silently blank.
    if (!facts.buildings || !facts.floors) expect(facts.note).toBeTruthy();
    // The catalogue record must not contradict the checked figure.
    if (dev.buildingsCount && facts.buildings) expect(facts.buildings).toContain(dev.buildingsCount);
    if (dev.floorsMax && facts.floors) expect(facts.floors[1]).toBe(dev.floorsMax);
  });

  it('prints only confirmed parts', () => {
    expect(formatBuildings(factsFor('zhk-svetskiy-les')!)).toBe('7 корп., 11–20 эт.');
    expect(formatBuildings(factsFor('benefit-sky-breeze')!)).toBe('6 корп.');
    expect(formatBuildings(factsFor('alean-resort-montvert')!)).toBe('5–8 эт.');
  });
});

describe('schematic model', () => {
  it.each(developments.map((d) => [d.slug]))('%s follows the confirmed counts', (slug) => {
    const model = architectureFor(slug)!;
    const facts = factsFor(slug)!;
    if (facts.buildings) expect(model.buildingsCount).toBe(facts.buildings[1]);
    if (facts.floors) expect([model.floorsMin, model.floorsMax]).toEqual(facts.floors);
    expect(model.floorsMin).toBeGreaterThan(1);
    expect(model.tourStops).toHaveLength(4);
  });
});
