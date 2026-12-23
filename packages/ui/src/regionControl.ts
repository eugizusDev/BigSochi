import maplibregl from 'maplibre-gl';
import { CAMERA } from './motionTokens';

const sochi = new maplibregl.LngLat(39.723109, 43.5854823);

// Keep the planner's street-level view available after exploring the region.
export function regionControl(change: (active: boolean) => maplibregl.PaddingOptions): maplibregl.IControl {
  const control = document.createElement('div');
  control.className = 'maplibregl-ctrl maplibregl-ctrl-group region-ctrl';
  const button = document.createElement('button');
  button.type = 'button';
  control.append(button);
  let saved: maplibregl.CameraOptions | undefined;
  let resizeFrame = 0;
  let unsubscribe: (() => void) | undefined;

  function label() {
    button.title = saved ? 'Вернуть прежний масштаб' : 'Обзор региона · 400 км';
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-pressed', String(Boolean(saved)));
    button.textContent = saved ? 'Назад' : '400 км';
  }
  return {
    onAdd(map) {
      label();
      const fit = (duration: number) => {
        map.fitBounds(maplibregl.LngLatBounds.fromLngLat(sochi, 200_000), {
          padding: change(true), bearing: 0, pitch: 0, duration, linear: true,
        });
      };
      const resize = () => {
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(() => { if (saved) fit(0); });
      };
      map.on('resize', resize);
      unsubscribe = () => map.off('resize', resize);
      button.onclick = () => {
        const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : CAMERA.easeFocus.duration;
        if (saved) {
          change(false);
          map.easeTo({ ...saved, duration });
          saved = undefined;
        } else {
          saved = { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
          fit(duration);
        }
        label();
      };
      return control;
    },
    onRemove() {
      cancelAnimationFrame(resizeFrame);
      unsubscribe?.();
      button.onclick = null;
      control.remove();
    },
  };
}
