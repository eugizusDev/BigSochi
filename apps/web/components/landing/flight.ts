import { airPath, flightSeconds } from '../../lib/airway';
import { encodeRouteState } from '../../lib/routeUrlState';
import { itinerary } from './stops';
import profiles from './profiles.json';

export const ART = '/hero/flight-v1';
export const guide = '/blog/sochi-s-vysoty-berkuta';
export const km = (metres: number) => (metres / 1000).toFixed(1).replace('.', ',') + ' км';
export const width = 2520;
export const height = 1840;

function makeRoute(garden: boolean, tower: boolean) {
  const pins = itinerary(garden, tower);
  const profile = profiles[Number(garden) + 2 * Number(tower)]!;
  const { distanceM, coordinates, metres, stopIndices } = airPath(pins);
  const points = coordinates.map(([lng, lat], index) => ({
    x: (lng - 39) / 1.4 * width,
    y: (44.1 - lat) / .8 * height,
    distance: metres[index]!,
    ground: profile[index]!,
  }));
  // Arc length in artwork units differs slightly from the geodesic distance.
  const arc = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    arc.push(arc[i - 1]! + Math.hypot(a.x - b.x, a.y - b.y));
  }
  const legs = stopIndices.map(i => points[i]!);
  const trace = 'M' + points.map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join('L');
  const graph = 'M' + points.map(p =>
    `${(p.distance / distanceM * 300).toFixed(2)},${(45 - p.ground * .04).toFixed(2)}`).join('L');
  return { pins, points, legs, graph, trace, arc, stopIndices, distanceM,
    seconds: Math.round(flightSeconds(distanceM)) };
}

export const flights = [0, 1, 2, 3].map(mask => makeRoute(Boolean(mask & 1), Boolean(mask & 2)));
export const story = flights[3]!;
export type Flight = typeof story;

export function links(route: Flight, reverse = false) {
  const pins = reverse ? [...route.pins].reverse() : route.pins;
  const query = new URLSearchParams(encodeRouteState({ points: pins, mode: 'foot' }));
  for (const pin of pins) query.append('label', pin.name);
  query.set('air', '1');
  return { plan: `/plan?${query}`, game: `/polet/?${query}` };
}

export const demo = links(story);
export const chapters = [.225, .425, .63, .91];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (n: number) => n * n * (3 - 2 * n);
const span = (p: number, a: number, b: number) => ease(Math.min(1, Math.max(0, (p - a) / (b - a))));

// Fractional samples avoid a visible step on the short, magnified coastal leg.
export function sample(p: number) {
  const leg = Math.max(0, chapters.findLastIndex(time => time <= p));
  const next = Math.min(leg + 1, chapters.length - 1);
  const t = leg === next ? 0 : span(p, chapters[leg]! + .045, chapters[next]! - .022);
  const position = mix(story.stopIndices[leg]!, story.stopIndices[next]!, t);
  const a = Math.floor(position), b = Math.ceil(position);
  const start = story.points[a]!, finish = story.points[b]!;
  const interpolate = (x: number, y: number) => mix(x, y, position - a);
  return {
    chapter: p < .182 ? -1 : t < .55 ? leg : next,
    x: interpolate(start.x, finish.x), y: interpolate(start.y, finish.y),
    ground: interpolate(start.ground, finish.ground),
    distance: interpolate(start.distance, finish.distance),
    length: interpolate(story.arc[a]!, story.arc[b]!),
  };
}

export function camera(p: number, w: number, h: number, head: ReturnType<typeof sample>) {
  const portrait = w <= h;
  const first = story.legs[0]!, last = story.legs.at(-1)!;
  const wide = span(p, .63, .905);
  const detail = Math.min(2.1, w * (portrait ? .00225 : .00132)) * (1 - .25 * span(p, .13, .58));
  const fit = (portrait ? .74 : .39) * w / (last.x - first.x);
  const zoom = mix(detail, fit, wide);
  const centerX = mix(head.x, (last.x + first.x) / 2, wide);
  const centerY = mix(head.y, (last.y + first.y) / 2, wide);
  const x = w * (portrait ? .50 : .69) - centerX * zoom;
  const y = h * (portrait ? .65 : .50) + (portrait ? Math.max(0, .1 * w - .05 * h) : 0) - centerY * zoom;
  return { x, y, w, h, zoom, portrait };
}
