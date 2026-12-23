'use client';

import { useState } from 'react';
import { Arrow } from './Scenery';
import { ART, flights, km, links, type Flight } from './flight';
import { stops } from './stops';

function FlightPrint({ route, reverse }: { route: Flight; reverse: boolean }) {
  const start = reverse ? stops[3] : stops[0];
  const end = reverse ? stops[0] : stops[3];
  return (
    <figure className="exp-print">
      <svg viewBox="900 690 1500 890" aria-hidden="true">
        <image href={`${ART}/relief.webp`} width="2520" height="1840" />
        <path key={`${route.pins.length}-${route.distanceM}-${reverse}`} className="exp-ink"
          d={route.trace} fill="none" stroke="var(--sun)" strokeWidth="7" strokeLinecap="round"
          pathLength="1" strokeDasharray="1" style={{ strokeDashoffset: reverse ? -2 : 0 }} />
        {route.legs.map(({ x, y }, i) => (
          <circle key={x} cx={x} cy={y} r={i === (reverse ? route.legs.length - 1 : 0) ? 21 : 15}
            fill={i === (reverse ? 0 : route.legs.length - 1) ? 'var(--snow)' : 'var(--sun)'}
            stroke="var(--sea)" strokeWidth="5" />
        ))}
      </svg>
      <figcaption aria-live="polite" aria-atomic="true">
        <span>{start.short} — {end.short}</span>
        <strong>{km(route.distanceM)} <span>· {route.seconds} с</span></strong>
        <svg className="exp-mini-profile" viewBox="0 0 300 48" aria-hidden="true">
          <path transform={reverse ? 'translate(300 0) scale(-1 1)' : undefined}
            d={route.graph} stroke="var(--sun)" strokeWidth="1.7" fill="none" />
        </svg>
      </figcaption>
    </figure>
  );
}

export function RouteDesigner() {
  const [mask, setMask] = useState(3);
  const [reverse, setReverse] = useState(false);
  const route = flights[mask]!;
  const href = links(route, reverse);
  return (
    <section className="exp-editor" id="flight-editor" aria-labelledby="editor-heading">
      <div className="exp-editor-title">
        <div className="exp-tag">Редактор полёта</div>
        <h2 id="editor-heading">Теперь маршрут <em>выбираете вы</em></h2>
        <p>Меняйте остановки и направление полёта. Чтобы пройти или проехать этот путь, выберите способ передвижения на карте.</p>
        <div className="exp-switches" role="group" aria-label="Промежуточные остановки">
          {[1, 2].map(flag => (
            <button type="button" key={flag} aria-pressed={Boolean(mask & flag)}
              onClick={() => setMask(current => current ^ flag)}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"
                stroke="currentColor" strokeWidth="1.6" fill="none">
                <path d={mask & flag ? 'm2 8 4 4 8-8' : 'M2 8h12M8 2v12'} />
              </svg>
              {stops[flag]!.name}
            </button>
          ))}
          <button type="button" aria-pressed={reverse} aria-label="Развернуть маршрут"
            title="Развернуть маршрут" onClick={() => setReverse(v => !v)}>
            <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"
              stroke="currentColor" strokeWidth="1.6" fill="none">
              <path d="M2 7h19l-5-5M22 17H3l5 5" />
            </svg>
          </button>
        </div>
      </div>
      <FlightPrint route={route} reverse={reverse} />
      <div className="exp-actions">
        <a className="exp-primary" href={href.game}>В полёт <Arrow /></a>
        <a className="exp-link" href={href.plan}>Открыть на карте</a>
      </div>
    </section>
  );
}
