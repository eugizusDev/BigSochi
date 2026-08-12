'use client';

import { useActionState, useState } from 'react';
import Link from 'next/link';
import {
  propertyClass,
  propertyType,
  sochiDistrict,
  geoPrecision,
  developmentStatus,
  PROPERTY_CLASS_LABEL,
  PROPERTY_TYPE_LABEL,
  type DevelopmentWithDeveloper,
  type Photo,
} from '@bigsochi/domain';
import type { DeveloperPick } from '@bigsochi/db';
import {
  saveDevelopmentAction,
  deleteDevelopmentAction,
  type DevelopmentFormState,
} from '../actions';

const INITIAL: DevelopmentFormState = {};

const STATUS_LABEL: Record<string, string> = {
  draft: 'Черновик',
  published: 'Опубликовано',
  archived: 'В архиве',
};

const PRECISION_LABEL: Record<string, string> = {
  exact: 'Точная (здание)',
  street: 'Приблизительная (до улицы)',
};

type DraftPhoto = { url: string; caption: string; credit: string };

const toDraft = (p: Photo): DraftPhoto => ({
  url: p.url,
  caption: p.caption ?? '',
  credit: p.credit ?? '',
});

const toPhoto = (d: DraftPhoto): Photo => ({
  url: d.url,
  caption: d.caption.trim().length > 0 ? d.caption.trim() : null,
  credit: d.credit.trim().length > 0 ? d.credit.trim() : null,
});

// Whole rubles -> millions for display. The form quotes millions because that
// is how this market prices; the DB stores whole rubles because money must not
// be a float. 6600000 -> "6.6", and Math.round on the way back makes the
// round-trip lossless.
const rubToMln = (rub: number | null): string => (rub === null ? '' : String(rub / 1_000_000));

type Props = {
  development: DevelopmentWithDeveloper | null;
  developers: readonly DeveloperPick[];
};

