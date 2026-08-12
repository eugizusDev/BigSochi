'use client';

import { useActionState, useState } from 'react';
import Link from 'next/link';
import { poiCategory, poiTier, poiStatus, type Poi, type Photo } from '@bigsochi/domain';
import type { StarterRoutePick } from '@bigsochi/db';
import { CATEGORY_LABEL } from '@bigsochi/ui';
import { savePoiAction, deletePoiAction, type PoiFormState } from '../actions';

const INITIAL: PoiFormState = {};

const TIER_LABEL: Record<string, string> = {
  anchor: 'Якорное (видно издалека)',
  standard: 'Обычное',
  gem: 'Жемчужина',
};
const STATUS_LABEL: Record<string, string> = {
  draft: 'Черновик',
  published: 'Опубликовано',
  archived: 'В архиве',
};

// A photo row in local state: same shape as Photo, but caption/credit are
// non-null empty strings so uncontrolled inputs work without warnings.
// Serialised back into Photo (with null for empty caption/credit) on submit.
type DraftPhoto = { url: string; caption: string; credit: string };

function toDraft(p: Photo): DraftPhoto {
  return { url: p.url, caption: p.caption ?? '', credit: p.credit ?? '' };
}

function toPhoto(d: DraftPhoto): Photo {
  return {
    url: d.url,
    caption: d.caption.trim().length > 0 ? d.caption.trim() : null,
    credit: d.credit.trim().length > 0 ? d.credit.trim() : null,
  };
}

const MODE_LABEL: Record<string, string> = {
  foot: 'Пешком',
  bike: 'Вело',
  car: 'Авто',
};

type Props = { poi: Poi | null; routes: readonly StarterRoutePick[] };

