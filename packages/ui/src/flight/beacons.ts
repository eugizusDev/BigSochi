// The stops of the route and the travelled position, as plain elements moved
// with the camera. MapLibre markers would each read the depth buffer back on
// every step; like the beacons in the game, these stay visible over a ridge.
import type maplibregl from 'maplibre-gl';
import type { LngLat } from '@bigsochi/domain';

export type Beacons = {
  readonly draw: (position: readonly [number, number] | null) => void;
  readonly remove: () => void;
};

// The camera stands this many view heights from the point it looks at
// (MapLibre's fixed 36.87 degree field of view).
const STAND_OFF = 1.5;
const METRES_PER_PX_Z0 = 78_271.517;
const RAD = Math.PI / 180;

function beacon(host: HTMLElement, className: string, text = ''): HTMLElement {
  const element = document.createElement('div');
  element.className = className;
  element.textContent = text;
  element.setAttribute('aria-hidden', 'true');
  host.append(element);
  return element;
}

export function createBeacons(map: maplibregl.Map, stops: readonly LngLat[]): Beacons {
  const host = map.getContainer();
  const marks = stops.map((at, i) => ({
    at,
    element: beacon(
      host,
      `eagle-stop waypoint waypoint--${i === 0 ? 'start' : 'end'}`,
      String.fromCharCode(65 + i),
    ),
  }));
  const ring = beacon(host, 'eagle-mark');

  // Points behind the camera project back into the frame, mirrored. The view is
  // read once per frame, before any mark moves, so it never forces a layout.
  const lookAhead = (): ((at: LngLat) => boolean) => {
    const center = map.getCenter();
    const cos = Math.cos(center.lat * RAD);
    const bearing = map.getBearing() * RAD;
    const metresPerPx = (METRES_PER_PX_Z0 * cos) / 2 ** map.getZoom();
    const back = STAND_OFF * host.clientHeight * metresPerPx * Math.sin(map.getPitch() * RAD);
    return ({ lng, lat }) => {
      const east = (lng - center.lng) * 111_320 * cos;
      const north = (lat - center.lat) * 111_132;
      return east * Math.sin(bearing) + north * Math.cos(bearing) > -0.9 * back;
    };
  };
  const put = (element: HTMLElement, at: LngLat, visible: boolean) => {
    element.style.visibility = visible ? 'visible' : 'hidden';
    if (!visible) return;
    const { x, y } = map.project([at.lng, at.lat]);
    element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
  };

  return {
    draw(position) {
      const isAhead = lookAhead();
      for (const { element, at } of marks) put(element, at, isAhead(at));
      if (!position) return;
      const at = { lng: position[0], lat: position[1] };
      put(ring, at, isAhead(at));
    },
    remove() {
      for (const { element } of marks) element.remove();
      ring.remove();
    },
  };
}
