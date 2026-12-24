'use client';

import { useCallback, useEffect, useRef, type RefObject } from 'react';
import maplibregl from 'maplibre-gl';
import type { BasemapId, LngLat } from '@bigsochi/domain';
import { keepOneDrape } from './drapeOrder';
import {
  drawSectionLine,
  flattenTerrain,
  hideContours,
  raiseTerrain,
  sectionAcrossView,
  showContours,
} from './reliefScene';
import type { SectionEnds } from './section';
import { useSunShade, type SunMoment, type SunState } from './useSunShade';

export type ReliefView = {
  readonly tilt: boolean;
  readonly contours: boolean;
  /** The section tool is open; `cut` stays null until the map proposes a line. */
  readonly section: boolean;
  readonly cut: SectionEnds | null;
  /** Point under the chart cursor, mirrored on the map. */
  readonly cursor: LngLat | null;
  /** The time whose shadows lie on the ground, or null without the sun tool. */
  readonly sun: SunMoment | null;
};

export const NO_RELIEF: ReliefView = {
  tilt: false,
  contours: false,
  section: false,
  cut: null,
  cursor: null,
  sun: null,
};

type Options = {
  readonly mapRef: RefObject<maplibregl.Map | null>;
  readonly whenReady: (map: maplibregl.Map, run: () => void) => () => void;
  readonly isReady: () => boolean;
  readonly scaleBar: RefObject<maplibregl.ScaleControl | null>;
  readonly basemap: BasemapId;
  readonly relief: ReliefView;
  readonly padding: number | maplibregl.PaddingOptions;
  readonly onCutChange?: (cut: SectionEnds) => void;
  readonly onSunState?: (state: SunState) => void;
};

const NUDGE_PX = 12;
const NUDGE: Record<string, readonly [number, number]> = {
  ArrowLeft: [-NUDGE_PX, 0],
  ArrowRight: [NUDGE_PX, 0],
  ArrowUp: [0, -NUDGE_PX],
  ArrowDown: [0, NUDGE_PX],
};

function makePin(name: 'A' | 'B'): HTMLButtonElement {
  const pin = document.createElement('button');
  pin.type = 'button';
  pin.className = 'cut-pin';
  pin.textContent = name;
  pin.setAttribute('aria-label', `Точка ${name} среза. Стрелки двигают её по карте`);
  // A tap on the pin must not also count as a tap on the map underneath.
  pin.addEventListener('click', (event) => event.stopPropagation());
  return pin;
}

/**
 * Drives 3D terrain, contour lines and the section line. Returns `restore`,
 * which puts them back after a basemap switch has replaced the whole style.
 */
