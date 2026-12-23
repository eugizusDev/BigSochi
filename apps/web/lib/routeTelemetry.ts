import type { ComputedRoute } from '@bigsochi/domain';
import {
  deriveDifficulty,
  formatDistanceKm,
  formatDuration,
  type Difficulty,
} from './routeDifficulty';

export type RouteAlertTone = 'danger' | 'warn' | 'ok';

export type RouteAlert = {
  readonly tone: RouteAlertTone;
  readonly title: string;
  readonly detail: string;
};

export type RouteTelemetrySummary = {
  readonly minElevationM: number;
  readonly maxElevationM: number;
  readonly peakProgress: number;
  readonly peakDistanceM: number;
  readonly maxSlopePct: number;
  readonly ascentPerKm: number;
  readonly difficulty: Difficulty;
  readonly alerts: readonly RouteAlert[];
};

const SLOPE_WINDOW_M = 120;

/**
 * Derives terrain extremes, maximum smoothed grade (%), and condition notices
 * directly from the computed GraphHopper / aerial route profile.
 */
export function analyzeRouteTelemetry(route: ComputedRoute): RouteTelemetrySummary {
  const { profile, distanceM, ascentM, durationS } = route;
  const difficulty = deriveDifficulty(route);
  const distKm = distanceM / 1000;
  const ascentPerKm = distKm > 0 ? ascentM / distKm : 0;

  if (profile.length === 0) {
    return {
      minElevationM: 0,
      maxElevationM: 0,
      peakProgress: 0,
      peakDistanceM: 0,
      maxSlopePct: 0,
      ascentPerKm,
      difficulty,
      alerts: [
        {
          tone: 'ok',
          title: 'Плоский участок',
          detail: `${formatDistanceKm(distanceM)} км · ${formatDuration(durationS)}`,
        },
      ],
    };
  }

  let minElevationM = Infinity;
  let maxElevationM = -Infinity;
  let peakProgress = 0;
  let peakDistanceM = 0;
  let maxSlopePct = 0;

  for (let i = 0; i < profile.length; i++) {
    const sample = profile[i]!;
    if (sample.elevationM < minElevationM) minElevationM = sample.elevationM;
    if (sample.elevationM > maxElevationM) {
      maxElevationM = sample.elevationM;
      peakProgress = sample.progress;
      peakDistanceM = sample.distanceM;
    }

    // Look ahead across at least SLOPE_WINDOW_M so single-edge DEM noise does not spike.
    for (let j = i + 1; j < profile.length; j++) {
      const ahead = profile[j]!;
      const dx = ahead.distanceM - sample.distanceM;
      if (dx < SLOPE_WINDOW_M && j < profile.length - 1) continue;
      if (dx >= 25) {
        const grade = Math.abs(((ahead.elevationM - sample.elevationM) / dx) * 100);
        if (grade <= 45 && grade > maxSlopePct) maxSlopePct = grade;
      }
      break;
    }
  }

  const alerts: RouteAlert[] = [];
  if (maxElevationM >= 1500) {
    alerts.push({
      tone: 'danger',
      title: `Высокогорье · ${Math.round(maxElevationM)} м`,
      detail: 'Возможны резкие перепады погоды и сильный ветер на гребне',
    });
  }
  if (maxSlopePct >= 16) {
    alerts.push({
      tone: maxSlopePct >= 22 ? 'danger' : 'warn',
      title: `Крутой уклон до ${Math.round(maxSlopePct)}%`,
      detail: 'Затяжной участок с высоким градиентом — проверьте точку на профиле',
    });
  }
  if (difficulty === 'hard' && alerts.length === 0) {
    alerts.push({
      tone: 'warn',
      title: 'Высокая нагрузка',
      detail: `Набор ${Math.round(ascentPerKm)} м/км · ${formatDuration(durationS)} в пути`,
    });
  }
  if (alerts.length === 0) {
    alerts.push({
      tone: 'ok',
      title: difficulty === 'medium' ? 'Умеренный рельеф' : 'Спокойный профиль',
      detail: `Перепад ${Math.round(minElevationM)}–${Math.round(maxElevationM)} м · ${Math.round(ascentPerKm)} м/км`,
    });
  }

  return {
    minElevationM,
    maxElevationM,
    peakProgress,
    peakDistanceM,
    maxSlopePct,
    ascentPerKm,
    difficulty,
    alerts,
  };
}
