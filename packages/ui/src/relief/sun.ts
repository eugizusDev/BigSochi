// Where the sun stands. The NOAA equations are the ones the flight game uses
// (apps/web/lib/flight/sun.ts), here for any point and with refraction, which
// matters for the low sun that casts the long shadows.
import type { LngLat } from '@bigsochi/domain';

export type Sun = {
  /** Radians clockwise from north. */
  readonly azimuth: number;
  /** Apparent height above a level horizon, radians. Negative after sunset. */
  readonly elevation: number;
};

export type Daylight = { readonly rise: number; readonly set: number };

/** Sochi keeps Moscow time all year round. */
const UTC_OFFSET_H = 3;
const DAY_MS = 86_400_000;
const RAD = Math.PI / 180;
/** Upper limb of the disc on the horizon, refraction included. */
const HORIZON = -0.833 * RAD;

type Orbit = { readonly declination: number; readonly noonHour: number };

function orbit(day: string, hour: number, lng: number): Orbit {
  const midnight = Date.parse(`${day}T00:00:00Z`);
  const newYear = Date.UTC(new Date(midnight).getUTCFullYear(), 0, 1);
  const days = (midnight - newYear) / DAY_MS + (hour - UTC_OFFSET_H - 12) / 24;
  const g = ((2 * Math.PI) / 365) * days;
  const equationMin =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const declination =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  return { declination, noonHour: 12 + UTC_OFFSET_H - lng / 15 - equationMin / 60 };
}

/** Saemundsson's formula: the air lifts a low sun by up to half a degree. */
function refraction(elevation: number): number {
  const deg = elevation / RAD;
  if (deg < -1) return 0;
  return ((1.02 / 60) * RAD) / Math.tan((deg + 10.3 / (deg + 5.11)) * RAD);
}

/** `hour` is Moscow time and may run past 24 into the next day. */
export function sunAt(day: string, hour: number, { lng, lat }: LngLat): Sun {
  const { declination, noonHour } = orbit(day, hour, lng);
  const angle = (hour - noonHour) * 15 * RAD;
  const phi = lat * RAD;
  const east = -Math.cos(declination) * Math.sin(angle);
  const north =
    Math.cos(phi) * Math.sin(declination) - Math.sin(phi) * Math.cos(declination) * Math.cos(angle);
  const up =
    Math.sin(phi) * Math.sin(declination) + Math.cos(phi) * Math.cos(declination) * Math.cos(angle);
  const elevation = Math.asin(Math.min(1, Math.max(-1, up)));
  return {
    azimuth: (Math.atan2(east, north) + 2 * Math.PI) % (2 * Math.PI),
    elevation: elevation + refraction(elevation),
  };
}

/** Sunrise and sunset over a level horizon, in hours. Polar days do not occur here. */
export function daylight(day: string, { lng, lat }: LngLat): Daylight {
  const phi = lat * RAD;
  const crossing = (side: -1 | 1): number => {
    let hour = 12 + side * 6;
    // The orbit barely moves within a day: three rounds settle to the second.
    for (let round = 0; round < 3; round++) {
      const { declination, noonHour } = orbit(day, hour, lng);
      const cosine =
        (Math.sin(HORIZON) - Math.sin(phi) * Math.sin(declination)) /
        (Math.cos(phi) * Math.cos(declination));
      hour = noonHour + (side * Math.acos(Math.min(1, Math.max(-1, cosine)))) / RAD / 15;
    }
    return hour;
  };
  return { rise: crossing(-1), set: crossing(1) };
}
