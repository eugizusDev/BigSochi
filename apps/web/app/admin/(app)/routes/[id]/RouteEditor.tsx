'use client';

import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import type { LngLat, TravelMode, ComputedRoute } from '@bigsochi/domain';
import { MapView } from '../../../../../components/MapView';
import { saveRouteAction, deleteRouteAction, type RouteFormState } from '../actions';
import './route-editor.css';

// Local shape (not imported from @bigsochi/db) so this client bundle never pulls
// the server-only DB client. The server loader passes a StarterRouteRow, which
// structurally satisfies this.
type EditableRoute = {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly mode: TravelMode;
  readonly status: 'draft' | 'published';
  readonly position: number;
  readonly waypoints: readonly { readonly lng: number; readonly lat: number }[];
};

const INITIAL: RouteFormState = {};

const MODES: { value: TravelMode; label: string }[] = [
  { value: 'foot', label: 'Пешком' },
  { value: 'bike', label: 'Вело' },
  { value: 'car', label: 'Авто' },
];

const fmtKm = (m: number): string => (m / 1000).toFixed(1);

type Props = {
  readonly route: EditableRoute | null;
  readonly tilesUrl: string;
};

export function RouteEditor({ route, tilesUrl }: Props) {
  const [state, action, pending] = useActionState(saveRouteAction, INITIAL);
  const isNew = route === null;

  const [mode, setMode] = useState<TravelMode>(route?.mode ?? 'foot');
  const [waypoints, setWaypoints] = useState<LngLat[]>(
    () => route?.waypoints.map((w) => ({ lng: w.lng, lat: w.lat })) ?? [],
  );

  // Live geometry preview from the routing engine - the same line the public
  // page will draw. Refetched on every waypoint/mode change; superseded requests
  // are aborted so a fast sequence of clicks never paints a stale line.
  const [preview, setPreview] = useState<ComputedRoute | null>(null);
  const [previewError, setPreviewError] = useState(false);
  useEffect(() => {
    if (waypoints.length < 2) {
      setPreview(null);
      setPreviewError(false);
      return;
    }
    const controller = new AbortController();
    setPreviewError(false);
    fetch('/api/routing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ points: waypoints, mode }),
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('route_failed'))))
      .then((j: { route: ComputedRoute }) => setPreview(j.route))
      .catch(() => {
        if (!controller.signal.aborted) {
          setPreview(null);
          setPreviewError(true);
        }
      });
    return () => controller.abort();
  }, [waypoints, mode]);

  const addWaypoint = (p: LngLat) => setWaypoints((prev) => [...prev, p]);
  const removeWaypoint = (i: number) => setWaypoints((prev) => prev.filter((_, idx) => idx !== i));
  const moveWaypoint = (i: number, dir: -1 | 1) =>
    setWaypoints((prev) => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) {
        return prev;
      }
      const next = [...prev];
      const a = next[i];
      const b = next[j];
      if (a && b) {
        next[i] = b;
        next[j] = a;
      }
      return next;
    });

  return (
    <>
      <div className="admin-main__head">
        <h1>{isNew ? 'Новый маршрут' : route.title}</h1>
        <Link href="/admin/routes" className="admin-btn admin-btn--ghost">
          ← К списку
        </Link>
      </div>

      <div className="admin-mapedit">
        <div className="admin-mapedit__map">
          <MapView
            pois={[]}
            tilesUrl={tilesUrl}
            waypoints={waypoints}
            route={preview}
            onClickPoint={addWaypoint}
          />
          <p className="admin-hint admin-mapedit__hint">
            Кликайте по карте, чтобы добавить точки. Порядок = порядок прохождения.
          </p>
        </div>

        <div className="admin-mapedit__side">
          <div className="admin-wp">
            <div className="admin-wp__head">
              <strong>Точки ({waypoints.length})</strong>
              {waypoints.length > 0 && (
                <button type="button" className="admin-wp__clear" onClick={() => setWaypoints([])}>
                  Очистить
                </button>
              )}
            </div>
            {waypoints.length === 0 ? (
              <p className="admin-hint">Точек пока нет — добавьте кликом по карте.</p>
            ) : (
              <ol className="admin-wp__list">
                {waypoints.map((w, i) => (
                  <li key={`${w.lng},${w.lat},${i}`} className="admin-wp__row">
                    <span className="admin-wp__num">{i + 1}</span>
                    <span className="admin-wp__coord">
                      {w.lat.toFixed(4)}, {w.lng.toFixed(4)}
                    </span>
                    <span className="admin-wp__ctrl">
                      <button type="button" onClick={() => moveWaypoint(i, -1)} disabled={i === 0}>
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => moveWaypoint(i, 1)}
                        disabled={i === waypoints.length - 1}
                      >
                        ↓
                      </button>
                      <button type="button" onClick={() => removeWaypoint(i)} aria-label="Удалить">
                        ✕
                      </button>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {preview && (
            <dl className="admin-preview-stats">
              <div>
                <dt>Дистанция</dt>
                <dd>{fmtKm(preview.distanceM)} км</dd>
              </div>
              <div>
                <dt>Набор</dt>
                <dd>{Math.round(preview.ascentM)} м</dd>
              </div>
              <div>
                <dt>Время</dt>
                <dd>{Math.round(preview.durationS / 60)} мин</dd>
              </div>
            </dl>
          )}
          {previewError && (
            <p className="admin-hint">
              Движок не смог построить маршрут между этими точками — подвиньте их ближе к
              дорогам/тропам.
            </p>
          )}
        </div>
      </div>

      <form action={action} className="admin-form">
        <input type="hidden" name="id" value={route?.id ?? 'new'} />
        <input type="hidden" name="waypoints" value={JSON.stringify(waypoints)} />
        <input type="hidden" name="mode" value={mode} />

        <div className="admin-row">
          <div className="admin-field">
            <label htmlFor="r-title">Название</label>
            <input
              id="r-title"
              name="title"
              type="text"
              defaultValue={route?.title ?? ''}
              required
            />
          </div>
          <div className="admin-field">
            <label htmlFor="r-slug">Slug (в URL)</label>
            <input id="r-slug" name="slug" type="text" defaultValue={route?.slug ?? ''} required />
          </div>
        </div>

        <div className="admin-field">
          <label htmlFor="r-summary">Краткое описание</label>
          <textarea
            id="r-summary"
            name="summary"
            defaultValue={route?.summary ?? ''}
            placeholder="Чем интересен маршрут, для кого он."
            required
          />
        </div>

        <div className="admin-row">
          <div className="admin-field">
            <label htmlFor="r-mode">Режим передвижения</label>
            <select
              id="r-mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as TravelMode)}
            >
              {MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div className="admin-field">
            <label htmlFor="r-position">Позиция в списке</label>
            <input
              id="r-position"
              name="position"
              type="number"
              min={0}
              defaultValue={route?.position ?? 0}
            />
          </div>
        </div>

        <div className="admin-field">
          <label htmlFor="r-status">Статус</label>
          <select id="r-status" name="status" defaultValue={route?.status ?? 'draft'}>
            <option value="draft">Черновик</option>
            <option value="published">Опубликовано</option>
          </select>
        </div>

        {state.error && <p className="admin-error">{state.error}</p>}

        <div className="admin-actions">
          <button type="submit" className="admin-btn admin-btn--primary" disabled={pending}>
            {pending ? 'Сохраняем…' : 'Сохранить'}
          </button>
        </div>
      </form>

      {!isNew && (
        <form action={deleteRouteAction} style={{ marginTop: '1rem' }}>
          <input type="hidden" name="id" value={route.id} />
          <button type="submit" className="admin-btn admin-btn--danger">
            Удалить маршрут
          </button>
        </form>
      )}
    </>
  );
}
