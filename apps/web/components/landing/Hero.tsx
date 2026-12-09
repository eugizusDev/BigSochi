// Hero stays a Server Component: the figures come from the DB and must be in
// the shipped HTML for SEO and for a JS-off reader. Motion is layered on via
// client leaf components (RevealLine / CountUp / MagneticLink / HeroAtmosphere)
// rather than by making the whole hero client-side - the text is content, the
// animation is decoration, and only the decoration needs the browser.

import { Reveal, RevealLine } from '../motion/Reveal';
import { CountUp } from '../motion/CountUp';
import { MagneticLink } from '../motion/MagneticLink';
import { HeroAtmosphere } from './HeroAtmosphere';
import { HeroVideo } from './HeroVideo';

type Props = {
  readonly totalPois: number;
  readonly gemPois: number;
  // Measured from the catalogue, not asserted. null when no published row
  // carries an elevation - then the stat is omitted rather than guessed.
  readonly maxElevationM: number | null;
};

export function Hero({ totalPois, gemPois, maxElevationM }: Props) {
  return (
    <header className="lp-hero">
      {/* Two atmosphere layers, both always mounted. HeroAtmosphere is the CSS
          gradient that paints instantly and needs no network; HeroVideo fades
          the real footage in on top once it can play. So every failure path
          - reduced motion, Save-Data, a slow connection, JS disabled entirely
          - lands on a design that was already finished. The 3D terrain that
          used to render here now lives further down the page, in
          TerrainScrollStage behind the next two sections. */}
      <HeroAtmosphere />
      <HeroVideo />

      <div className="lp-hero__text">
        <Reveal as="p" className="lp-hero__eyebrow" y={12}>
          Большой Сочи
        </Reveal>

        {/* Two masked lines, staggered. The mask is what makes this read as
            typographic craft rather than as a fade - see RevealLine. */}
        <h1 className="lp-hero__title">
          <RevealLine index={0}>От моря</RevealLine>
          <RevealLine index={1}>до вершин</RevealLine>
        </h1>

        <Reveal as="p" className="lp-hero__lead" delay={0.35}>
          Интерактивная карта Большого Сочи: маршруты с учётом рельефа,
          смотровые с точным перепадом высот и места, которые стоит найти.
        </Reveal>

        <Reveal className="lp-hero__actions" delay={0.48}>
          <MagneticLink href="/plan" className="lp-btn lp-btn--primary">
            Построить маршрут
          </MagneticLink>
          <MagneticLink href="/routes" className="lp-btn lp-btn--secondary">
            Готовые маршруты
          </MagneticLink>
        </Reveal>
      </div>

      <Reveal as="div" delay={0.6}>
        <dl className="lp-hero__band" aria-label="Статистика каталога">
          <div className="lp-hero__stat">
            <dt>Мест в каталоге</dt>
            <dd>
              <CountUp value={totalPois} />
            </dd>
          </div>
          <div className="lp-hero__stat">
            <dt>Малоизвестных</dt>
            <dd>
              <CountUp value={gemPois} />
            </dd>
          </div>
          {maxElevationM !== null && (
            <div className="lp-hero__stat">
              <dt>Высшая точка, м</dt>
              <dd>
                <CountUp value={maxElevationM} />
              </dd>
            </div>
          )}
        </dl>
      </Reveal>

      {/* Scroll affordance. Absolute so it does not add layout height; the hero
          is already sized by its content. */}
      <div className="lp-hero__scroll-cue" aria-hidden="true">
        <span className="lp-hero__scroll-line" />
      </div>
    </header>
  );
}
