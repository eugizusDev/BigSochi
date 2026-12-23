// Where the camera stands for a given moment of the flight, and how it gets
// there. Pure, so the chase can be tested without a map.
import type { FlightPlan, FlightPose } from './flightPlan';

export type Shot = {
  readonly lng: number;
  readonly lat: number;
  readonly zoom: number;
  readonly bearing: number;
  readonly pitch: number;
  /** Height of the point the camera looks at, as drawn (exaggerated). */
  readonly elevation: number;
};

// Lower, the ridges of a deep valley hide the trail being flown.
const PITCH = 62;
// The camera looks past the bird, which puts it in the lower part of the frame.
const LOOK_AHEAD = 0.2;
export const CATCH_UP_S = 0.32;
const METRES_PER_PX_Z0 = 78_271.517;
const LAT_M = 111_132;
const LNG_M = 111_320;
const RAD = Math.PI / 180;

export function shotFor(
  pose: FlightPose,
  plan: FlightPlan,
  widthPx: number,
  exaggeration: number,
): Shot {
  const cosLat = Math.cos(pose.lat * RAD);
  const ahead = plan.viewM * LOOK_AHEAD;
  return {
    lng: pose.lng + (Math.sin(pose.bearing * RAD) * ahead) / (LNG_M * cosLat),
    lat: pose.lat + (Math.cos(pose.bearing * RAD) * ahead) / LAT_M,
    zoom: Math.log2((METRES_PER_PX_Z0 * cosLat * Math.max(240, widthPx)) / plan.viewM),
    bearing: pose.bearing,
    pitch: PITCH,
    elevation: pose.groundM * exaggeration,
  };
}

/** The equivalent angle closest to `near`, so the camera takes the short way. */
export const unwrap = (angle: number, near: number) =>
  angle + 360 * Math.round((near - angle) / 360);

export function chase(from: Shot, to: Shot, dtS: number): Shot {
  const k = 1 - Math.exp(-dtS / CATCH_UP_S);
  const step = (a: number, b: number) => a + (b - a) * k;
  return {
    lng: step(from.lng, to.lng),
    lat: step(from.lat, to.lat),
    zoom: step(from.zoom, to.zoom),
    bearing: step(from.bearing, unwrap(to.bearing, from.bearing)),
    pitch: step(from.pitch, to.pitch),
    elevation: step(from.elevation, to.elevation),
  };
}

/** Close enough that another frame would not move a pixel. */
export function hasArrived(at: Shot, goal: Shot, viewM: number): boolean {
  const offM = Math.hypot((at.lng - goal.lng) * LNG_M * 0.72, (at.lat - goal.lat) * LAT_M);
  return (
    offM < viewM / 3000 &&
    Math.abs(at.elevation - goal.elevation) < viewM / 3000 &&
    Math.abs(at.zoom - goal.zoom) < 0.002 &&
    Math.abs(at.pitch - goal.pitch) < 0.05 &&
    Math.abs(unwrap(goal.bearing, at.bearing) - at.bearing) < 0.05
  );
}
