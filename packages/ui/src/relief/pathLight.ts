// Sun or shade along a line: a hike, where the sun moves while you walk, or a
// section at one moment. Each point looks towards the sun and asks whether
// some ground stands in the way.
import type { LngLat } from '@bigsochi/domain';
import type { DemArchive } from './demArchive';
import { HIGHEST_M, REACH_M } from './shadeGrid';
import type { Sun } from './sun';

export type Light = 'sun' | 'shade' | 'dark';
/** A stretch of one light, in shares of the line. */
export type LightStretch = { readonly light: Light; readonly from: number; readonly to: number };

const NEAR_ZOOM = 12;
const FAR_ZOOM = 10;
const NEAR_M = 6000;
const NEAR_STEP_M = 50;
const FAR_STEP_M = 120;
const METRES_PER_DEGREE = 111_195;
/** Less than this is the grain of the survey, not a shadow. */
const MARGIN_M = 1;

/** Dense near the walker, where every fold counts, wider apart beyond. */
const DISTANCES: readonly number[] = [
  ...Array.from({ length: NEAR_M / NEAR_STEP_M }, (_, i) => (i + 1) * NEAR_STEP_M),
  ...Array.from(
    { length: (REACH_M - NEAR_M) / FAR_STEP_M },
    (_, i) => NEAR_M + (i + 1) * FAR_STEP_M,
  ),
];

type Probe = { readonly owner: number; readonly rayM: number; readonly point: LngLat };

function towards({ lng, lat }: LngLat, azimuth: number, metres: number): LngLat {
  const north = (Math.cos(azimuth) * metres) / METRES_PER_DEGREE;
  const east = (Math.sin(azimuth) * metres) / METRES_PER_DEGREE;
  return { lng: lng + east / Math.cos((lat * Math.PI) / 180), lat: lat + north };
}

export async function pathLight(
  dem: DemArchive,
  points: readonly LngLat[],
  suns: readonly Sun[],
): Promise<Light[]> {
  const ground = await dem.sample(points, NEAR_ZOOM);
  const near: Probe[] = [];
  const far: Probe[] = [];
  points.forEach((from, owner) => {
    const sun = suns[owner];
    if (!sun || sun.elevation <= 0) return;
    const slope = Math.tan(sun.elevation);
    for (const metres of DISTANCES) {
      const rayM = (ground[owner] ?? 0) + metres * slope;
      if (rayM > HIGHEST_M) break;
      const probe = { owner, rayM, point: towards(from, sun.azimuth, metres) };
      (metres <= NEAR_M ? near : far).push(probe);
    }
  });
  const blocked = new Set<number>();
  const look = async (probes: readonly Probe[], zoom: number) => {
    const heights = await dem.sample(
      probes.map(({ point }) => point),
      zoom,
    );
    probes.forEach(({ owner, rayM }, i) => {
      if ((heights[i] ?? 0) > rayM + MARGIN_M) blocked.add(owner);
    });
  };
  await Promise.all([look(near, NEAR_ZOOM), look(far, FAR_ZOOM)]);
  return points.map((_, i) => {
    if ((suns[i]?.elevation ?? 0) <= 0) return 'dark';
    return blocked.has(i) ? 'shade' : 'sun';
  });
}

/** Neighbours of the same light merged; borders fall halfway between points. */
export function lightStretches(lights: readonly Light[]): LightStretch[] {
  const last = Math.max(1, lights.length - 1);
  return lights.reduce<LightStretch[]>((stretches, light, i) => {
    const to = Math.min(1, (i + 0.5) / last);
    const open = stretches.at(-1);
    if (open?.light === light) return [...stretches.slice(0, -1), { ...open, to }];
    return [...stretches, { light, from: open?.to ?? 0, to }];
  }, []);
}
