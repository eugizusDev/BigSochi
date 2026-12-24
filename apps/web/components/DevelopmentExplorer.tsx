'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CityMap, DevelopmentCard } from '@bigsochi/ui';
import {
  PROPERTY_CLASS_LABEL,
  PROPERTY_CLASS_ORDER,
  formatPriceRub,
  type DevelopmentWithDeveloper,
  type PropertyClass,
  type SochiDistrict,
} from '@bigsochi/domain';
import { MODEL_LEVEL, modelLevelFor } from '../lib/developmentArchitecture';
import { factsFor, formatBuildings } from '../lib/developmentFacts';

const DevelopmentTourModal = dynamic(
  () => import('./developments/DevelopmentTourModal').then((m) => m.DevelopmentTourModal),
  { ssr: false },
);

export type DevelopmentExplorerProps = {
  readonly developments: readonly DevelopmentWithDeveloper[];
  readonly tilesUrl: string;
  readonly catalogAvailable: boolean;
};

const DISTRICTS: readonly SochiDistrict[] = [
  'Центральный',
  'Хостинский',
  'Адлерский',
  'Лазаревский',
  'Сириус',
];

export function DevelopmentExplorer({
  developments,
  tilesUrl,
  catalogAvailable,
}: DevelopmentExplorerProps) {
  const [klass, setKlass] = useState<PropertyClass | null>(null);
  const [district, setDistrict] = useState<SochiDistrict | null>(null);
  const [escrowOnly, setEscrowOnly] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [tourSlug, setTourSlug] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  // Restore deep-linked 3D tour from `?tour=<slug>` on initial mount.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialTour = params.get('tour');
    if (initialTour && factsFor(initialTour) && developments.some((d) => d.slug === initialTour)) {
      setTourSlug(initialTour);
    }
  }, [developments]);

  const openTour = useCallback((slug: string) => {
    setTourSlug(slug);
    const url = new URL(window.location.href);
    url.searchParams.set('tour', slug);
    window.history.replaceState(null, '', url.toString());
  }, []);

  const closeTour = useCallback(() => {
    setTourSlug(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('tour');
    window.history.replaceState(null, '', url.toString());
  }, []);

  const activeTourDevelopment = useMemo(
    () => (tourSlug ? developments.find((d) => d.slug === tourSlug) ?? null : null),
    [developments, tourSlug],
  );

  // Derived during render rather than mirrored into state - the filtered set is
  // a pure function of the filters, and storing it would just be a cache to
  // keep in sync.
  const filtered = useMemo(
    () =>
      developments.filter((d) => {
        if (klass && d.propertyClass !== klass) {
          return false;
        }
        if (district && d.district !== district) {
          return false;
        }
        if (escrowOnly && !d.escrow214) {
          return false;
        }
        return true;
      }),
    [developments, klass, district, escrowOnly],
  );

  // Counts come from the FULL set, not the filtered one: a chip that reports
  // how many rows it would yield must not report zero merely because a sibling
  // filter is currently active.
  const countByClass = useMemo(() => {
    const map = new Map<PropertyClass, number>();
    for (const d of developments) {
      map.set(d.propertyClass, (map.get(d.propertyClass) ?? 0) + 1);
    }
    return map;
  }, [developments]);

  const cheapest = useMemo(() => {
    const prices = filtered
      .map((d) => d.priceFromRub)
      .filter((p): p is number => p !== null && p > 0);
    return prices.length > 0 ? Math.min(...prices) : null;
  }, [filtered]);

  // Clicking a map pin scrolls its card into view and highlights it. Without
  // this the popup's "Подробнее" would be a dead end on a page whose whole
  // point is the pairing of pin and dossier.
  const focusCard = (slug: string) => {
    const target = filtered.find((d) => d.slug === slug);
    if (!target) {
      return;
    }
    setHoveredId(target.id);
    const node = listRef.current?.querySelector(`[data-development-id="${target.id}"]`);
    node?.scrollIntoView({ block: 'center' });
  };

  const resetFilters = () => {
    setKlass(null);
    setDistrict(null);
    setEscrowOnly(false);
  };

  const hasFilters = klass !== null || district !== null || escrowOnly;

  return (
    <div className="dev-explorer">
      <aside className="dev-explorer__panel" aria-label="Каталог новостроек">
        <header className="dev-explorer__head">
          <p className="brand-tag">Карта жилья · 3D-модели домов</p>
          <h1 className="dev-explorer__title brand-title">
            Новостройки <em>Большого Сочи</em>
          </h1>
          {catalogAvailable ? (
            <p className="dev-explorer__lead">
              {filtered.length} из {developments.length} объектов
              {cheapest !== null && ` · от ${formatPriceRub(cheapest)}`}
            </p>
          ) : (
            <p className="dev-explorer__lead dev-explorer__lead--warn">
              Каталог временно недоступен - данные не загрузились.
            </p>
          )}
        </header>

        <div className="dev-filters">
          <fieldset className="dev-filters__group">
            <legend className="dev-filters__legend">Класс</legend>
            <div className="dev-filters__chips">
              {PROPERTY_CLASS_ORDER.map((c) => {
                const count = countByClass.get(c) ?? 0;
                if (count === 0) {
                  return null;
                }
                const active = klass === c;
                return (
                  <button
                    key={c}
                    type="button"
                    className={`dev-chip${active ? ' dev-chip--active' : ''}`}
                    aria-pressed={active}
                    onClick={() => setKlass(active ? null : c)}
                  >
                    {PROPERTY_CLASS_LABEL[c]}
                    <span className="dev-chip__count">{count}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="dev-filters__group">
            <legend className="dev-filters__legend">Район</legend>
            <div className="dev-filters__chips">
              {DISTRICTS.map((d) => {
                const active = district === d;
                return (
                  <button
                    key={d}
                    type="button"
                    className={`dev-chip${active ? ' dev-chip--active' : ''}`}
                    aria-pressed={active}
                    onClick={() => setDistrict(active ? null : d)}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <label className="dev-filters__toggle">
            <input
              type="checkbox"
              checked={escrowOnly}
              onChange={(e) => setEscrowOnly(e.target.checked)}
            />
            <span>Только по 214-ФЗ (эскроу)</span>
          </label>

          {hasFilters && (
            <button type="button" className="dev-filters__reset" onClick={resetFilters}>
              Сбросить фильтры
            </button>
          )}
        </div>

        {filtered.length === 0 && catalogAvailable ? (
          <p className="dev-explorer__empty">
            Под выбранные условия не подходит ни один объект. Попробуйте снять часть фильтров.
          </p>
        ) : (
          <ul className="dev-explorer__list" role="list" ref={listRef}>
            {filtered.map((d) => {
              const facts = factsFor(d.slug);
              return (
                <li key={d.id} data-development-id={d.id} id={d.slug}>
                  <DevelopmentCard
                    development={d}
                    isActive={hoveredId === d.id}
                    onHover={setHoveredId}
                    onSelect={facts ? openTour : undefined}
                    onOpenTour={facts ? openTour : undefined}
                    tourLabel={MODEL_LEVEL[modelLevelFor(d.slug)].label}
                    architectureLabel={(facts && formatBuildings(facts)) ?? undefined}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      <div className="dev-explorer__map">
        <CityMap
          tilesUrl={tilesUrl}
          developments={filtered}
          showDevelopments
          highlightDevelopmentId={hoveredId}
          onSelectDevelopment={focusCard}
          initialCenter={[39.85, 43.58]}
          initialZoom={10}
          fitPadding={{ top: 60, right: 60, bottom: 60, left: 60 }}
        />
      </div>

      {activeTourDevelopment && (
        <DevelopmentTourModal development={activeTourDevelopment} onClose={closeTour} />
      )}
    </div>
  );
}