export function useRelief({
  mapRef,
  whenReady,
  isReady,
  scaleBar,
  basemap,
  relief: asked,
  padding,
  onCutChange,
  onSunState,
}: Options): (map: maplibregl.Map, basemap: BasemapId) => void {
  // The topographic basemap has contours in print; a second set would only blur them.
  const relief = { ...asked, contours: asked.contours && basemap !== 'terrain' };
  const latest = useRef({ relief, basemap, padding, onCutChange });
  latest.current = { relief, basemap, padding, onCutChange };
  const raised = useRef(false);
  const compass = useRef<maplibregl.NavigationControl | null>(null);
  const restoreOrder = useRef<(() => void) | null>(null);
  const { tilt, contours, section, cut, cursor } = relief;
  const restoreShade = useSunShade({ mapRef, whenReady, basemap, sun: relief.sun, onSunState });

  useEffect(() => {
    const map = mapRef.current;
    if (!map || tilt === raised.current) return;
    // Opened from a link: start tilted instead of competing with the route fit.
    const animate = isReady();
    return whenReady(map, () => {
      raised.current = tilt;
      if (tilt) {
        // Switched back on during the descent: end it, or it levels the camera.
        if (animate) map.stop();
        raiseTerrain(map, latest.current.basemap, animate);
        restoreOrder.current = keepOneDrape(map);
        // One bar cannot be true for a whole perspective view. Over terrain it
        // also reads the depth buffer back on every camera step: 30 ms a frame.
        if (scaleBar.current && map.hasControl(scaleBar.current))
          map.removeControl(scaleBar.current);
        compass.current = new maplibregl.NavigationControl({
          showZoom: false,
          visualizePitch: true,
        });
        map.addControl(compass.current, 'top-right');
      } else {
        restoreOrder.current?.();
        restoreOrder.current = null;
        flattenTerrain(map, () => !latest.current.relief.tilt);
        if (scaleBar.current && !map.hasControl(scaleBar.current))
          map.addControl(scaleBar.current, 'bottom-left');
        if (compass.current) map.removeControl(compass.current);
        compass.current = null;
      }
    });
  }, [tilt, mapRef, whenReady, isReady, scaleBar]);

  const addContours = useCallback((map: maplibregl.Map, on: BasemapId) => {
    showContours(
      map,
      on,
      () => latest.current.relief.contours && latest.current.basemap === on,
    ).catch((error: unknown) => console.error('[relief] contours unavailable:', error));
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    return whenReady(map, () => {
      if (contours) addContours(map, latest.current.basemap);
      else hideContours(map);
    });
  }, [contours, mapRef, whenReady, addContours]);

  // Propose a line as soon as the tool opens, so there is a result to drag
  // rather than an instruction to read.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !section || cut) return;
    return whenReady(map, () =>
      latest.current.onCutChange?.(sectionAcrossView(map, latest.current.padding)),
    );
  }, [section, cut, mapRef, whenReady]);

  const pins = useRef<{ a: maplibregl.Marker; b: maplibregl.Marker } | null>(null);
  const hasCut = cut !== null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !hasCut) return;
    let frame = 0;
    const read = (): SectionEnds | null => {
      const current = pins.current;
      if (!current) return null;
      const a = current.a.getLngLat();
      const b = current.b.getLngLat();
      return { a: { lng: a.lng, lat: a.lat }, b: { lng: b.lng, lat: b.lat } };
    };
    const report = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const ends = read();
        if (ends) latest.current.onCutChange?.(ends);
      });
    };
    const place = (name: 'A' | 'B') => {
      const element = makePin(name);
      const end = latest.current.relief.cut?.[name === 'A' ? 'a' : 'b'] ?? { lng: 0, lat: 0 };
      const marker = new maplibregl.Marker({ element, draggable: true }).setLngLat(end).addTo(map);
      marker.on('drag', report);
      marker.on('dragend', report);
      element.addEventListener('keydown', (event) => {
        const step = NUDGE[event.key];
        if (!step) return;
        event.preventDefault();
        event.stopPropagation();
        const by = event.shiftKey ? 5 : 1;
        const at = map.project(marker.getLngLat());
        marker.setLngLat(map.unproject([at.x + step[0] * by, at.y + step[1] * by]));
        report();
      });
      return marker;
    };
    pins.current = { a: place('A'), b: place('B') };
    return () => {
      cancelAnimationFrame(frame);
      pins.current?.a.remove();
      pins.current?.b.remove();
      pins.current = null;
    };
  }, [hasCut, mapRef]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (cut) {
      pins.current?.a.setLngLat(cut.a);
      pins.current?.b.setLngLat(cut.b);
    }
    return whenReady(map, () => drawSectionLine(map, cut, latest.current.basemap));
  }, [cut, mapRef, whenReady]);

  const dot = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !cursor) {
      dot.current?.remove();
      dot.current = null;
      return;
    }
    if (!dot.current) {
      const element = document.createElement('div');
      element.className = 'cut-cursor';
      dot.current = new maplibregl.Marker({ element, subpixelPositioning: true })
        .setLngLat(cursor)
        .addTo(map);
    } else dot.current.setLngLat(cursor);
  }, [cursor, mapRef]);

  return useCallback(
    (map: maplibregl.Map, on: BasemapId) => {
      const { relief: view } = latest.current;
      if (view.tilt) raiseTerrain(map, on, false);
      if (view.sun) restoreShade(map, on);
      if (view.contours) addContours(map, on);
      if (view.cut) drawSectionLine(map, view.cut, on);
    },
    [addContours, restoreShade],
  );
}
