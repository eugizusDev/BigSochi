import { guide, km, story } from '../landing/flight';
import { photos, photoUrl } from '../../lib/photography';
import './journal-cover.css';

const plate = photos.mountains;
const last = story.legs.length - 1;

function ReliefPlate() {
  return (
    <svg className="folio-map" viewBox="1080 710 1330 885" role="img"
      aria-label="Линия полёта от пляжа Ривьера через Дендрарий и Большой Ахун к Красной Поляне">
      <defs><path id="folio-airway" d={story.trace} pathLength="1" /></defs>
      <use href="#folio-airway" fill="none" stroke="var(--sea)" strokeWidth="10" />
      <use className="folio-trace" href="#folio-airway" fill="none" stroke="var(--sun)"
        strokeWidth="4" strokeDasharray="1" />
      {story.legs.map(({ x, y }, i) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <circle r={i === 0 || i === last ? 13 : 8} fill="var(--sun)" stroke="var(--sea)" strokeWidth="4" />
          {(i === 0 || i === last) && (
            <text y={i === 0 ? 53 : -31} textAnchor="middle">{story.pins[i]!.short}</text>
          )}
        </g>
      ))}
      <g transform="translate(1135 1530)" aria-hidden="true">
        <path d="M0 -10 V0 H112 V-10" fill="none" stroke="var(--snow)" strokeWidth="4" />
        <text y="-20">≈ 5 км</text>
      </g>
    </svg>
  );
}

export function JournalCover({ articleCount }: { articleCount: number }) {
  return (
    <header className="journal-folio">
      <div className="folio-mast brand-tag"><span>BigSochi / Редакция</span><span>Большой Сочи</span></div>
      <div className="folio-spread">
        <div className="folio-heading">
          <p className="brand-tag">Путеводители по Сочи</p>
          <h1>Полевой <em>журнал</em></h1>
          <p className="folio-deck">С берега горы кажутся одной стеной. С Ахуна уже можно различить хребты на пути к Красной Поляне.</p>
          <a className="folio-link" href={guide}>Читать историю полёта <span aria-hidden="true">↗</span></a>
        </div>
        <fieldset className="folio-plate">
          <legend className="folio-sr">Вид обложки журнала</legend>
          <input className="folio-sr" type="radio" name="folio-view" id="folio-photo" defaultChecked />
          <input className="folio-sr" type="radio" name="folio-view" id="folio-relief" />
          <div className="folio-controls">
            <label htmlFor="folio-photo">Фотография</label><label htmlFor="folio-relief">Рельеф</label>
          </div>
          <div className="folio-frame">
            <picture className="folio-photo">
              <source media="(max-width: 520px)" srcSet={photoUrl('mountains', true)} />
              <img src={photoUrl('mountains')} alt={plate.caption} width="1200" height="800" fetchPriority="high" />
            </picture>
            <ReliefPlate />
          </div>
          <div className="folio-caption">
            <a className="folio-credit" href="/features#photo-mountains">{plate.caption} · {plate.author} ↗</a>
            <span className="folio-source">Рельеф SRTM · линия полёта по четырём точкам</span>
          </div>
        </fieldset>
      </div>
      <div className="folio-register">
        <a href="#journal-contents">Содержание <small>{String(articleCount).padStart(2, '0')}</small> ↓</a>
        <div className="folio-profile">
          <svg viewBox="0 -20 300 70" preserveAspectRatio="none" aria-hidden="true">
            <path d={`${story.graph} L300,50 H0 Z`} fill="var(--wash)" />
            <path d={story.graph} fill="none" stroke="var(--pine)" vectorEffect="non-scaling-stroke" />
          </svg>
          <span>Рельеф · {km(story.distanceM).replace(' ', '\u00a0')}</span>
        </div>
      </div>
    </header>
  );
}