export function PoiEditor({ poi, routes }: Props) {
  const [state, action, pending] = useActionState(savePoiAction, INITIAL);
  const isNew = poi === null;
  const [lng, lat] = poi?.location.coordinates ?? [39.9, 43.6];
  const [photos, setPhotos] = useState<DraftPhoto[]>(() => (poi?.photos ?? []).map(toDraft));
  const [routeIds, setRouteIds] = useState<string[]>(() => [...(poi?.relatedRouteIds ?? [])]);

  const toggleRoute = (id: string) =>
    setRouteIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const routeIdsJson = JSON.stringify(routeIds);

  // Only rows with a non-empty URL are serialised — an empty row is a
  // just-added placeholder the user has not filled yet. Server action
  // additionally runs each item through photoSchema.
  const photosJson = JSON.stringify(photos.filter((p) => p.url.trim().length > 0).map(toPhoto));

  const setField = (index: number, key: keyof DraftPhoto, value: string) => {
    setPhotos((prev) => {
      const next = prev.slice();
      const current = next[index];
      if (!current) return prev;
      next[index] = { ...current, [key]: value };
      return next;
    });
  };

  const addPhoto = () => setPhotos((prev) => [...prev, { url: '', caption: '', credit: '' }]);
  const removePhoto = (index: number) => setPhotos((prev) => prev.filter((_, i) => i !== index));
  const movePhoto = (index: number, delta: -1 | 1) =>
    setPhotos((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = prev.slice();
      const [item] = next.splice(index, 1);
      if (!item) return prev;
      next.splice(target, 0, item);
      return next;
    });

  return (
    <>
      <div className="admin-main__head">
        <h1>{isNew ? 'Новое место' : poi.name}</h1>
        <Link href="/admin/places" className="admin-btn admin-btn--ghost">
          ← К списку
        </Link>
      </div>

      <form action={action} className="admin-form">
        <input type="hidden" name="id" value={poi?.id ?? 'new'} />
        <input type="hidden" name="factualAttrs" value={JSON.stringify(poi?.factualAttrs ?? {})} />
        <input type="hidden" name="photos" value={photosJson} />
        <input type="hidden" name="relatedRouteIds" value={routeIdsJson} />

        <div className="admin-row">
          <div className="admin-field">
            <label htmlFor="poi-name">Название</label>
            <input id="poi-name" name="name" type="text" defaultValue={poi?.name ?? ''} required />
          </div>
          <div className="admin-field">
            <label htmlFor="poi-slug">Slug (в URL)</label>
            <input id="poi-slug" name="slug" type="text" defaultValue={poi?.slug ?? ''} required />
          </div>
        </div>

        <div className="admin-row">
          <div className="admin-field">
            <label htmlFor="poi-category">Категория</label>
            <select id="poi-category" name="category" defaultValue={poi?.category ?? 'viewpoint'}>
              {poiCategory.options.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c] ?? c}
                </option>
              ))}
            </select>
          </div>
          <div className="admin-field">
            <label htmlFor="poi-tier">Уровень на карте</label>
            <select id="poi-tier" name="tier" defaultValue={poi?.tier ?? 'standard'}>
              {poiTier.options.map((t) => (
                <option key={t} value={t}>
                  {TIER_LABEL[t] ?? t}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="admin-field">
          <label htmlFor="poi-description">Описание (показывается на карте по клику)</label>
          <textarea
            id="poi-description"
            name="description"
            defaultValue={poi?.description ?? ''}
            placeholder="Что это за место, чем интересно, как добраться…"
          />
          <p className="admin-hint">
            Это описание видно посетителю в планировщике при клике на точку.
          </p>
        </div>

        <div className="admin-row">
          <div className="admin-field">
            <label htmlFor="poi-lng">Долгота (lng)</label>
            <input id="poi-lng" name="lng" type="number" step="any" defaultValue={lng} required />
          </div>
          <div className="admin-field">
            <label htmlFor="poi-lat">Широта (lat)</label>
            <input id="poi-lat" name="lat" type="number" step="any" defaultValue={lat} required />
          </div>
        </div>

        <div className="admin-row">
          <div className="admin-field">
            <label htmlFor="poi-elev">Высота, м (необязательно)</label>
            <input
              id="poi-elev"
              name="elevationM"
              type="number"
              step="any"
              defaultValue={poi?.elevationM ?? ''}
            />
          </div>
          <div className="admin-field">
            <label htmlFor="poi-status">Статус</label>
            <select id="poi-status" name="status" defaultValue={poi?.status ?? 'draft'}>
              {poiStatus.options.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s] ?? s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <fieldset className="admin-fieldset">
          <legend>Фотографии</legend>
          <p className="admin-hint">
            Первая фото становится обложкой карточки. URL публичный (CDN, S3, любой открытый
            источник). Подпись и автор — необязательно.
          </p>

          {photos.length === 0 && (
            <p className="admin-hint">Пока нет фотографий. Добавьте хотя бы одну для обложки.</p>
          )}

          <ul className="admin-photos" role="list">
            {photos.map((p, i) => (
              <li key={i} className="admin-photos__row">
                <div className="admin-photos__preview" aria-hidden="true">
                  {p.url.trim().length > 0 ? (
                    <img src={p.url} alt="" width={80} height={80} />
                  ) : (
                    <span className="admin-photos__placeholder">?</span>
                  )}
                </div>
                <div className="admin-photos__fields">
                  <label className="admin-photos__label">
                    <span>URL</span>
                    <input
                      type="url"
                      value={p.url}
                      onChange={(e) => setField(i, 'url', e.target.value)}
                      placeholder="https://…"
                      required
                    />
                  </label>
                  <label className="admin-photos__label">
                    <span>Подпись</span>
                    <input
                      type="text"
                      value={p.caption}
                      onChange={(e) => setField(i, 'caption', e.target.value)}
                      placeholder="Вид с юга"
                    />
                  </label>
                  <label className="admin-photos__label">
                    <span>Автор / источник</span>
                    <input
                      type="text"
                      value={p.credit}
                      onChange={(e) => setField(i, 'credit', e.target.value)}
                      placeholder="© Имя Автора"
                    />
                  </label>
                </div>
                <div className="admin-photos__actions">
                  <button
                    type="button"
                    className="admin-btn admin-btn--ghost"
                    onClick={() => movePhoto(i, -1)}
                    disabled={i === 0}
                    aria-label="Переместить выше"
                    title="Выше"
                  >
                    {'↑'}
                  </button>
                  <button
                    type="button"
                    className="admin-btn admin-btn--ghost"
                    onClick={() => movePhoto(i, 1)}
                    disabled={i === photos.length - 1}
                    aria-label="Переместить ниже"
                    title="Ниже"
                  >
                    {'↓'}
                  </button>
                  <button
                    type="button"
                    className="admin-btn admin-btn--danger"
                    onClick={() => removePhoto(i)}
                    aria-label="Удалить фото"
                    title="Удалить"
                  >
                    {'×'}
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <button type="button" className="admin-btn admin-btn--ghost" onClick={addPhoto}>
            + Добавить фото
          </button>
        </fieldset>

        <fieldset className="admin-fieldset">
          <legend>Доступные маршруты</legend>
          <p className="admin-hint">
            Отметьте маршруты, которые проходят рядом или включают это место — они появятся ссылками
            на карточке места на публичной стороне. Черновики видны здесь, но на публичной стороне
            показываются только опубликованные.
          </p>

          {routes.length === 0 ? (
            <p className="admin-hint">Пока нет маршрутов. Создайте их в разделе «Маршруты».</p>
          ) : (
            <ul className="admin-routes" role="list">
              {routes.map((r) => {
                const checked = routeIds.includes(r.id);
                return (
                  <li key={r.id} className="admin-routes__row">
                    <label className="admin-routes__label">
                      <input type="checkbox" checked={checked} onChange={() => toggleRoute(r.id)} />
                      <span className="admin-routes__title">{r.title}</span>
                      <span className="admin-routes__meta">
                        {MODE_LABEL[r.mode] ?? r.mode}
                        {r.status === 'draft' ? ' · черновик' : ''}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </fieldset>

        {state.error && <p className="admin-error">{state.error}</p>}

        <div className="admin-actions">
          <button type="submit" className="admin-btn admin-btn--primary" disabled={pending}>
            {pending ? 'Сохраняем…' : 'Сохранить'}
          </button>
        </div>
      </form>

      {!isNew && (
        <form action={deletePoiAction} style={{ marginTop: '1rem' }}>
          <input type="hidden" name="id" value={poi.id} />
          <button type="submit" className="admin-btn admin-btn--danger">
            Удалить место
          </button>
        </form>
      )}
    </>
  );
}
