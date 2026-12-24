import { cumulativeDistances, pointAtProgress, type ComputedRoute } from '@bigsochi/domain';
import maplibregl from 'maplibre-gl';
import type { MotionValue } from 'motion/react';
import { createTelemetryBadge } from './mapTelemetryBadge';

type Track = ComputedRoute['geometry'];

export type PlaybackTelemetry = {
  readonly distanceM: number;
  readonly heights: readonly [position: number, metres: number][];
};

const HEIGHT_SCALE = 1_000_000;

function sampleHeightAt(
  heights: readonly [number, number][],
  progress: number,
): number | undefined {
  if (heights.length === 0) return undefined;
  const at = progress * HEIGHT_SCALE;
  let low = 0;
  let high = heights.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((heights[mid] as [number, number])[0] < at) low = mid + 1;
    else high = mid;
  }
  const end = heights[low];
  const start = heights[low - 1];
  if (!start || !end || start[0] === end[0]) return end?.[1];
  const ratio = Math.min(1, Math.max(0, (at - start[0]) / (end[0] - start[0])));
  return start[1] + ratio * (end[1] - start[1]);
}

// Project once per camera position. Ground distance and screen distance are
// different, especially with a pitched camera. Match them at every vertex so
// the ink ends under the marker even on switchbacks and out-and-back trails.
function projectTrack(map: maplibregl.Map, track: Track, path: SVGPathElement) {
  const lengths: number[] = [];
  let last: maplibregl.Point | undefined;
  let length = 0;
  const commands = track.coordinates.map(([lng, lat]) => {
    const point = map.project([lng, lat]);
    if (last) length += last.dist(point);
    lengths.push(length);
    last = point;
    return `${lengths.length === 1 ? 'M' : 'L'}${point.x.toFixed(2)} ${point.y.toFixed(2)}`;
  });
  path.setAttribute('d', commands.join(''));
  return lengths;
}

function inkLength(ground: readonly number[], pixels: readonly number[], at: number) {
  let left = 0,
    right = ground.length - 1;
  while (left < right) {
    const mid = (left + right) >> 1;
    if (ground[mid]! < at) left = mid + 1;
    else right = mid;
  }
  if (!left) return 0;
  const start = ground[left - 1]!;
  const fraction = (at - start) / (ground[left]! - start || 1);
  return pixels[left - 1]! + fraction * (pixels[left]! - pixels[left - 1]!);
}

// A 14px badge radius plus the 18px cursor halo. Leave a small dead band
// so the letters don't blink when scrubbing a switchback or zooming in.
function clearCursorSpace(map: maplibregl.Map, markers: readonly maplibregl.Marker[]) {
  const badges = markers.map((marker) => ({ marker, faded: false }));
  return (position: maplibregl.LngLatLike | null) => {
    const center = position && map.project(position);
    for (const badge of badges) {
      const faded =
        center !== null &&
        center.dist(map.project(badge.marker.getLngLat())) < (badge.faded ? 38 : 32);
      if (faded === badge.faded) continue;
      badge.faded = faded;
      badge.marker.setOpacity(faded ? 0 : 1);
    }
  };
}

// Keep playback off the WebGL render loop. The original, clickable MapLibre
// line stays in place, and the badges only change at a proximity boundary.
export function trackPlayback(
  map: maplibregl.Map,
  track: Track,
  cursor: MotionValue<number | null>,
  stops: readonly maplibregl.Marker[],
  telemetry?: PlaybackTelemetry,
) {
  const metrics = cumulativeDistances(track);
  const clearSpace = clearCursorSpace(map, stops);
  const badge = createTelemetryBadge('rb-cursor');
  const marker = new maplibregl.Marker({ element: badge.root, subpixelPositioning: true });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('rb-trace');
  svg.append(line);
  let pixels: number[] | undefined;
  const draw = (progress: number | null) => {
    if (progress === null || progress === 0 || map.isMoving()) {
      svg.remove();
      return;
    }
    pixels ??= projectTrack(map, track, line);
    const covered = inkLength(metrics.distances, pixels, progress * metrics.totalM);
    line.setAttribute('stroke-dasharray', `${covered} ${pixels.at(-1) ?? 0}`);
    if (!svg.isConnected) map.getCanvas().after(svg);
  };
  const move = (progress: number | null) => {
    draw(progress);
    const position = progress === null ? null : pointAtProgress(track, progress, metrics);
    clearSpace(position);
    if (!position || progress === null) return void marker.remove();
    const totalM = telemetry?.distanceM ?? metrics.totalM;
    const elevationM = telemetry ? sampleHeightAt(telemetry.heights, progress) : undefined;
    badge.update({ distanceM: progress * totalM, elevationM });
    marker.setLngLat(position);
    if (!badge.root.isConnected) marker.addTo(map);
  };
  const followCamera = () => {
    if (badge.root.isConnected) clearSpace(marker.getLngLat());
  };
  const suspend = () => {
    pixels = undefined;
    svg.remove();
  };
  const refit = () => {
    pixels = undefined;
    draw(cursor.get());
  };
  map.on('movestart', suspend);
  map.on('move', followCamera);
  map.on('moveend', refit);
  move(cursor.get());
  const unsubscribe = cursor.on('change', move);
  return () => {
    unsubscribe();
    map.off('movestart', suspend);
    map.off('move', followCamera);
    map.off('moveend', refit);
    marker.remove();
    svg.remove();
  };
}
