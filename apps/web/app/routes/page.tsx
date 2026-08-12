import type { Metadata } from 'next';
import { computeStarterRoutes } from '../../lib/computeStarterRoutes';
import { RouteBrowser, type BrowserRoute } from '../../components/routes/RouteBrowser';

export const metadata: Metadata = {
  // Bare title - the layout template appends " - BigSochi", so restating the
  // brand here would double it.
  title: 'Маршруты Большого Сочи',
  description:
    'Пешие, велосипедные и автомобильные маршруты по Большому Сочи: Агурские водопады, Красная Поляна, Роза Хутор, Олимпийский парк. Реальные параметры из движка: дистанция, время, набор высоты.',
  alternates: { canonical: '/routes' },
};

// Rendered per-request via the global force-dynamic in app/layout.tsx (the nonce
// CSP forbids static output). Route geometry is cheap to recompute and identical
// until the routing graph is rebuilt, so the lost ISR caching costs little.
export default async function RoutesPage() {
  const tilesUrl = process.env.NEXT_PUBLIC_TILES_URL ?? 'http://localhost:8080/sochi.pmtiles';

  // Computed here, not in the browser: distance, duration and ascent ARE the
  // substance of this page, and a crawler that receives only a JS shell indexes
  // none of it. It also collapses 15 client round-trips into one render.
  const computed = await computeStarterRoutes();
  const routes: BrowserRoute[] = computed.map((r) => ({
    starter: r.starter,
    route: r.kind === 'ok' ? r.route : null,
  }));
  const unavailable = computed.filter((r) => r.kind === 'unavailable').length;

  return (
    <main className="page page--routes">
      {/* Indexable prose: h1 + intro are rendered by the server component so
          search engines get real text, not a JS-only shell. */}
      <header className="routes-head">
        <p className="hero__eyebrow">Маршруты</p>
        <h1 className="routes-head__title">Куда отправиться в Большом Сочи</h1>
        <p className="routes-head__lead">
          Подборка пеших, велосипедных и автомобильных маршрутов - от горных троп
          Красной Поляны до прибрежных парков Адлера. Параметры каждого маршрута
          (дистанция, время, набор высоты) рассчитаны движком с учётом рельефа.
          Выберите маршрут - и откройте его в планировщике, чтобы добавить свои точки.
        </p>
      </header>

      {unavailable > 0 && (
        // Said out loud rather than quietly rendering fewer numbers: a card
        // silently missing its stats reads as a route with no stats.
        <p className="routes-head__notice" role="status">
          У {unavailable} маршрутов не удалось рассчитать параметры - движок был
          недоступен. Названия и описания на месте, цифры появятся после обновления
          страницы.
        </p>
      )}

      <RouteBrowser tilesUrl={tilesUrl} routes={routes} />
    </main>
  );
}
