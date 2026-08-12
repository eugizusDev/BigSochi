import { SOCHI_BOUNDS } from '@bigsochi/domain';

// Geographic <-> scene-space projection for the 3D hero.
//
// The whole scene is built on ONE convention, stated once here so no consumer
// has to re-derive it:
//
//   * The terrain plane has its -90deg X rotation BAKED INTO THE VERTEX DATA
//     (geometry.rotateX), not applied as an object transform. That means local
//     space and world space agree: the material displaces `positionLocal.y` and
//     that is straightforwardly "up". Baking also leaves the UVs untouched, so
//     heightmap sampling needs no coordinate gymnastics.
//   * Axes: +X = east, +Y = up, -Z = north. Baking the rotation maps the plane's
//     original +Y (which pointed "up the page") onto -Z, so a UV v of 1 is the
//     northern edge of the bbox. The heightmap is stored in the same order.
//   * The scene is centred on the bbox centre, so the origin is the middle of
//     Greater Sochi and the camera can orbit around 0,0,0.
//
// One scene unit = 10 km. Chosen so the whole region is ~12 units wide: small
// enough that default near/far planes and light ranges behave, large enough that
// terrain height (~0.1-1 unit) never collapses into floating-point noise.

export const SCENE_UNITS_PER_KM = 0.1;

// Metres per degree at this latitude. Latitude is near-constant (a degree of
// latitude is ~111.13 km everywhere); longitude shrinks by cos(lat), and at
// Sochi's ~43.7N that is a 28% compression. Ignoring it would stretch the region
// east-west by a third and put every peak in the wrong place relative to the
// coast - the one thing a map-derived visual cannot get wrong.
const M_PER_DEG_LAT = 111_132;
const M_PER_DEG_LNG_AT_EQUATOR = 111_320;

const centreLat = (SOCHI_BOUNDS.minLat + SOCHI_BOUNDS.maxLat) / 2;
const centreLng = (SOCHI_BOUNDS.minLng + SOCHI_BOUNDS.maxLng) / 2;

const mPerDegLng = M_PER_DEG_LNG_AT_EQUATOR * Math.cos((centreLat * Math.PI) / 180);

const spanLng = SOCHI_BOUNDS.maxLng - SOCHI_BOUNDS.minLng;
const spanLat = SOCHI_BOUNDS.maxLat - SOCHI_BOUNDS.minLat;

/** Real-world extent of the region, in kilometres. ~121 km x ~89 km. */
export const REGION_WIDTH_KM = (spanLng * mPerDegLng) / 1000;
export const REGION_DEPTH_KM = (spanLat * M_PER_DEG_LAT) / 1000;

/** Terrain plane size in scene units. Aspect ratio is true to the ground. */
export const TERRAIN_WIDTH = REGION_WIDTH_KM * SCENE_UNITS_PER_KM;
export const TERRAIN_DEPTH = REGION_DEPTH_KM * SCENE_UNITS_PER_KM;

// Real relief here is ~3.25 km of height over ~121 km of width - a 2.7% slope
// that renders as a flat sheet. Every terrain visualisation exaggerates; the
// question is how much before it stops being the truth. 3x keeps the ORDER of
// peaks and valleys exact and only scales the axis, so Chugush still towers over
// Krasnaya Polyana by the correct ratio. Beyond ~4x the coastal shelf starts to
// read as a cliff, which would be a lie about the terrain rather than emphasis.
export const VERTICAL_EXAGGERATION = 3;

/** Metres of elevation -> scene units of height, exaggeration applied. */
export function elevationToSceneY(elevationM: number): number {
  return (elevationM / 1000) * SCENE_UNITS_PER_KM * VERTICAL_EXAGGERATION;
}

export type ScenePoint = { readonly x: number; readonly y: number; readonly z: number };

/**
 * Project a geographic point onto the terrain plane.
 *
 * `elevationM` may be null - the catalogue does not measure every place. The
 * caller passes a `sampleHeight` fallback (normally the decoded heightmap) so a
 * marker without a measurement still sits ON the ground rather than at sea
 * level, which would bury mountain POIs inside the mesh.
 */
export function geoToScene(
  lng: number,
  lat: number,
  elevationM: number | null,
  sampleHeight?: (u: number, v: number) => number,
): ScenePoint {
  // u,v in 0..1 across the bbox. u grows east, v grows north.
  const u = (lng - SOCHI_BOUNDS.minLng) / spanLng;
  const v = (lat - SOCHI_BOUNDS.minLat) / spanLat;

  const x = (u - 0.5) * TERRAIN_WIDTH;
  // North is -Z, so a point north of centre gets a negative Z.
  const z = -(v - 0.5) * TERRAIN_DEPTH;

  const metres = elevationM ?? (sampleHeight ? sampleHeight(u, v) : 0);
  return { x, y: elevationToSceneY(metres), z };
}

/** Normalised 0..1 position within the bbox, for texture lookups. */
export function geoToUv(lng: number, lat: number): { u: number; v: number } {
  return {
    u: (lng - SOCHI_BOUNDS.minLng) / spanLng,
    v: (lat - SOCHI_BOUNDS.minLat) / spanLat,
  };
}

export const REGION_CENTRE = { lng: centreLng, lat: centreLat } as const;
