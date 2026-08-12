'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import {
  developerScale,
  geoPrecision,
  developmentStatus,
  DEVELOPER_SCALE_LABEL,
  type Developer,
} from '@bigsochi/domain';
import { saveDeveloperAction, deleteDeveloperAction, type DeveloperFormState } from '../actions';
import { pluralRu, OBJECTS } from '../../../../../lib/plural';

const INITIAL: DeveloperFormState = {};

const STATUS_LABEL: Record<string, string> = {
  draft: 'Черновик',
  published: 'Опубликовано',
  archived: 'В архиве',
};

const PRECISION_LABEL: Record<string, string> = {
  exact: 'Точная (здание)',
  street: 'Приблизительная (до улицы)',
};

type Props = { developer: Developer | null; projectCount: number };

export function DeveloperEditor({ developer: dev, projectCount }: Props) {
  const [state, action, pending] = useActionState(saveDeveloperAction, INITIAL);
  // The delete action has its own form state so a blocked delete (FK RESTRICT)
  // renders next to the button that was pressed rather than at the top of the
  // save form, which the editor may have scrolled past.
  const [deleteState, deleteAction, deletePending] = useActionState(deleteDeveloperAction, INITIAL);
  const isNew = dev === null;
  const office = dev?.officeLocation?.coordinates ?? null;

  // React 19 resets an uncontrolled form once its action settles, including on
  // a rejected save. Defaults therefore read the echoed submission first and
  // fall back to the stored row, so a validation error hands the editor their
  // own input back rather than a blank form.
  const echoed = state.values;
  const def = (name: string, fallback: string | number | null | undefined): string | number =>
    echoed?.[name] ?? fallback ?? '';

  return (
    <>
      <div className="admin-main__head">
        <h1>{isNew ? 'Новый застройщик' : dev.name}</h1>
        <Link href="/admin/developers" className="admin-btn admin-btn--ghost">
          ← К списку
        </Link>
      </div>

      <form action={action} className="admin-form">
        <input type="hidden" name="id" value={dev?.id ?? 'new'} />

        <div className="admin-row">
          <div className="admin-field">
            <label htmlFor="d-name">Название</label>
            <input
              id="d-name"
              name="name"
              type="text"
              defaultValue={def('name', dev?.name ?? '')}
              required
            />
          </div>
          <div className="admin-field">
            <label htmlFor="d-slug">Slug (в URL)</label>
            <input
              id="d-slug"
              name="slug"
              type="text"
              defaultValue={def('slug', dev?.slug ?? '')}
              required
            />
          </div>
        </div>

        <div className="admin-row">
          <div className="admin-field">
            <label htmlFor="d-legal">Юридическое название</label>
            <input
              id="d-legal"
              name="legalName"
              type="text"
              defaultValue={def('legalName', dev?.legalName ?? '')}
              placeholder="АО СЗ …"
            />
          </div>
          <div className="admin-field">
            <label htmlFor="d-scale">Масштаб</label>
            <select
              id="d-scale"
              name="scale"
              key={`scale-${String(def('scale', dev?.scale ?? 'local'))}`}
              defaultValue={def('scale', dev?.scale ?? 'local')}
            >
              {developerScale.options.map((s) => (
                <option key={s} value={s}>
                  {DEVELOPER_SCALE_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="admin-field">
          <label htmlFor="d-description">Описание</label>
          <textarea
            id="d-description"
            name="description"
            rows={4}
            defaultValue={def('description', dev?.description ?? '')}
            placeholder="Профиль компании, стратегия, специализация…"
          />
        </div>

        <fieldset className="admin-fieldset">
          <legend>Офис</legend>
          <div className="admin-field">
            <label htmlFor="d-office">Адрес офиса</label>
            <input
              id="d-office"
              name="officeAddress"
              type="text"
              defaultValue={def('officeAddress', dev?.officeAddress ?? '')}
              placeholder="Сочи, ул. Яна Фабрициуса, 16"
            />
          </div>
          <div className="admin-row">
            <div className="admin-field">
              <label htmlFor="d-lng">Долгота (lng)</label>
              <input
                id="d-lng"
                name="lng"
                type="number"
                step="any"
                defaultValue={def('lng', office ? office[0] : '')}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="d-lat">Широта (lat)</label>
              <input
                id="d-lat"
                name="lat"
                type="number"
                step="any"
                defaultValue={def('lat', office ? office[1] : '')}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="d-precision">Точность</label>
              <select
                id="d-precision"
                name="geoPrecision"
                key={`geoPrecision-${String(def('geoPrecision', dev?.geoPrecision ?? 'exact'))}`}
                defaultValue={def('geoPrecision', dev?.geoPrecision ?? 'exact')}
              >
                {geoPrecision.options.map((p) => (
                  <option key={p} value={p}>
                    {PRECISION_LABEL[p] ?? p}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="admin-hint">
            Координаты офиса необязательны — заполните обе или оставьте обе пустыми. Компания без
            метки остаётся в каталоге, просто не показывается на карте отдельной точкой.
          </p>
        </fieldset>

        <fieldset className="admin-fieldset">
          <legend>Контакты</legend>
          <div className="admin-field">
            <label htmlFor="d-phones">Телефоны (по одному в строке)</label>
            <textarea
              id="d-phones"
              name="phones"
              rows={3}
              defaultValue={def('phones', (dev?.phones ?? []).join('\n'))}
              placeholder={'8 (800) 222-08-08\n+7 (862) 296-85-29'}
            />
          </div>
          <div className="admin-row">
            <div className="admin-field">
              <label htmlFor="d-email">Email</label>
              <input
                id="d-email"
                name="email"
                type="email"
                defaultValue={def('email', dev?.email ?? '')}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="d-site">Сайт</label>
              <input
                id="d-site"
                name="website"
                type="text"
                defaultValue={def('website', dev?.website ?? '')}
              />
            </div>
          </div>
        </fieldset>

        <fieldset className="admin-fieldset">
          <legend>Опыт и надёжность</legend>
          <p className="admin-hint">
            Все поля необязательны. Пустое значение означает «неизвестно» и так и показывается — не
            нулём.
          </p>
          <div className="admin-row">
            <div className="admin-field">
              <label htmlFor="d-projects">Сдано объектов</label>
              <input
                id="d-projects"
                name="projectsDelivered"
                type="number"
                step="1"
                defaultValue={def('projectsDelivered', dev?.projectsDelivered ?? '')}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="d-area">Построено, м²</label>
              <input
                id="d-area"
                name="builtAreaM2"
                type="number"
                step="any"
                defaultValue={def('builtAreaM2', dev?.builtAreaM2 ?? '')}
              />
            </div>
          </div>
          <div className="admin-row">
            <div className="admin-field">
              <label htmlFor="d-years">Лет на рынке</label>
              <input
                id="d-years"
                name="experienceYears"
                type="number"
                step="1"
                defaultValue={def('experienceYears', dev?.experienceYears ?? '')}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="d-founded">Год основания</label>
              <input
                id="d-founded"
                name="foundedYear"
                type="number"
                step="1"
                defaultValue={def('foundedYear', dev?.foundedYear ?? '')}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="d-erz">Рейтинг ЕРЗ (0–5)</label>
              <input
                id="d-erz"
                name="erzRating"
                type="number"
                step="0.01"
                min="0"
                max="5"
                defaultValue={def('erzRating', dev?.erzRating ?? '')}
              />
            </div>
          </div>
        </fieldset>

        <div className="admin-field">
          <label htmlFor="d-status">Статус</label>
          <select
            id="d-status"
            name="status"
            key={`status-${String(def('status', dev?.status ?? 'draft'))}`}
            defaultValue={def('status', dev?.status ?? 'draft')}
          >
            {developmentStatus.options.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s] ?? s}
              </option>
            ))}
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
        <form action={deleteAction} className="admin-danger-zone">
          <input type="hidden" name="id" value={dev.id} />
          {projectCount > 0 && (
            <p className="admin-hint">
              У застройщика {projectCount} {pluralRu(projectCount, OBJECTS)} — удаление
              заблокировано, пока они существуют.
            </p>
          )}
          {deleteState.error && <p className="admin-error">{deleteState.error}</p>}
          <button
            type="submit"
            className="admin-btn admin-btn--danger"
            disabled={deletePending || projectCount > 0}
          >
            Удалить застройщика
          </button>
        </form>
      )}
    </>
  );
}
