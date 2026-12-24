import {
  formatAreaRange,
  formatPriceRub,
  type DevelopmentWithDeveloper,
} from '@bigsochi/domain';
import { MODEL_LEVEL, modelLevelFor } from '../../lib/developmentArchitecture';
import {
  FACTS_CHECKED_AT,
  factsFor,
  formatBuildings,
  type DevelopmentFacts,
} from '../../lib/developmentFacts';
import { sourcesFor } from '../../lib/developmentDocuments';
import { encodeRouteState } from '../../lib/routeUrlState';

function normalizeWebsite(raw: string | null): string | null {
  if (!raw) return null;
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

function priceLabel(d: DevelopmentWithDeveloper): string {
  const from = formatPriceRub(d.priceFromRub);
  const to = formatPriceRub(d.priceToRub);
  if (from && to) return `${from} – ${to}`;
  return from ? `от ${from}` : 'Цена по запросу';
}

function specRows(
  d: DevelopmentWithDeveloper,
  facts: DevelopmentFacts | undefined,
): readonly (readonly [string, string])[] {
  const areas = formatAreaRange(d.areaMinM2, d.areaMaxM2);
  return [
    ['Корпуса и этажность', (facts && formatBuildings(facts)) ?? 'Не подтверждены'],
    ...(facts?.siteAreaHa !== undefined
      ? [['Территория', `${facts.siteAreaHa.toLocaleString('ru-RU')} га`] as const]
      : []),
    ...(facts?.architect ? [['Архитектура и дизайн', facts.architect] as const] : []),
    ...(areas ? [['Площади лотов', areas] as const] : []),
    ['Адрес', d.address],
    ['Защита дольщиков', d.escrow214 ? '214-ФЗ · эскроу-счета' : 'Уточняйте у застройщика'],
  ];
}

export function TourDossier({ development: d }: { readonly development: DevelopmentWithDeveloper }) {
  const facts = factsFor(d.slug);
  const [lng, lat] = d.location.coordinates;
  const plannerHref = `/plan?${encodeRouteState({ points: [{ lat, lng }], mode: 'car' })}`;
  const siteHref = normalizeWebsite(d.website);
  const checkedAt = new Date(FACTS_CHECKED_AT).toLocaleDateString('ru-RU', { timeZone: 'UTC' });

  return (
    <aside className="dev-tour__dossier" aria-label="Данные об объекте">
      <div className="dev-tour__dossier-body">
        <p className="dev-tour__price">{priceLabel(d)}</p>

        <dl className="dev-tour__specs">
          {specRows(d, facts).map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>

        {facts && (
          <section className="dev-tour__section">
            <h3>Откуда данные</h3>
            {facts.note && <p className="dev-tour__summary">{facts.note}</p>}
            <ul className="dev-tour__sources">
              {sourcesFor(d.slug).map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noopener noreferrer nofollow">
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
            <p className="dev-tour__disclaimer">
              Сверено {checkedAt} по открытым публикациям. Перед покупкой проверьте проектную
              декларацию на наш.дом.рф.
            </p>
          </section>
        )}

        <div className="dev-tour__cta-row">
          <a href={plannerHref} className="dev-tour__cta dev-tour__cta--primary">
            Маршрут к объекту →
          </a>
          {siteHref && (
            <a href={siteHref} target="_blank" rel="noopener noreferrer" className="dev-tour__cta">
              Сайт застройщика ↗
            </a>
          )}
        </div>

        <p className="dev-tour__disclaimer">{MODEL_LEVEL[modelLevelFor(d.slug)].note}</p>
        {modelLevelFor(d.slug) !== 'schematic' && (
          <p className="dev-tour__disclaimer">
            Контуры зданий: ©{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
              участники OpenStreetMap
            </a>{' '}
            и чертежи или изображения застройщика из источников выше. Рельеф: Copernicus DEM GLO-30.
          </p>
        )}
      </div>
    </aside>
  );
}
