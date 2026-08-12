import type { Metadata } from 'next';
import Link from 'next/link';
import { FEATURES, DATA_SOURCES } from '../../lib/featureList';

export const metadata: Metadata = {
  title: 'Возможности планировщика',
  description:
    'Что умеет BigSochi: маршруты с рельефом GraphHopper, профиль высот со скрабом, изохроны, офлайн-карты и каталог 2 500+ мест Большого Сочи без коммерческих API.',
  alternates: { canonical: '/features' },
};

// One promise per section, modelled on komoot's feature pages.
// No photos in the project yet: layout is typography + colour + structure.
// Icons are inline SVG paths - no external assets, no missing image fallback.

// Path data for each feature id. Drawn on a 24x24 grid, stroke-based.
const FEATURE_ICON: Readonly<Record<string, string>> = {
  'terrain-routing':
    'M3 18 Q7 10 11 13 Q15 16 19 8 M19 8 L22 11 M19 8 L16 11',
  'elevation-profile':
    'M2 18 L6 10 L10 14 L14 6 L18 12 L22 8 M2 21 H22 M8 18 V21 M14 18 V21',
  'multi-waypoint':
    'M12 3 C12 3 8 7 8 10.5 C8 12.9 10 14 12 14 C14 14 16 12.9 16 10.5 C16 7 12 3 12 3Z M12 14 L12 21 M9 21 H15 M5 9 C5 9 2 11 2 13.5 C2 15.5 3.5 16.5 5 16.5 M19 9 C19 9 22 11 22 13.5 C22 15.5 20.5 16.5 19 16.5',
  'poi-search':
    'M11 4 C7.1 4 4 7.1 4 11 C4 14.9 7.1 18 11 18 C14.9 18 18 14.9 18 11 C18 7.1 14.9 4 11 4Z M16 16 L21 21',
  'gem-suggestions':
    'M12 2 L15.09 8.26 L22 9.27 L17 14.14 L18.18 21.02 L12 17.77 L5.82 21.02 L7 14.14 L2 9.27 L8.91 8.26 Z',
  isochrones:
    'M12 12 m-9 0 a9 9 0 0 1 9-9 M12 12 m-6 0 a6 6 0 0 1 6-6 M12 12 m-3 0 a3 3 0 0 1 3-3 M12 3 V1 M21 12 H23 M12 21 V23',
  basemaps:
    'M2 5 L12 2 L22 5 L22 19 L12 22 L2 19 Z M12 2 V22 M2 5 L12 8 L22 5 M2 12 L12 15 L22 12',
  'offline-map':
    'M12 2 C8.7 2 5.8 3.6 4 6.1 L4 6 C2.7 7.5 2 9.4 2 11.5 C2 16.2 5.8 20 10.5 20 L12 20 M15 3.5 C17.5 4.5 19.5 6.5 20.5 9 M17 13 L21 17 L17 21 M21 17 H13',
  'self-hosted':
    'M3 9 L12 4 L21 9 V15 L12 20 L3 15 Z M12 4 V20 M3 9 L12 14 L21 9 M3 15 L12 20 M21 15 L12 20',
};

export default function FeaturesPage() {
  return (
    <main className="page feat-page">
      <header className="feat-head">
        <p className="hero__eyebrow">Возможности</p>
        <h1 className="feat-head__title">
          Что умеет BigSochi
        </h1>
        <p className="feat-head__lead">
          Планировщик маршрутов для Большого Сочи - от горных троп Красной
          Поляны до черноморского побережья. Маршруты считают реальный рельеф,
          карта работает офлайн, а каталог из 2 500 мест собран из открытых
          данных. Никаких коммерческих API, никаких лимитов запросов.
        </p>
      </header>

      <ul className="feat-list" role="list">
        {FEATURES.map((feature) => {
          const iconPath = FEATURE_ICON[feature.id];
          return (
            <li key={feature.id} className="feat-item">
              <div className="feat-item__icon" aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  width="28"
                  height="28"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {iconPath && <path d={iconPath} />}
                </svg>
              </div>
              <div className="feat-item__body">
                <h2 className="feat-item__title">{feature.title}</h2>
                <p className="feat-item__desc">{feature.body}</p>
                {feature.href && (
                  <Link href={feature.href} className="feat-item__link">
                    Попробовать &rarr;
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {/* Attribution is a licence obligation for every OSM/Mapzen derivative
          product, not a footnote. Placed prominently, not hidden in the footer. */}
      <section className="feat-data" aria-labelledby="feat-data-title">
        <h2 className="feat-data__title" id="feat-data-title">
          Источники данных
        </h2>
        <p className="feat-data__lead">
          BigSochi строится на открытых данных и свободном программном
          обеспечении. Ниже - полный список источников с лицензиями. Их
          использование обязывает нас к атрибуции: она здесь, а не спрятана.
        </p>
        <ul className="feat-sources" role="list">
          {DATA_SOURCES.map((src) => (
            <li key={src.id} className="feat-source">
              <div className="feat-source__name">
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="feat-source__link"
                >
                  {src.name}
                </a>
              </div>
              <p className="feat-source__role">{src.role}</p>
              <span className="feat-source__badge">{src.licence}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="feat-cta" aria-label="Призыв к действию">
        <p className="feat-cta__text">
          Все возможности доступны прямо сейчас - без регистрации и загрузки
          приложения.
        </p>
        <Link href="/plan" className="feat-cta__btn">
          Открыть планировщик
        </Link>
      </section>
    </main>
  );
}
