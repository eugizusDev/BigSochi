// CDLOD patch selection, after Yaraltay's terrain quadtree (vle/ble): square
// patches of leafKm * 2^level, split while the camera is within the next finer
// level's range. Distance is measured in 3D from the camera to the patch's
// footprint (its AABB at ground level). With that metric, edge-adjacent patches
// differ by at most one level only if nearKm >= 2*sqrt(2)*leafKm — the vertex
// geomorph then hides every level change, so no cracks open between patches.

export type Patch = { x: number; z: number; sizeKm: number; level: number };
export type CdlodConfig = { leafKm: number; levels: number; nearKm: number; maxKm: number; maxPatches: number };
export type Bounds = { minX: number; minZ: number; maxX: number; maxZ: number };
type Camera = { x: number; z: number; heightKm: number };

export const TIERS = {
  // 0.5 km patches (32 quads: 15.6 m) inside 1.6 km; the root is 128 km.
  high: { leafKm: 0.5, levels: 9, nearKm: 1.6, maxKm: 150, maxPatches: 1200 },
  low: { leafKm: 1, levels: 8, nearKm: 3.2, maxKm: 150, maxPatches: 600 },
} as const satisfies Record<string, CdlodConfig>;

const MORPH_START = 0.85;

function distanceKm(camera: Camera, p: Patch): number {
  const dx = Math.max(p.x - camera.x, 0, camera.x - (p.x + p.sizeKm));
  const dz = Math.max(p.z - camera.z, 0, camera.z - (p.z + p.sizeKm));
  return Math.hypot(dx, dz, camera.heightKm);
}

const intersects = (p: Patch, b: Bounds) =>
  p.x < b.maxX && p.x + p.sizeKm > b.minX && p.z < b.maxZ && p.z + p.sizeKm > b.minZ;

export function selectPatches(
  cfg: CdlodConfig, camera: Camera, bounds: Bounds, visible?: (patch: Patch) => boolean,
): Patch[] {
  const found: Array<{ patch: Patch; distance: number }> = [];
  const visit = (x: number, z: number, level: number) => {
    const patch = { x, z, sizeKm: cfg.leafKm * 2 ** level, level };
    if (!intersects(patch, bounds)) return;
    const distance = distanceKm(camera, patch);
    if (distance > cfg.maxKm || (visible && !visible(patch))) return;
    if (level === 0 || distance > cfg.nearKm * 2 ** (level - 1)) {
      found.push({ patch, distance });
      return;
    }
    const half = patch.sizeKm / 2;
    visit(x, z, level - 1);
    visit(x + half, z, level - 1);
    visit(x, z + half, level - 1);
    visit(x + half, z + half, level - 1);
  };
  const rootKm = cfg.leafKm * 2 ** (cfg.levels - 1);
  for (let z = bounds.minZ; z < bounds.maxZ; z += rootKm) {
    for (let x = bounds.minX; x < bounds.maxX; x += rootKm) visit(x, z, cfg.levels - 1);
  }
  return found
    .sort((a, b) => a.distance - b.distance)
    .slice(0, cfg.maxPatches)
    .map(({ patch }) => patch);
}

/** Geomorph weight of a level's odd vertices: 0 until 85% of its range, 1 at the range. */
export function morphFactor(distanceKm: number, level: number, nearKm: number): number {
  const range = nearKm * 2 ** level;
  // Written so both ends are exact in floating point: a vertex at the range
  // must land precisely on its parent's grid, or a hairline crack shows.
  const start = range * MORPH_START;
  const t = (distanceKm - start) / (range - start);
  return Math.min(1, Math.max(0, t));
}
