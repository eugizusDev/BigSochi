'use client';

import dynamic from 'next/dynamic';
import type { PaddingOptions } from 'maplibre-gl';
import type { MotionValue } from 'motion/react';
import type {
  Poi,
  PoiCategory,
  LngLat,
  ComputedRoute,
  BasemapId,
  Isochrone,
  DevelopmentWithDeveloper,
} from '@bigsochi/domain';
import type { OverviewRoute, PlaybackTelemetry, ReliefView, SectionEnds, SunState } from '@bigsochi/ui';

// MapLibre touches window at import time, so load the map client-only.
const CityMap = dynamic(() => import('@bigsochi/ui').then((m) => m.CityMap), {
  ssr: false,
  loading: () => <div className="map-skeleton" />,
});

export type MapViewProps = {
  readonly pois: Poi[];
  readonly tilesUrl: string;
  readonly basemap?: BasemapId;
  readonly route?: ComputedRoute | null;
  readonly aerial?: boolean;
  readonly hiddenLayers?: readonly string[];
  readonly waypoints?: readonly LngLat[];
  readonly focusPoint?: LngLat;
  readonly onClickPoint?: (point: LngLat) => void;
  readonly onSelectPoi?: (poiId: string) => void;
  readonly highlightPoiId?: string | null;
  readonly scrubProgress?: number | null;
  readonly isochrone?: Isochrone | null;
  readonly visibleCategories?: readonly PoiCategory[];
  readonly developments?: readonly DevelopmentWithDeveloper[];
  readonly showDevelopments?: boolean;
  readonly onSelectDevelopment?: (slug: string) => void;
  readonly highlightDevelopmentId?: string | null;
  readonly overviewRoutes?: readonly OverviewRoute[];
  readonly overviewCursor?: MotionValue<number | null>;
  readonly overviewTelemetry?: PlaybackTelemetry;
  readonly onSelectOverviewRoute?: (id: string) => void;
  readonly overviewFitKey?: string;
  readonly overviewFlight?: boolean;
  readonly initialCenter?: readonly [number, number];
  readonly initialZoom?: number;
  readonly onRegionChange?: (active: boolean) => PaddingOptions;
  readonly fitPadding?: number | PaddingOptions;
  readonly relief?: ReliefView;
  readonly onCutChange?: (cut: SectionEnds) => void;
  readonly onSunState?: (state: SunState) => void;
};

export function MapView({
  pois,
  tilesUrl,
  basemap = 'schematic',
  route = null,
  aerial = false,
  hiddenLayers,
  waypoints = [],
  focusPoint,
  onClickPoint,
  onSelectPoi,
  highlightPoiId = null,
  scrubProgress = null,
  isochrone = null,
  visibleCategories,
  developments,
  showDevelopments = false,
  onSelectDevelopment,
  highlightDevelopmentId = null,
  overviewRoutes,
  overviewCursor,
  overviewTelemetry,
  onSelectOverviewRoute,
  overviewFitKey,
  overviewFlight,
  initialCenter = [39.92, 43.6],
  initialZoom = 10,
  onRegionChange,
  fitPadding,
  relief,
  onCutChange,
  onSunState,
}: MapViewProps) {
  return (
    <CityMap
      tilesUrl={tilesUrl}
      basemap={basemap}
      pois={pois}
      route={route}
      aerial={aerial}
      hiddenLayers={hiddenLayers}
      waypoints={waypoints}
      focusPoint={focusPoint}
      onClickPoint={onClickPoint}
      onSelectPoi={onSelectPoi}
      highlightPoiId={highlightPoiId}
      scrubProgress={scrubProgress}
      isochrone={isochrone}
      visibleCategories={visibleCategories}
      developments={developments}
      showDevelopments={showDevelopments}
      onSelectDevelopment={onSelectDevelopment}
      highlightDevelopmentId={highlightDevelopmentId}
      overviewRoutes={overviewRoutes}
      overviewCursor={overviewCursor}
      overviewTelemetry={overviewTelemetry}
      onSelectOverviewRoute={onSelectOverviewRoute}
      overviewFitKey={overviewFitKey}
      overviewFlight={overviewFlight}
      initialCenter={initialCenter}
      initialZoom={initialZoom}
      onRegionChange={onRegionChange}
      fitPadding={fitPadding}
      relief={relief}
      onCutChange={onCutChange}
      onSunState={onSunState}
    />
  );
}
