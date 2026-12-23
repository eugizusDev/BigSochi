// Flies the camera behind the eagle along a route. The shared cursor stays the
// only source of position: the player, the slider and this chase all follow it.
import type maplibregl from 'maplibre-gl';
import type { MotionValue } from 'motion/react';
import {
  cumulativeDistances,
  pointAtProgress,
  type ComputedRoute,
  type LngLat,
} from '@bigsochi/domain';
import { EXAGGERATION } from '../relief/reliefScene';
import type { PlaybackTelemetry } from '../trackPlayback';
import { createBeacons } from './beacons';
import { CATCH_UP_S, chase, hasArrived, shotFor, unwrap, type Shot } from './chaseCamera';
import { cursorPace } from './cursorPace';
import { createEagle, type EagleFigure } from './eagleFigure';
import { planFlight, type FlightPose } from './flightPlan';
import { watchHands } from './handControl';

type Options = {
  readonly track: ComputedRoute['geometry'];
  readonly telemetry: PlaybackTelemetry | undefined;
  readonly cursor: MotionValue<number | null>;
  readonly stops: readonly LngLat[];
  /** The map has just opened: begin over the route instead of flying in. */
  readonly immediate: boolean;
};

/** On the way to another route, behind the bird, or led by the visitor. */
type Mode = 'transfer' | 'follow' | 'free';

const TRANSFER_MS = 2400;
// How high above its shadow the bird is drawn, as a share of the map height.
const LIFT = { share: 0.17, minPx: 46, maxPx: 104 } as const;
const STEADY_S = 0.22;
const CLIMB_GRADE = 0.035;
// A pause this long means the cursor moved because someone asked it to.
const NEW_REQUEST_MS = 400;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const steady = (dtS: number) => 1 - Math.exp(-dtS / STEADY_S);

function currentShot(map: maplibregl.Map): Shot {
  const { lng, lat } = map.getCenter();
  return {
    lng,
    lat,
    zoom: map.getZoom(),
    bearing: map.getBearing(),
    pitch: map.getPitch(),
    elevation: map.getCenterElevation(),
  };
}

function applyShot(map: maplibregl.Map, { lng, lat, ...rest }: Shot): void {
  map.jumpTo({ center: [lng, lat], ...rest });
}

function returnButton(onPress: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'eagle-return';
  button.textContent = 'За беркутом';
  button.addEventListener('click', onPress);
  return button;
}

type BirdFrame = {
  readonly mode: Mode;
  readonly pose: FlightPose;
  readonly bank: number;
  readonly dtS: number;
  /** Zoom of the chase; a freed camera scales the bird against it. */
  readonly cruising: number;
};

/** Keeps the bird above its point on the ground, smoothing out the terrain. */
function birdOver(map: maplibregl.Map, eagle: EagleFigure) {
  const host = map.getContainer();
  let spot: { x: number; y: number } | null = null;
  return {
    land: () => {
      spot = null;
    },
    draw({ mode, pose, bank, dtS, cruising }: BirdFrame) {
      const { clientWidth, clientHeight } = host;
      const lift = clamp(clientHeight * LIFT.share, LIFT.minPx, LIFT.maxPx);
      if (mode === 'transfer') {
        // The land passes under the bird until the new route arrives below it.
        spot ??= { x: clientWidth / 2, y: clientHeight * 0.6 - lift };
        eagle.place(spot.x, spot.y, bank, 1);
        eagle.castShadow(spot.x, spot.y + lift, 0);
        return;
      }
      const ground = map.project([pose.lng, pose.lat]);
      const scale = mode === 'free' ? clamp(2 ** (map.getZoom() - cruising), 0.35, 1.25) : 1;
      const aim = { x: ground.x, y: ground.y - lift * scale };
      const k = mode === 'free' ? 1 : steady(dtS);
      spot = spot
        ? { x: spot.x + (aim.x - spot.x) * k, y: spot.y + (aim.y - spot.y) * k }
        : aim;
      // Seen from the side, a banked wing would point the wrong way.
      const seenFromBehind = Math.cos(((map.getBearing() - pose.bearing) * Math.PI) / 180);
      eagle.place(spot.x, spot.y, bank * seenFromBehind, scale);
      eagle.castShadow(ground.x, ground.y, scale);
    },
  };
}

