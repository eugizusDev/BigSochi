// Hero stays a Server Component: the figures come from the DB and must be in
// the shipped HTML for SEO and for a JS-off reader. Motion is layered on via
// client leaf components (RevealLine / CountUp / MagneticLink / HeroAtmosphere)
// rather than by making the whole hero client-side - the text is content, the
// animation is decoration, and only the decoration needs the browser.

import { Reveal, RevealLine } from '../motion/Reveal';
import { CountUp } from '../motion/CountUp';
import { MagneticLink } from '../motion/MagneticLink';
import { HeroAtmosphere } from './HeroAtmosphere';
import { Hero3D } from '../hero3d/Hero3D';
import type { HeroPoi } from '../../lib/heroPois';

type Props = {
  readonly totalPois: number;
  readonly gemPois: number;
  // Measured from the catalogue, not asserted. null when no published row
  // carries an elevation - then the stat is omitted rather than guessed.
  readonly maxElevationM: number | null;
  /** Marker set for the 3D terrain. Empty is a valid state - the hero degrades. */
  readonly pois?: readonly HeroPoi[];
};

export function Hero({ totalPois, gemPois, maxElevationM, pois = [] }: Props) {
  return (
    <header className="lp-hero">
      {/* Two atmosphere layers, deliberately both mounted. HeroAtmosphere is the
          CSS gradient that has always shipped and needs no GPU; Hero3D fades the
          real terrain in on top of it only once the DEM has actually decoded. So
          every failure path - no WebGPU, no WebGL2, saveData, dead tiles, JS off
          - lands on a design that was already finished. */}
      <HeroAtmosphere />
      <Hero3D pois={pois} />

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
