'use client';

import { motion } from 'motion/react';
import type { Poi } from '@bigsochi/domain';
import { elevationColor } from './elevation';
import { poiTone, CATEGORY_LABEL } from './poiVisual';
import { listItem, MOTION } from './motionTokens';

// Server-hydrated linked route stub. Matches @bigsochi/db LinkedRoute so
// callers can pass it straight through. Declared inline to avoid a UI->DB
// package dependency (UI has no DB deps by design).
export type LinkedRouteChip = {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly mode: 'foot' | 'bike' | 'car';
};

export type PoiCardProps = {
  readonly poi: Poi;
  // Featured cards break the grid rhythm (docs/design: hierarchy over uniformity).
  readonly featured?: boolean;
  readonly onHover?: (poiId: string | null) => void;
  readonly onSelect?: (poiId: string) => void;
  readonly href?: string;
  // When present, rendered as chips linking to the route detail. Empty or
  // undefined = no routes row. Kept separate from `poi` because a card that
  // lives inside the map (highlight suggestions) does not resolve linked
  // routes, and the resolution is a server call the caller controls.
  readonly linkedRoutes?: readonly LinkedRouteChip[];
};

// A few facts are worth surfacing as a chip; the rest stay in the detail view.
const FACT_LABELS: Record<string, string> = {
  height_m: 'высота',
  trail_length_m: 'тропа',
  length_m: 'длина',
  bridge_length_m: 'мост',
  tower_height_m: 'башня',
  top_elevation_m: 'верх',
  area_ha: 'площадь',
};

const formatFact = (key: string, value: string | number | boolean): string | null => {
  const label = FACT_LABELS[key];
  if (!label || typeof value !== 'number') {
    return null;
  }
  if (key === 'area_ha') {
    return `${label} ${value} га`;
  }
  return value >= 1000 ? `${label} ${(value / 1000).toFixed(1).replace('.', ',')} км` : `${label} ${value} м`;
};

export function PoiCard({
  poi,
  featured = false,
  onHover,
  onSelect,
  href,
  linkedRoutes,
}: PoiCardProps) {
  const tone = poiTone(poi.category);
  const facts = Object.entries(poi.factualAttrs)
    .map(([k, v]) => formatFact(k, v))
    .filter((f): f is string => f !== null)
    .slice(0, 2);
  const cover = poi.photos[0] ?? null;

  return (
    <motion.article
      variants={listItem}
      whileHover={href ? undefined : { y: -4 }}
      transition={MOTION.spring.micro}
      className={`poi-card poi-card--${tone}${featured ? ' poi-card--featured' : ''}${cover ? ' poi-card--with-cover' : ''}`}
      onMouseEnter={() => onHover?.(poi.id)}
      onMouseLeave={() => onHover?.(null)}
      onFocus={() => onHover?.(poi.id)}
      onBlur={() => onHover?.(null)}
    >
      {href ? (
        <a href={href} className="poi-card__hit" aria-label={`Показать ${poi.name} на карте`} />
      ) : onSelect && (
        <button type="button" className="poi-card__hit" onClick={() => onSelect(poi.id)}>
          <span className="sr-only">Показать {poi.name} на карте</span>
        </button>
      )}

      {cover && (
        // Explicit dimensions per web/performance.md - the browser reserves the
        // slot before the image loads, preventing CLS on the catalogue page.
        // 16:9 (640x360) is the ratio the ui token spacing assumes.
        <div className="poi-card__cover">
          <img
            src={cover.url}
            alt={cover.caption ?? ''}
            width={640}
            height={360}
            loading="lazy"
            decoding="async"
          />
          {cover.credit && <span className="poi-card__credit">{cover.credit}</span>}
        </div>
      )}

      <div className="poi-card__body">
        <header className="poi-card__top">
          <span className="poi-card__category">{CATEGORY_LABEL[poi.category]}</span>
          {poi.elevationM !== null && (
            <span className="poi-card__elev" title="Высота над уровнем моря">
              <span
                className="poi-card__elev-dot"
                style={{ background: elevationColor(poi.elevationM) }}
                aria-hidden="true"
              />
              {Math.round(poi.elevationM)} м
            </span>
          )}
        </header>

        <h3 className="poi-card__name">{poi.name}</h3>
        {href && <span className="point-link" aria-hidden="true">На карте ↗</span>}

        {poi.description !== null && <p className="poi-card__desc">{poi.description}</p>}

        {facts.length > 0 && (
          <ul className="poi-card__facts">
            {facts.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        )}

        {linkedRoutes && linkedRoutes.length > 0 && (
          <div className="poi-card__routes">
            <span className="poi-card__routes-label">Маршруты</span>
            <ul className="poi-card__routes-list">
              {linkedRoutes.map((r) => (
                <li key={r.id}>
                  {/* z-index above poi-card__hit so the chip is actually
                      clickable through the full-card link overlay. Plain <a>
                      instead of next/link to keep this UI package framework-
                      agnostic - the consumer app owns routing. Full-reload is
                      fine for a leaf navigation to a route detail page. */}
                  <a className="poi-card__route-chip" href={`/routes#route-${r.slug}`}>
                    {r.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </motion.article>
  );
}
