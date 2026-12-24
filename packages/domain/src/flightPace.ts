// How long an eagle's preview of a route lasts. Shared by the player, which
// moves the cursor, and by the map, which turns that motion into a camera.
const BASE_S = 16;
const PER_KM_S = 0.8;
const MIN_S = 18;
const MAX_S = 46;

export function flightPreviewSeconds(distanceM: number): number {
  return Math.min(MAX_S, Math.max(MIN_S, BASE_S + (distanceM / 1000) * PER_KM_S));
}
