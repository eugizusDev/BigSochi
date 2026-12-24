'use client';

import { useEffect, useState } from 'react';
import type { LngLat } from '@bigsochi/domain';
import { demArchive } from './demProtocol';
import { DEM_BOUNDS, SURVEY_BOUNDS } from './demSource';
import { sectionLine, terrainSection, type SectionEnds, type TerrainSection } from './section';

export type SectionState = {
  readonly status: 'loading' | 'ready' | 'failed';
  /** Kept while the next one loads, so dragging never blanks the chart. */
  readonly section: TerrainSection | null;
  /** True where only the coarse regional heights exist. */
  readonly coarse: boolean;
};

const within = ({ lng, lat }: LngLat, west: number, south: number, east: number, north: number) =>
  lng >= west && lng <= east && lat >= south && lat <= north;

const inSurvey = (p: LngLat) =>
  within(p, SURVEY_BOUNDS.west, SURVEY_BOUNDS.south, SURVEY_BOUNDS.east, SURVEY_BOUNDS.north);

/** Whether the archive knows the ground at a point at all. */
export const hasRelief = (p: LngLat): boolean => within(p, ...DEM_BOUNDS);

// Fewer, coarser tiles on long lines: the chart is about a thousand pixels wide.
function zoomFor(lengthM: number, coarse: boolean): number {
  if (coarse) return 9;
  if (lengthM < 45_000) return 12;
  return lengthM < 90_000 ? 11 : 10;
}

export function useTerrainSection(cut: SectionEnds | null): SectionState {
  const [state, setState] = useState<SectionState>({
    status: 'loading',
    section: null,
    coarse: false,
  });

  useEffect(() => {
    if (!cut) {
      setState({ status: 'loading', section: null, coarse: false });
      return;
    }
    let current = true;
    const line = sectionLine(cut.a, cut.b);
    const coarse = !inSurvey(cut.a) || !inSurvey(cut.b);
    demArchive()
      .sample(line.points, zoomFor(line.lengthM, coarse))
      .then((heights) => {
        if (current) setState({ status: 'ready', section: terrainSection(line, heights), coarse });
      })
      .catch((error: unknown) => {
        if (!current) return;
        console.error('[relief] section unavailable:', error);
        setState((previous) => ({ ...previous, status: 'failed' }));
      });
    return () => {
      current = false;
    };
  }, [cut]);

  return state;
}
