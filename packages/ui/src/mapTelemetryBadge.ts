export type TelemetryBadgeHandle = {
  readonly root: HTMLElement;
  update: (data: {
    readonly distanceM: number;
    readonly elevationM?: number;
    readonly slopePct?: number;
  }) => void;
};

/**
 * Creates a concentric focal ring and a tethered in-situ telemetry popover
 * for MapLibre Markers (`scrub-marker` and `rb-cursor`). Uses direct textContent
 * updates to stay allocation-light during 60fps route playback.
 */
export function createTelemetryBadge(extraClass = ''): TelemetryBadgeHandle {
  const root = document.createElement('div');
  root.className = extraClass ? `map-probe ${extraClass}` : 'map-probe';
  root.setAttribute('aria-hidden', 'true');

  const card = document.createElement('div');
  card.className = 'map-probe__card';
  card.hidden = true;

  const meta = document.createElement('span');
  meta.className = 'map-probe__meta';

  const val = document.createElement('strong');
  val.className = 'map-probe__val';

  card.append(meta, val);

  const ring = document.createElement('span');
  ring.className = 'map-probe__ring';
  const core = document.createElement('span');
  core.className = 'map-probe__core';
  ring.append(core);

  root.append(card, ring);

  const update: TelemetryBadgeHandle['update'] = ({ distanceM, elevationM, slopePct }) => {
    const km = (distanceM / 1000).toFixed(1).replace('.', ',');
    if (elevationM === undefined) {
      meta.textContent = 'Пройдено';
      val.textContent = `${km} км`;
    } else {
      const slope =
        slopePct !== undefined && Math.abs(slopePct) >= 1
          ? ` · ${slopePct > 0 ? '+' : ''}${Math.round(slopePct)}%`
          : '';
      meta.textContent = `${km} км${slope}`;
      val.textContent = `${Math.round(elevationM).toLocaleString('ru-RU')} м`;
    }
    card.hidden = false;
  };

  return { root, update };
}
