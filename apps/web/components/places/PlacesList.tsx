'use client';

import { useState } from 'react';
import type { Poi } from '@bigsochi/domain';
import { PoiCard, type LinkedRouteChip } from '@bigsochi/ui/PoiCard';
import { encodeRouteState } from '../../lib/routeUrlState';

type Props = {
  readonly pois: readonly Poi[];
  readonly pageSize: number;
  // Optional per-POI hydrated linked routes. Absent = no routes chip row.
  // Map key is poi.id.
  readonly linkedRoutesByPoi?: ReadonlyMap<string, readonly LinkedRouteChip[]>;
};

function pointHref(poi: Poi) {
  const [lng, lat] = poi.location.coordinates;
  const query = new URLSearchParams(encodeRouteState({ points: [{ lng, lat }], mode: 'foot' }));
  query.set('label', poi.name.slice(0, 70));
  return `/plan?${query}`;
}

const normalize = (s: string) => s.toLowerCase().replaceAll('ё', 'е').trim();

export function PlacesList({ pois, linkedRoutesByPoi, pageSize }: Props) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const term = normalize(query);
  const found = term ? pois.filter(p => normalize(p.name).includes(term)) : pois;
  const visible = found.slice(0, limit);
  return (
    <>
      {pois.length > pageSize && (
        <div className="collection-tools">
          <input type="search" aria-label="Поиск по названию в категории" placeholder="Найти в категории"
            value={query} maxLength={100} onChange={(e) => { setQuery(e.target.value); setLimit(pageSize); }} />
          <span role="status">{found.length
            ? `Показано ${visible.length} из ${found.length.toLocaleString('ru-RU')}`
            : 'Ничего не найдено. Попробуйте другое название.'}</span>
        </div>
      )}
      <ul className="places-list" role="list">
        {visible.map((poi) => (
          <li key={poi.id}>
            <PoiCard poi={poi} href={pointHref(poi)} linkedRoutes={linkedRoutesByPoi?.get(poi.id)} />
          </li>
        ))}
      </ul>
      {found.length > limit && (
        <button type="button" className="brand-action collection-more" onClick={() => setLimit(limit + pageSize)}>
          Показать ещё {Math.min(pageSize, found.length - limit)}
        </button>
      )}
    </>
  );
}
