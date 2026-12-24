'use client';

import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type maplibregl from 'maplibre-gl';
import type { BasemapId } from '@bigsochi/domain';
import { demArchive } from './demProtocol';
import { cornersOf, createGridReader, shadePicture, viewTiles, type GridReader } from './shadeGrid';
import { sunAt } from './sun';
import {
  aimHillshade,
  hideShade,
  NIGHT,
  NIGHT_CORNERS,
  showShade,
  visibleBox,
  type Corners,
} from './sunScene';

/** A day (`YYYY-MM-DD`) and an hour of Moscow time, 15.25 for 15:15. */
export type SunMoment = { readonly day: string; readonly hour: number };
export type SunState = 'ready' | 'failed';

/** Shortest and longest rest between two shadow pictures while the slider moves. */
const REST_MS = { least: 60, most: 300 } as const;

type Options = {
  readonly mapRef: RefObject<maplibregl.Map | null>;
  readonly whenReady: (map: maplibregl.Map, run: () => void) => () => void;
  readonly basemap: BasemapId;
  readonly sun: SunMoment | null;
  readonly onSunState?: (state: SunState) => void;
};

/** Keeps the shadows of the relief on the map. Returns `restore`, as useRelief does. */
export function useSunShade({
  mapRef,
  whenReady,
  basemap,
  sun: moment,
  onSunState,
}: Options): (map: maplibregl.Map, basemap: BasemapId) => void {
  const latest = useRef({ moment, basemap, onSunState });
  latest.current = { moment, basemap, onSunState };
  const run = useRef(0);
  const shown = useRef('');
  const grids = useRef<GridReader | null>(null);
  const restUntil = useRef(0);

  const draw = useCallback(
    (map: maplibregl.Map, on: BasemapId) => {
      const { moment: at } = latest.current;
      const mine = ++run.current;
      if (!at) return;
      const started = performance.now();
      restUntil.current = started + REST_MS.least;
      const { lng, lat } = map.getCenter();
      const sun = sunAt(at.day, at.hour, { lng, lat });
      const box = visibleBox(map);
      if (!box) {
        shown.current = '';
        hideShade(map);
        latest.current.onSunState?.('ready');
        return;
      }
      const range = viewTiles(box, map.getZoom());
      // A small drag stays on the same tiles: nothing to compute again.
      const key = [
        on,
        at.day,
        at.hour,
        range.z,
        range.west,
        range.north,
        range.east,
        range.south,
      ].join();
      if (key === shown.current) return;
      // The style may be replaced, or the time moved on, while heights load.
      const wanted = () => mine === run.current && latest.current.basemap === on;
      const present = (picture: Parameters<typeof showShade>[2], corners: Corners) => {
        showShade(map, on, picture, corners);
        aimHillshade(map, sun);
        shown.current = key;
        // A phone needs longer for a picture, so it gets a longer rest after one.
        const now = performance.now();
        restUntil.current = now + Math.min(REST_MS.most, 2 * (now - started));
        latest.current.onSunState?.('ready');
      };
      if (sun.elevation <= 0) return present(NIGHT, NIGHT_CORNERS);
      grids.current ??= createGridReader(demArchive());
      shadePicture(grids.current, range, sun, wanted)
        .then((picture) => {
          if (!picture) return;
          const [nw, ne, se, sw] = cornersOf(range);
          whenReady(map, () => {
            if (!wanted()) return;
            present(picture, [
              [nw.lng, nw.lat],
              [ne.lng, ne.lat],
              [se.lng, se.lat],
              [sw.lng, sw.lat],
            ]);
          });
        })
        .catch((error: unknown) => {
          if (!wanted()) return;
          console.error('[relief] shadows unavailable:', error);
          // An old shadow under a new time would be a lie.
          shown.current = '';
          whenReady(map, () => hideShade(map));
          latest.current.onSunState?.('failed');
        });
    },
    [whenReady],
  );

  const on = moment !== null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !on) return;
    const redraw = () => {
      whenReady(map, () => draw(map, latest.current.basemap));
    };
    map.on('moveend', redraw);
    return () => {
      map.off('moveend', redraw);
      run.current++;
      shown.current = '';
      grids.current = null;
      whenReady(map, () => {
        if (latest.current.moment) return;
        hideShade(map);
        aimHillshade(map, null);
      });
    };
  }, [on, mapRef, whenReady, draw]);

  const day = moment?.day;
  const hour = moment?.hour;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || day === undefined || hour === undefined) return;
    // The slider moves every frame; the ground may follow a little slower, so
    // that the thumb never waits for it.
    const wait = Math.max(0, restUntil.current - performance.now());
    let cancel = () => {};
    const timer = window.setTimeout(() => {
      cancel = whenReady(map, () => draw(map, latest.current.basemap));
    }, wait);
    return () => {
      window.clearTimeout(timer);
      cancel();
    };
  }, [day, hour, mapRef, whenReady, draw]);

  return useCallback(
    (map: maplibregl.Map, now: BasemapId) => {
      shown.current = '';
      draw(map, now);
    },
    [draw],
  );
}