export function startRouteFlight(map: maplibregl.Map, options: Options): () => void {
  const { track, telemetry, cursor, stops, immediate } = options;
  const plan = planFlight(track, telemetry?.heights ?? []);
  if (!plan) return () => {};

  const host = map.getContainer();
  const metrics = cumulativeDistances(track);
  const beacons = createBeacons(map, stops);
  const eagle = createEagle(host);
  const bird = birdOver(map, eagle);
  const position = () => cursor.get() ?? 0;
  const pace = cursorPace(position());
  let mode: Mode = 'transfer';
  let pressed = false;
  let frame = 0;
  let last = 0;
  let bank = 0;

  // A chase trails a steady target by exactly speed * CATCH_UP_S. Aiming that
  // far ahead keeps the travelled point under the bird.
  const goal = (now: number) =>
    shotFor(
      plan.at(position() + pace.speedAt(now) * CATCH_UP_S),
      plan,
      host.clientWidth,
      EXAGGERATION,
    );

  const wake = () => {
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  /** Moves the camera one step; true once it stands where it should. */
  function steer(target: Shot, dtS: number): boolean {
    if (mode === 'transfer') return false;
    if (mode === 'free' || pressed) return true;
    const from = currentShot(map);
    const settled = hasArrived(from, target, plan!.viewM);
    if (!settled) applyShot(map, chase(from, target, dtS));
    return settled;
  }

  function lean(target: Shot, pose: FlightPose, travelling: boolean): number {
    if (mode !== 'transfer') return travelling ? pose.bank : 0;
    const bearing = map.getBearing();
    return clamp((unwrap(target.bearing, bearing) - bearing) / 70, -1, 1);
  }

  function tick(time: number): void {
    frame = 0;
    // The easing is exact for any step, so a slow frame may catch up in full.
    const dtS = clamp((time - last) / 1000, 0.001, 1);
    last = time;
    const target = goal(time);
    const pose = plan!.at(position());
    const settled = steer(target, dtS);
    const travelling = pace.sinceMoved(time) < NEW_REQUEST_MS;
    bank += (lean(target, pose, travelling) - bank) * steady(dtS);
    const working = mode === 'transfer' || (travelling && pose.grade > CLIMB_GRADE);
    const flapping = eagle.beat(dtS, working);
    beacons.draw(pointAtProgress(track, position(), metrics));
    bird.draw({ mode, pose, bank, dtS, cruising: target.zoom });
    if (!settled || flapping || travelling || Math.abs(bank) > 0.01) wake();
  }

  const button = returnButton(() => follow());
  function follow(): void {
    // Removing a focused button would throw the keyboard back to the page top.
    if (document.activeElement === button) map.getCanvas().focus({ preventScroll: true });
    button.remove();
    mode = 'follow';
    wake();
  }
  function release(): void {
    if (mode === 'free') return;
    mode = 'free';
    host.append(button);
    wake();
  }
  function arrive(): void {
    if (mode !== 'transfer') return;
    bird.land();
    follow();
  }

  const unsubscribe = cursor.on('change', () => {
    const now = performance.now();
    if (mode === 'free' && pace.sinceMoved(now) > NEW_REQUEST_MS) follow();
    pace.moved(position(), now);
    wake();
  });
  // The chase repositions the map every frame, which would cancel a drag
  // before it begins. It stands still while a finger or button is down.
  const unwatch = watchHands(map, {
    onPress: () => {
      pressed = true;
    },
    onLift: () => {
      pressed = false;
      wake();
    },
    onTake: release,
  });
  // Panning by hand carries the bird with the land, and terrain tiles that
  // arrive late lift the ground under marks already at rest.
  map.on('render', wake);
  host.classList.add('is-flying');

  // Heights along the way come from the smoothed profile. Clamped to the
  // ground, the camera would bounce over every ridge it crosses.
  map.setCenterClampedToGround(false);
  const start = goal(performance.now());
  if (immediate) {
    applyShot(map, start);
    arrive();
  } else {
    const { lng, lat, zoom, bearing, pitch } = start;
    map.flyTo({ center: [lng, lat], zoom, bearing, pitch, duration: TRANSFER_MS, curve: 1.25 });
    map.once('moveend', arrive);
    wake();
  }

  return () => {
    cancelAnimationFrame(frame);
    unsubscribe();
    unwatch();
    map.off('moveend', arrive);
    map.off('render', wake);
    button.remove();
    eagle.remove();
    beacons.remove();
    host.classList.remove('is-flying');
    map.setCenterClampedToGround(true);
  };
}
