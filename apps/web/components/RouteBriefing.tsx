'use client';

import { useMemo } from 'react';
import type { ComputedRoute } from '@bigsochi/domain';
import { DIFFICULTY_LABEL, formatDistanceKm } from '../lib/routeDifficulty';
import { analyzeRouteTelemetry } from '../lib/routeTelemetry';

type Props = {
  readonly route: ComputedRoute;
  readonly collapsed: boolean;
  readonly playing: boolean;
  readonly onToggleCollapse: () => void;
  readonly onSeekPeak: (progress: number) => void;
  readonly onTogglePlay: () => void;
};

/**
 * Floating tactical route-briefing card modeled on the HUD alert rail pattern:
 * surfaces real terrain alerts (high altitude, steep grade), peak telemetry,
 * and one-click actions without obscuring the route line.
 */
export function RouteBriefing({
  route,
  collapsed,
  playing,
  onToggleCollapse,
  onSeekPeak,
  onTogglePlay,
}: Props) {
  const telemetry = useMemo(() => analyzeRouteTelemetry(route), [route]);
  const primary = telemetry.alerts[0]!;
  const peakKm = formatDistanceKm(telemetry.peakDistanceM);

  return (
    <aside
      className={`briefing${collapsed ? ' briefing--collapsed' : ''}`}
      aria-label="Сводка условий маршрута"
    >
      <button
        type="button"
        className="briefing__head"
        aria-expanded={!collapsed}
        onClick={onToggleCollapse}
      >
        <span className="briefing__title-wrap">
          <span className={`briefing__dot briefing__dot--${primary.tone}`} aria-hidden="true" />
          <span className="briefing__title">Сводка трассы</span>
        </span>
        <span className={`briefing__diff briefing__diff--${telemetry.difficulty}`}>
          {DIFFICULTY_LABEL[telemetry.difficulty]}
        </span>
        <span className="briefing__chevron" aria-hidden="true">
          {collapsed ? '▾' : '▴'}
        </span>
      </button>

      {!collapsed && (
        <div className="briefing__body">
          {telemetry.alerts.map((alert) => (
            <div key={alert.title} className={`briefing__alert briefing__alert--${alert.tone}`}>
              <p className="briefing__alert-title">
                <span className={`briefing__dot briefing__dot--${alert.tone}`} aria-hidden="true" />
                {alert.title}
              </p>
              <p className="briefing__alert-detail">{alert.detail}</p>
            </div>
          ))}

          <ul className="briefing__timeline">
            <li>
              <button
                type="button"
                className="briefing__stop"
                onClick={() => onSeekPeak(telemetry.peakProgress)}
                title="Показать высшую точку на карте"
              >
                <span className="briefing__stop-label">Высшая точка · {peakKm} км</span>
                <strong className="briefing__stop-val">
                  {Math.round(telemetry.maxElevationM).toLocaleString('ru-RU')} м
                </strong>
              </button>
            </li>
            <li className="briefing__stop briefing__stop--static">
              <span className="briefing__stop-label">Макс. уклон / набор</span>
              <strong className="briefing__stop-val">
                {Math.round(telemetry.maxSlopePct)}% · {Math.round(telemetry.ascentPerKm)} м/км
              </strong>
            </li>
          </ul>

          <button type="button" className="briefing__action" onClick={onTogglePlay}>
            <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              {playing ? (
                <path d="M3 2h3.5v12H3zm6.5 0H13v12H9.5z" />
              ) : (
                <path d="M3.5 2v12L14 8z" />
              )}
            </svg>
            {playing ? 'Остановить просмотр' : 'Пройти по треку на карте'}
          </button>
        </div>
      )}
    </aside>
  );
}
