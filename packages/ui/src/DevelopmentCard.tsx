'use client';

import {
  formatPriceRub,
  formatAreaRange,
  PROPERTY_CLASS_LABEL,
  PROPERTY_TYPE_LABEL,
  type DevelopmentWithDeveloper,
} from '@bigsochi/domain';
import { developmentClassColor } from './developmentLayers';

export type DevelopmentCardProps = {
  readonly development: DevelopmentWithDeveloper;
  // Hover wiring for the card <-> map highlight link.
  readonly onHover?: (id: string | null) => void;
  readonly onSelect?: (slug: string) => void;
  readonly onOpenTour?: (slug: string) => void;
  /** Says how well the 3D model is backed by documents. */
  readonly tourLabel?: string;
  readonly architectureLabel?: string;
  readonly isActive?: boolean;
};

// One development, rendered as a compact dossier. The field order is the order
// a buyer actually triages by: class and price first (does this bracket apply
// to me at all), then who is building it, then where, then the caveats.
export function DevelopmentCard({
  development: d,
  onHover,
  onSelect,
  onOpenTour,
  tourLabel = 'Условная 3D-модель',
  architectureLabel,
  isActive = false,
}: DevelopmentCardProps) {
  const priceFrom = formatPriceRub(d.priceFromRub);
  const priceTo = formatPriceRub(d.priceToRub);
  const areas = formatAreaRange(d.areaMinM2, d.areaMaxM2);
  const tone = developmentClassColor(d.propertyClass);

  // "от 6,6 млн ₽ - 26,7 млн ₽" reads badly; a real band drops the "от".
  const priceLabel =
    priceFrom && priceTo
      ? `${priceFrom} – ${priceTo}`
      : priceFrom
        ? `от ${priceFrom}`
        : 'Цена по запросу';

  const status = d.isCompleted
    ? 'Сдан'
    : d.readinessPercent !== null
      ? `Готовность ${d.readinessPercent}%`
      : d.deadline
        ? `Срок: ${d.deadline}`
        : null;

  return (
    <article
      className={`dev-card${isActive ? ' dev-card--active' : ''}`}
      style={{ '--dev-tone': tone } as React.CSSProperties}
      onMouseEnter={() => onHover?.(d.id)}
      onMouseLeave={() => onHover?.(null)}
    >
      <header className="dev-card__head">
        <span className="dev-card__class">{PROPERTY_CLASS_LABEL[d.propertyClass]}</span>
        <span className="dev-card__type">{PROPERTY_TYPE_LABEL[d.propertyType]}</span>
        {d.starRating !== null && (
          <span className="dev-card__stars" aria-label={`${d.starRating} звёзд`}>
            {'★'.repeat(d.starRating)}
          </span>
        )}
      </header>

      <h3 className="dev-card__title">
        {onSelect ? (
          <button type="button" className="dev-card__link" onClick={() => onSelect(d.slug)}>
            {d.name}
          </button>
        ) : (
          d.name
        )}
      </h3>

      <p className="dev-card__developer">{d.developerName}</p>

      <p className="dev-card__price">{priceLabel}</p>

      <dl className="dev-card__facts">
        {areas && (
          <div className="dev-card__fact">
            <dt>Площади</dt>
            <dd>{areas}</dd>
          </div>
        )}
        <div className="dev-card__fact">
          <dt>Район</dt>
          <dd>{d.locality ? `${d.district} · ${d.locality}` : d.district}</dd>
        </div>
        {status && (
          <div className="dev-card__fact">
            <dt>Статус</dt>
            <dd>{status}</dd>
          </div>
        )}
        {d.hotelOperator && (
          <div className="dev-card__fact">
            <dt>Оператор</dt>
            <dd>{d.hotelOperator}</dd>
          </div>
        )}
      </dl>

      <p className="dev-card__address">{d.address}</p>

      {architectureLabel && <p className="dev-card__arch">{architectureLabel}</p>}

      <footer className="dev-card__foot">
        {onOpenTour && (
          <button
            type="button"
            className="dev-card__tour-btn"
            onClick={() => onOpenTour(d.slug)}
          >
            {tourLabel}
          </button>
        )}
        {/* 214-ФЗ escrow is the strongest buyer-protection signal on this
            market, so it earns a badge rather than a line in a fact list. */}
        {d.escrow214 && (
          <span
            className="dev-card__badge dev-card__badge--escrow"
            title="Продажи по 214-ФЗ через эскроу-счета"
          >
            214-ФЗ · эскроу
          </span>
        )}
        {d.geoPrecision !== 'exact' && (
          <span
            className="dev-card__badge dev-card__badge--approx"
            title="Координата определена с точностью до улицы"
          >
            ~ координата
          </span>
        )}
      </footer>

      {d.dataNote && <p className="dev-card__note">{d.dataNote}</p>}
    </article>
  );
}
