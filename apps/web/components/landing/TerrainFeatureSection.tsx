import { MagneticLink } from '../motion/MagneticLink';
import { TerrainScrollStage } from '../terrain3d/TerrainScrollStage';
import type { HeroPoi } from '../../lib/heroPois';

// Two feature claims - "routes that know the terrain" and "hidden gems in the
// catalogue" - told over ONE pinned 3D scene instead of two static
// illustrations. The scene is the same terrain + marker render the hero used
// to show; see TerrainScrollStage for why it moved here and how the camera
// flight is split across both panels.
//
// Stays a Server Component on purpose, same reasoning as Hero: this copy is
// real content, not decoration, and must be in the shipped HTML for SEO and a
// JS-off reader. Only the pinned 3D layer (a child prop, not a wrapper) needs
// the browser.

type Props = {
  readonly pois: readonly HeroPoi[];
  readonly gemPois: number;
};

// Copy that quotes a catalogue figure builds it here, from the same snapshot
// the hero band prints. Hardcoding "1 200+" would silently go stale the next
// time the importer runs.
function formatApprox(n: number): string {
  if (n < 50) {
    return String(n);
  }
  const step = n >= 1000 ? 100 : 10;
  return `${(Math.floor(n / step) * step).toLocaleString('ru-RU')}+`;
}

export function TerrainFeatureSection({ pois, gemPois }: Props) {
  return (
    <TerrainScrollStage
      pois={pois}
      panelOne={
        <div className="lp-terrain-scroll__card">
          <p className="lp-feature__eyebrow">Планировщик маршрутов</p>
          <h2 className="lp-feature__title">Маршруты, которые знают рельеф</h2>
          <p className="lp-feature__body">
            Кликни две точки на карте - планировщик покажет профиль высот, набор и сброс, и
            выберет тип покрытия: пешеходный, велосипедный или автомобильный. Никаких плоских
            километров.
          </p>
          <MagneticLink href="/plan" className="lp-btn lp-btn--outline" strength={0.2}>
            Открыть планировщик
          </MagneticLink>
        </div>
      }
      panelTwo={
        <div className="lp-terrain-scroll__card">
          <p className="lp-feature__eyebrow">Каталог мест</p>
          <h2 className="lp-feature__title">Скрытые жемчужины региона</h2>
          <p className="lp-feature__body">
            {formatApprox(gemPois)} точек каталога помечены как малоизвестные: водопады без
            асфальтированной дороги, смотровые без вышек телефонии, пещеры без тура. Координаты -
            из OpenStreetMap.
          </p>
          <MagneticLink href="/places" className="lp-btn lp-btn--outline" strength={0.2}>
            Смотреть каталог
          </MagneticLink>
        </div>
      }
    />
  );
}
