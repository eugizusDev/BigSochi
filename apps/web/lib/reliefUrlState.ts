import type { LngLat } from '@bigsochi/domain';
import type { SunMoment } from '@bigsochi/ui';
import { decodeSun, encodeSun } from './sunMoment';

export type ReliefState = {
  readonly tilt: boolean;
  readonly contours: boolean;
  readonly cut: { readonly a: LngLat; readonly b: LngLat } | null;
  readonly sun: SunMoment | null;
};

const PRECISION = 5;
const format = ({ lat, lng }: LngLat) => `${lat.toFixed(PRECISION)},${lng.toFixed(PRECISION)}`;

function parse(raw: string | undefined): LngLat | null {
  const match = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(raw ?? '');
  if (!match) return null;
  const point = { lat: Number(match[1]), lng: Number(match[2]) };
  return Math.abs(point.lat) <= 85 && Math.abs(point.lng) <= 180 ? point : null;
}

/** Query pairs for the active tools; a plain map adds nothing. */
export function encodeRelief({ tilt, contours, cut, sun }: ReliefState): [string, string][] {
  const pairs: [string, string][] = [];
  if (tilt) pairs.push(['view', '3d']);
  if (contours) pairs.push(['iso', '1']);
  if (cut) pairs.push(['cut', `${format(cut.a)}_${format(cut.b)}`]);
  // Not `hour`: the flight game reads that one from the same link.
  if (sun) pairs.push(['sun', encodeSun(sun)]);
  return pairs;
}

export function decodeRelief(search: string): ReliefState {
  const params = new URLSearchParams(search);
  const ends = (params.get('cut') ?? '').split('_');
  const a = parse(ends[0]);
  const b = parse(ends[1]);
  return {
    tilt: params.get('view') === '3d',
    contours: params.get('iso') === '1',
    cut: ends.length === 2 && a && b ? { a, b } : null,
    sun: decodeSun(params.get('sun')),
  };
}
