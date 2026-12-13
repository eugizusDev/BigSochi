// Pure presentational component for rendering a Section[] list.
// Used by both the public /blog/[slug] page and the admin live-preview panel.
// The poiResolver callback decouples DB-backed POI enrichment from layout:
// - public page: resolves slugs to full Poi rows (elevation, coordinates)
// - admin preview: passes undefined (stops render as plain text, no map link)

import type { ReactNode } from 'react';
import type { LngLat } from '@bigsochi/domain';
import Link from 'next/link';
import type { Section, ItineraryStop } from '../../content/articles';

// Minimal resolved POI data the section renderer needs. Using a narrow type
// keeps this component independent from the full Poi domain object.
export type ResolvedPoi = {
  readonly point: LngLat;
  readonly elevationM: number | null;
  readonly plannerHref: string;
};

// Map from poiSlug to resolved data. undefined means "no resolver" (preview).
export type PoiResolver = ReadonlyMap<string, ResolvedPoi> | undefined;

type Props = {
  readonly sections: readonly Section[];
  readonly poiResolver: PoiResolver;
};

function renderStop(
  stop: ItineraryStop,
  index: number,
  poiResolver: PoiResolver,
): ReactNode {
  const poi = stop.poiSlug && poiResolver ? poiResolver.get(stop.poiSlug) : undefined;

  return (
    <li key={index} className="itinerary__stop">
      <div className="itinerary__stop-time" aria-label={`Время: ${stop.time}`}>
        {stop.time}
      </div>
      <div className="itinerary__stop-body">
        <h3 className="itinerary__stop-title">{stop.title}</h3>
        <p className="itinerary__stop-text">{stop.text}</p>
        {poi && (
          <p className="itinerary__stop-facts">
            {poi.elevationM !== null && (
              <span className="itinerary__stop-elev">
                {Math.round(poi.elevationM).toLocaleString('ru-RU')} м над уровнем моря
              </span>
            )}
            <Link href={poi.plannerHref} className="itinerary__stop-link">
              Открыть на карте
            </Link>
          </p>
        )}
      </div>
    </li>
  );
}

// Exhaustive switch: TypeScript will error if a new Section kind is added to
// the union without a matching case here.
function renderSection(
  section: Section,
  index: number,
  poiResolver: PoiResolver,
): ReactNode {
  switch (section.kind) {
    case 'paragraph':
      return (
        <p key={index} className="article__paragraph">
          {section.text}
        </p>
      );

    case 'heading':
      return (
        <h2 key={index} id={`part-${index}`} className="article__heading">
          {section.text}
        </h2>
      );

    case 'itinerary':
      return (
        <section key={index}>
          <h2 id={`part-${index}`} className="article__heading">{section.title}</h2>
          <ol className="itinerary__list" role="list">
            {section.stops.map((stop, i) => renderStop(stop, i, poiResolver))}
          </ol>
        </section>
      );

    case 'list':
      return (
        <section key={index} className="article__list-section">
          <h2 id={`part-${index}`} className="article__heading">{section.title}</h2>
          <ul className="article__bullet-list" role="list">
            {section.items.map((item, i) => (
              <li key={i} className="article__bullet-item">
                {item}
              </li>
            ))}
          </ul>
        </section>
      );

    case 'note':
      return (
        <aside key={index} className="article__note" role="note">
          <p>{section.text}</p>
        </aside>
      );
  }
}

export function ArticleSections({ sections, poiResolver }: Props) {
  return (
    <>
      {sections.map((section, i) => renderSection(section, i, poiResolver))}
    </>
  );
}
