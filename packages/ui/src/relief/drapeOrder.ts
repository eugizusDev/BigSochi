// MapLibre paints every run of flat layers (fills, lines, rasters) between two
// label layers into its own texture per terrain tile, and keeps 30 of them. Our
// routes sit above the labels, so a tilted view needs two or three runs, the
// cache overflows and the whole map is painted again on every camera step.
// While the ground is raised all flat layers go below the first label: one run,
// and the names stay readable over the trail.
import type maplibregl from 'maplibre-gl';

const DRAPED: ReadonlySet<string> = new Set([
  'background',
  'fill',
  'line',
  'raster',
  'hillshade',
  'color-relief',
]);

export type OrderedLayer = { readonly id: string; readonly type: string };
export type Sinking = { readonly ids: readonly string[]; readonly before: string };

/** Flat layers found above the first live one, and the layer they go below. */
export function sinkingLayers(order: readonly OrderedLayer[]): Sinking | null {
  const firstLive = order.findIndex(({ type }) => !DRAPED.has(type));
  const before = order[firstLive]?.id;
  if (before === undefined) return null;
  const ids = order.filter(({ type }, i) => i > firstLive && DRAPED.has(type)).map(({ id }) => id);
  return ids.length ? { ids, before } : null;
}

/** The remembered order with new layers slotted in where they were added. */
export function withNewLayers(known: readonly string[], order: readonly string[]): string[] {
  return order.reduceRight(
    (natural: string[], id, i) => {
      if (natural.includes(id)) return natural;
      const above = order[i + 1];
      const at = above === undefined ? natural.length : natural.indexOf(above);
      return [...natural.slice(0, at), id, ...natural.slice(at)];
    },
    [...known],
  );
}

/** Holds the single run, also for layers added later; returns the way back. */
export function keepOneDrape(map: maplibregl.Map): () => void {
  let natural: string[] = [];
  const sunk = new Set<string>();
  const sink = () => {
    const order = map.getLayersOrder();
    natural = withNewLayers(natural, order);
    const plan = sinkingLayers(
      order.flatMap((id) => {
        const layer = map.getLayer(id);
        return layer ? [{ id, type: layer.type }] : [];
      }),
    );
    for (const id of plan?.ids ?? []) {
      sunk.add(id);
      map.moveLayer(id, plan?.before);
    }
  };
  sink();
  map.on('styledata', sink);
  return () => {
    map.off('styledata', sink);
    // Topmost first: a layer returns under one that is already back.
    const present = natural.filter((id) => map.getLayer(id));
    present.forEach((_, i) => {
      const at = present.length - 1 - i;
      const id = present[at];
      if (id !== undefined && sunk.has(id)) map.moveLayer(id, present[at + 1]);
    });
  };
}
