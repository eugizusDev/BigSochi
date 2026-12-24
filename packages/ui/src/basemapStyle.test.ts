import { describe, expect, it } from 'vitest';
import { BASEMAPS } from '@bigsochi/domain';
import { buildBasemapStyle } from './basemapStyle';

const TILES_URL = 'http://localhost:8080/sochi.pmtiles';

describe('buildBasemapStyle', () => {
  it('builds a valid v8 style for every registered basemap id', () => {
    for (const meta of BASEMAPS) {
      const style = buildBasemapStyle(TILES_URL, meta.id);
      expect(style.version).toBe(8);
      expect(style.layers.length).toBeGreaterThan(0);
      expect(style.glyphs).toBe('http://localhost:8080/fonts/{fontstack}/{range}.pbf');
    }
  });

  it('configures dark relief hillshade and selective green landuse in hud mode', () => {
    const hud = buildBasemapStyle(TILES_URL, 'hud');
    const bg = hud.layers.find((l) => l.id === 'background');
    const hillshade = hud.layers.find((l) => l.id === 'hillshade');
    const landuse = hud.layers.find((l) => l.id === 'landuse');

    expect(bg?.type).toBe('background');
    expect(hillshade?.type).toBe('hillshade');
    expect(landuse?.type).toBe('fill');
    expect(hud.sources.dem).toBeDefined();
    expect(hud.sources.bigsochi).toBeDefined();
  });
});