export function DevelopmentEditor({ development: d, developers }: Props) {
  const [state, action, pending] = useActionState(saveDevelopmentAction, INITIAL);
  const isNew = d === null;
  const [lng, lat] = d?.location.coordinates ?? [39.72, 43.58];
  const [photos, setPhotos] = useState<DraftPhoto[]>(() => (d?.photos ?? []).map(toDraft));

  // React 19 RESETS an uncontrolled form once its action settles - including on
  // a rejected save. So every default reads from the echoed submission first and
  // falls back to the stored row: after a validation error the editor gets their
  // own thirty fields back instead of a blank form.
  // (`photos` lives in useState and survives the re-render on its own.)
  const echoed = state.values;
  const def = (name: string, fallback: string | number | null | undefined): string | number =>
    echoed?.[name] ?? fallback ?? '';
  // An unticked checkbox is absent from FormData entirely, so "echo exists but
  // has no key" must read as false rather than falling through to the row value.
  const defChecked = (name: string, fallback: boolean): boolean =>
    echoed ? echoed[name] === 'on' : fallback;

  const photosJson = JSON.stringify(photos.filter((p) => p.url.trim().length > 0).map(toPhoto));

  const setField = (index: number, key: keyof DraftPhoto, value: string) =>
    setPhotos((prev) => {
      const next = prev.slice();
      const current = next[index];
      if (!current) return prev;
      next[index] = { ...current, [key]: value };
      return next;
    });

  const addPhoto = () => setPhotos((prev) => [...prev, { url: '', caption: '', credit: '' }]);
  const removePhoto = (index: number) => setPhotos((prev) => prev.filter((_, i) => i !== index));

  return (
    <>
      <div className="admin-main__head">
        <h1>{isNew ? 'Новый объект' : d.name}</h1>
        <Link href="/admin/developments" className="admin-btn admin-btn--ghost">
          ← К списку
        </Link>
      </div>

      <form action={action} className="admin-form">
        <input type="hidden" name="id" value={d?.id ?? 'new'} />
        <input type="hidden" name="photos" value={photosJson} />

        <div className="admin-row">
          <div className="admin-field">
            <label htmlFor="dev-name">Название</label>
            <input
              id="dev-name"
              name="name"
              type="text"
              defaultValue={def('name', d?.name ?? '')}
              required
            />
          </div>
          <div className="admin-field">
            <label htmlFor="dev-slug">Slug (в URL)</label>
            <input
              id="dev-slug"
              name="slug"
              type="text"
              defaultValue={def('slug', d?.slug ?? '')}
              required
            />
          </div>
        </div>

        <div className="admin-field">
          <label htmlFor="dev-developer">Застройщик</label>
          <select
            id="dev-developer"
            name="developerId"
            key={`developerId-${String(def('developerId', d?.developerId ?? ''))}`}
            defaultValue={def('developerId', d?.developerId ?? '')}
            required
          >
            {developers.map((dev) => (
              <option key={dev.id} value={dev.id}>
                {dev.name}
                {dev.status !== 'published' ? ' (черновик)' : ''}
              </option>
            ))}
          </select>
          <p className="admin-hint">
            Нет нужной компании? Создайте её в разделе «Застройщики» — объект без застройщика
            существовать не может.
          </p>
        </div>

        <div className="admin-row">
          <div className="admin-field">
            <label htmlFor="dev-class">Класс</label>
            <select
              id="dev-class"
              name="propertyClass"
              key={`propertyClass-${String(def('propertyClass', d?.propertyClass ?? 'business'))}`}
              defaultValue={def('propertyClass', d?.propertyClass ?? 'business')}
            >
              {propertyClass.options.map((c) => (
                <option key={c} value={c}>
                  {PROPERTY_CLASS_LABEL[c]}
                </option>
              ))}
            </select>
            <p className="admin-hint">Определяет цвет метки на карте.</p>
          </div>
          <div className="admin-field">
            <label htmlFor="dev-type">Тип недвижимости</label>
            <select
              id="dev-type"
              name="propertyType"
              key={`propertyType-${String(def('propertyType', d?.propertyType ?? 'apartment'))}`}
              defaultValue={def('propertyType', d?.propertyType ?? 'apartment')}
            >
              {propertyType.options.map((t) => (
                <option key={t} value={t}>
                  {PROPERTY_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
            <p className="admin-hint">
              Юридическое различие, не оформительское: у апартаментов другой налог и тарифы ЖКХ.
              Задаёт иконку внутри метки.
            </p>
          </div>
        </div>

        <div className="admin-row">
          <div className="admin-field">
            <label htmlFor="dev-district">Район</label>
            <select
              id="dev-district"
              name="district"
              key={`district-${String(def('district', d?.district ?? 'Центральный'))}`}
              defaultValue={def('district', d?.district ?? 'Центральный')}
            >
              {sochiDistrict.options.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="admin-field">
            <label htmlFor="dev-locality">Микрорайон / посёлок</label>
            <input
              id="dev-locality"
              name="locality"
              type="text"
              defaultValue={def('locality', d?.locality ?? '')}
              placeholder="Бытха, Кудепста, Красная Поляна…"
            />
          </div>
        </div>

        <div className="admin-field">
          <label htmlFor="dev-address">Адрес объекта</label>
          <input
            id="dev-address"
            name="address"
            type="text"
            defaultValue={def('address', d?.address ?? '')}
            placeholder="Сочи, ул. Ясногорская, 16/2"
            required
          />
        </div>

        <div className="admin-row">
          <div className="admin-field">
            <label htmlFor="dev-lng">Долгота (lng)</label>
            <input
              id="dev-lng"
              name="lng"
              type="number"
              step="any"
              defaultValue={def('lng', lng)}
              required
            />
          </div>
          <div className="admin-field">
            <label htmlFor="dev-lat">Широта (lat)</label>
            <input
              id="dev-lat"
              name="lat"
              type="number"
              step="any"
              defaultValue={def('lat', lat)}
              required
            />
          </div>
        </div>

        <div className="admin-field">
          <label htmlFor="dev-precision">Точность координаты</label>
          <select
            id="dev-precision"
            name="geoPrecision"
            key={`geoPrecision-${String(def('geoPrecision', d?.geoPrecision ?? 'exact'))}`}
            defaultValue={def('geoPrecision', d?.geoPrecision ?? 'exact')}
          >
            {geoPrecision.options.map((p) => (
              <option key={p} value={p}>
                {PRECISION_LABEL[p] ?? p}
              </option>
            ))}
          </select>
          <p className="admin-hint">
            «Приблизительная» рисует метку полупрозрачной и подписывает карточку — посетитель
            увидит, что точка привязана к улице, а не к зданию. Ставьте честно: непомеченная
            неточность выглядит как уверенность.
          </p>
        </div>

        <fieldset className="admin-fieldset">
          <legend>Цены и площади</legend>
          <div className="admin-row">
            <div className="admin-field">
              <label htmlFor="dev-price-from">Цена от, млн ₽</label>
              <input
                id="dev-price-from"
                name="priceFromMln"
                type="number"
                step="any"
                defaultValue={def('priceFromMln', rubToMln(d?.priceFromRub ?? null))}
                placeholder="6.6"
              />
            </div>
            <div className="admin-field">
              <label htmlFor="dev-price-to">Цена до, млн ₽</label>
              <input
                id="dev-price-to"
                name="priceToMln"
                type="number"
                step="any"
                defaultValue={def('priceToMln', rubToMln(d?.priceToRub ?? null))}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="dev-price-m2">Цена за м², ₽</label>
              <input
                id="dev-price-m2"
                name="pricePerM2FromRub"
                type="number"
                step="1"
                defaultValue={def('pricePerM2FromRub', d?.pricePerM2FromRub ?? '')}
                placeholder="950000"
              />
            </div>
          </div>
          <p className="admin-hint">
            Пустая цена — это «по запросу», а не ноль. Такой объект уходит в конец списка, а не в
            начало.
          </p>

          <div className="admin-row">
            <div className="admin-field">
              <label htmlFor="dev-area-min">Площадь от, м²</label>
              <input
                id="dev-area-min"
                name="areaMinM2"
                type="number"
                step="any"
                defaultValue={def('areaMinM2', d?.areaMinM2 ?? '')}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="dev-area-max">Площадь до, м²</label>
              <input
                id="dev-area-max"
                name="areaMaxM2"
                type="number"
                step="any"
                defaultValue={def('areaMaxM2', d?.areaMaxM2 ?? '')}
              />
            </div>
          </div>
        </fieldset>

        <fieldset className="admin-fieldset">
          <legend>Стройка</legend>
          <div className="admin-row">
            <div className="admin-field">
              <label htmlFor="dev-buildings">Корпусов</label>
              <input
                id="dev-buildings"
                name="buildingsCount"
                type="number"
                step="1"
                defaultValue={def('buildingsCount', d?.buildingsCount ?? '')}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="dev-floors">Этажей (макс.)</label>
              <input
                id="dev-floors"
                name="floorsMax"
                type="number"
                step="1"
                defaultValue={def('floorsMax', d?.floorsMax ?? '')}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="dev-units">Лотов</label>
              <input
                id="dev-units"
                name="unitsCount"
                type="number"
                step="1"
                defaultValue={def('unitsCount', d?.unitsCount ?? '')}
              />
            </div>
          </div>

          <div className="admin-row">
            <div className="admin-field">
              <label htmlFor="dev-readiness">Готовность, %</label>
              <input
                id="dev-readiness"
                name="readinessPercent"
                type="number"
                step="1"
                min="0"
                max="100"
                defaultValue={def('readinessPercent', d?.readinessPercent ?? '')}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="dev-deadline">Срок сдачи</label>
              <input
                id="dev-deadline"
                name="deadline"
                type="text"
                defaultValue={def('deadline', d?.deadline ?? '')}
                placeholder="III квартал 2026"
              />
              <p className="admin-hint">
                Свободный текст: застройщики публикуют сроки с разной точностью.
              </p>
            </div>
          </div>

          <div className="admin-row">
            <label className="admin-check">
              <input
                type="checkbox"
                name="escrow214"
                defaultChecked={defChecked('escrow214', d?.escrow214 ?? false)}
              />
              <span>Продажи по 214-ФЗ через эскроу-счета</span>
            </label>
            <label className="admin-check">
              <input
                type="checkbox"
                name="isCompleted"
                defaultChecked={defChecked('isCompleted', d?.isCompleted ?? false)}
              />
              <span>Объект сдан</span>
            </label>
          </div>
        </fieldset>

        <fieldset className="admin-fieldset">
          <legend>Гостиничная часть (если есть)</legend>
          <div className="admin-row">
            <div className="admin-field">
              <label htmlFor="dev-stars">Звёздность</label>
              <input
                id="dev-stars"
                name="starRating"
                type="number"
                step="1"
                min="1"
                max="5"
                defaultValue={def('starRating', d?.starRating ?? '')}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="dev-operator">Отельный оператор</label>
              <input
                id="dev-operator"
                name="hotelOperator"
                type="text"
                defaultValue={def('hotelOperator', d?.hotelOperator ?? '')}
                placeholder="DoubleTree by Hilton"
              />
            </div>
            <div className="admin-field">
              <label htmlFor="dev-yield">Доходность, % годовых</label>
              <input
                id="dev-yield"
                name="expectedYieldPercent"
                type="number"
                step="any"
                defaultValue={def('expectedYieldPercent', d?.expectedYieldPercent ?? '')}
              />
            </div>
          </div>
        </fieldset>

        <div className="admin-field">
          <label htmlFor="dev-amenities">Инфраструктура (по одной в строке)</label>
          <textarea
            id="dev-amenities"
            name="amenities"
            rows={5}
            defaultValue={def('amenities', (d?.amenities ?? []).join('\n'))}
            placeholder={'Собственный пляж\nSPA-центр\nПаркинг на 500 м/м'}
          />
        </div>

        <div className="admin-field">
          <label htmlFor="dev-description">Описание</label>
          <textarea
            id="dev-description"
            name="description"
            rows={6}
            defaultValue={def('description', d?.description ?? '')}
            placeholder="Архитектура, концепция, окружение…"
          />
        </div>

        <fieldset className="admin-fieldset">
          <legend>Контакты продаж</legend>
          <div className="admin-row">
            <div className="admin-field">
              <label htmlFor="dev-phone">Телефон отдела продаж</label>
              <input
                id="dev-phone"
                name="salesPhone"
                type="text"
                defaultValue={def('salesPhone', d?.salesPhone ?? '')}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="dev-site">Сайт объекта</label>
              <input
                id="dev-site"
                name="website"
                type="text"
                defaultValue={def('website', d?.website ?? '')}
              />
            </div>
          </div>
          <div className="admin-field">
            <label htmlFor="dev-sales-address">Адрес офиса продаж</label>
            <input
              id="dev-sales-address"
              name="salesAddress"
              type="text"
              defaultValue={def('salesAddress', d?.salesAddress ?? '')}
            />
          </div>
        </fieldset>

        <fieldset className="admin-fieldset">
          <legend>Фотографии</legend>
          <p className="admin-hint">
            URL публичный. Автор указывается отдельно от подписи — это лицензионные данные, их
            нельзя терять при редактировании подписи.
          </p>
          {photos.length === 0 && (
            <p className="admin-hint">Пока нет фотографий. Первая станет обложкой.</p>
          )}

          <ul className="admin-photos" role="list">
            {photos.map((p, i) => (
              <li key={i} className="admin-photos__row">
                <div className="admin-photos__preview" aria-hidden="true">
                  {/* Plain <img>, not next/image: these are arbitrary external
                      URLs an editor pastes, and next/image would require every
                      host to be allow-listed in next.config. Same call as the
                      places editor. */}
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
                      placeholder="Вид с моря"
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

        <div className="admin-field">
          <label htmlFor="dev-note">Примечание к данным</label>
          <textarea
            id="dev-note"
            name="dataNote"
            rows={3}
            defaultValue={def('dataNote', d?.dataNote ?? '')}
            placeholder="Например: источники расходятся в районе — требует проверки у застройщика"
          />
          <p className="admin-hint">
            Показывается посетителю на карточке. Сюда пишутся противоречия в источниках — оговорка,
            которую читатель видит, лучше тихо неверных данных.
          </p>
        </div>

        <div className="admin-field">
          <label htmlFor="dev-status">Статус</label>
          <select
            id="dev-status"
            name="status"
            key={`status-${String(def('status', d?.status ?? 'draft'))}`}
            defaultValue={def('status', d?.status ?? 'draft')}
          >
            {developmentStatus.options.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s] ?? s}
              </option>
            ))}
          </select>
          <p className="admin-hint">На карту и в каталог попадают только опубликованные.</p>
        </div>

        {state.error && <p className="admin-error">{state.error}</p>}

        <div className="admin-actions">
          <button type="submit" className="admin-btn admin-btn--primary" disabled={pending}>
            {pending ? 'Сохраняем…' : 'Сохранить'}
          </button>
        </div>
      </form>

      {!isNew && (
        <form action={deleteDevelopmentAction} className="admin-danger-zone">
          <input type="hidden" name="id" value={d.id} />
          <button type="submit" className="admin-btn admin-btn--danger">
            Удалить объект
          </button>
        </form>
      )}
    </>
  );
}
