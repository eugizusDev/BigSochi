// Who holds the camera: the flight or the visitor's hand.
import type maplibregl from 'maplibre-gl';

type Handlers = {
  /** A finger or button is down: the flight must not reposition the map. */
  readonly onPress: () => void;
  readonly onLift: () => void;
  /** The visitor has started to move the map themselves. */
  readonly onTake: () => void;
};

// `movestart` covers the arrow keys and the locate button.
const GESTURES = ['movestart', 'dragstart', 'zoomstart', 'rotatestart', 'pitchstart'] as const;

export function watchHands(map: maplibregl.Map, { onPress, onLift, onTake }: Handlers): () => void {
  // The flight's own camera steps fire the same events, without an original one.
  const onGesture = (event: { originalEvent?: Event; geolocateSource?: boolean }) => {
    if (event.originalEvent || event.geolocateSource) onTake();
  };
  const onWheel = () => {
    if (map.scrollZoom.isEnabled()) onTake();
  };
  const canvas = map.getCanvasContainer();
  canvas.addEventListener('pointerdown', onPress);
  window.addEventListener('pointerup', onLift);
  window.addEventListener('pointercancel', onLift);
  canvas.addEventListener('wheel', onWheel, { passive: true });
  for (const name of GESTURES) map.on(name, onGesture);
  return () => {
    canvas.removeEventListener('pointerdown', onPress);
    window.removeEventListener('pointerup', onLift);
    window.removeEventListener('pointercancel', onLift);
    canvas.removeEventListener('wheel', onWheel);
    for (const name of GESTURES) map.off(name, onGesture);
  };
}
