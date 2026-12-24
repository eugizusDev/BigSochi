import type maplibregl from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { keepOneDrape, sinkingLayers, withNewLayers, type OrderedLayer } from './drapeOrder';

const STYLE: readonly OrderedLayer[] = [
  { id: 'land', type: 'fill' },
  { id: 'road', type: 'line' },
  { id: 'road-label', type: 'symbol' },
  { id: 'poi', type: 'circle' },
  { id: 'route-casing', type: 'line' },
  { id: 'route-line', type: 'line' },
  { id: 'route-arrow', type: 'symbol' },
  { id: 'overview', type: 'line' },
];

// The three calls the module makes, over a plain list.
function fakeMap(initial: readonly OrderedLayer[]) {
  let layers = [...initial];
  const listeners = new Set<() => void>();
  const map = {
    getLayersOrder: () => layers.map(({ id }) => id),
    getLayer: (id: string) => layers.find((layer) => layer.id === id),
    moveLayer(id: string, before?: string) {
      const moved = layers.filter((layer) => layer.id === id);
      const rest = layers.filter((layer) => layer.id !== id);
      const at =
        before === undefined ? rest.length : rest.findIndex((layer) => layer.id === before);
      layers = [...rest.slice(0, at), ...moved, ...rest.slice(at)];
    },
    on: (_event: string, run: () => void) => void listeners.add(run),
    off: (_event: string, run: () => void) => void listeners.delete(run),
  };
  return {
    map: map as unknown as maplibregl.Map,
    order: () => layers.map(({ id }) => id),
    add(layer: OrderedLayer) {
      layers = [...layers, layer];
      for (const run of [...listeners]) run();
    },
  };
}

describe('sinkingLayers', () => {
  it('finds the flat layers above the first label', () => {
    expect(sinkingLayers(STYLE)).toEqual({
      ids: ['route-casing', 'route-line', 'overview'],
      before: 'road-label',
    });
  });

  it('has nothing to move in a style without labels or already in one run', () => {
    expect(sinkingLayers(STYLE.slice(0, 2))).toBeNull();
    expect(sinkingLayers(STYLE.slice(0, 4))).toBeNull();
  });
});

describe('withNewLayers', () => {
  it('slots new layers in where they were added, on top or in between', () => {
    expect(withNewLayers(['a', 'b'], ['a', 'x', 'b', 'y', 'z'])).toEqual(['a', 'x', 'b', 'y', 'z']);
  });

  it('keeps the remembered order when the map holds another', () => {
    expect(withNewLayers(['a', 'label', 'line'], ['a', 'line', 'label', 'new'])).toEqual([
      'a',
      'label',
      'line',
      'new',
    ]);
  });
});

describe('keepOneDrape', () => {
  it('keeps the flat layers in their own order below the labels', () => {
    const { map, order } = fakeMap(STYLE);
    keepOneDrape(map);
    expect(order()).toEqual([
      'land',
      'road',
      'route-casing',
      'route-line',
      'overview',
      'road-label',
      'poi',
      'route-arrow',
    ]);
  });

  it('sinks layers added while the ground is raised', () => {
    const { map, order, add } = fakeMap(STYLE);
    keepOneDrape(map);
    add({ id: 'section', type: 'line' });
    expect(order().indexOf('section')).toBe(order().indexOf('road-label') - 1);
  });

  it('puts every layer back when the ground is level again', () => {
    const { map, order, add } = fakeMap(STYLE);
    const restore = keepOneDrape(map);
    add({ id: 'section', type: 'line' });
    restore();
    expect(order()).toEqual([...STYLE.map(({ id }) => id), 'section']);
  });
});
