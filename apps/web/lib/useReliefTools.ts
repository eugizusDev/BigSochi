import { useCallback, useEffect, useMemo, useState } from 'react';
import { haversineM, type LngLat } from '@bigsochi/domain';
import type { ReliefView, SectionEnds, SectionSample, SunMoment } from '@bigsochi/ui';
import { canRender3d } from '../components/hero3d/capability';
import { decodeRelief, encodeRelief } from './reliefUrlState';

const metresBetween = (p: LngLat, q: LngLat) => haversineM([p.lng, p.lat], [q.lng, q.lat]);

/** State of the 3D, contour, section and sun tools, restored from a shared link. */
export function useReliefTools() {
  const [tilt, setTilt] = useState(false);
  const [contours, setContours] = useState(false);
  const [section, setSection] = useState(false);
  const [cut, setCut] = useState<SectionEnds | null>(null);
  const [cursor, setCursor] = useState<LngLat | null>(null);
  const [sun, setSun] = useState<SunMoment | null>(null);

  // Read before any effect can rewrite the address.
  const [link] = useState(() => (typeof window === 'undefined' ? '' : window.location.search));
  // After mount, for the same reason as the shared route: the first client
  // render has to match the server's.
  useEffect(() => {
    const shared = decodeRelief(link);
    // A weak device has no 3D button to leave the view with.
    setTilt(shared.tilt && canRender3d());
    setContours(shared.contours);
    setCut(shared.cut);
    setSection(shared.cut !== null);
    setSun(shared.sun);
  }, [link]);

  const toggleSection = useCallback((on: boolean) => {
    setSection(on);
    if (!on) {
      setCut(null);
      setCursor(null);
    }
  }, []);
  const swap = useCallback(() => setCut((ends) => ends && { a: ends.b, b: ends.a }), []);
  // One tap moves the nearer end: easier than dragging a pin under a thumb.
  const moveNearest = useCallback((point: LngLat) => {
    setCut((ends) => {
      if (!ends) return ends;
      return metresBetween(point, ends.a) <= metresBetween(point, ends.b)
        ? { ...ends, a: point }
        : { ...ends, b: point };
    });
  }, []);
  const follow = useCallback(
    (sample: SectionSample | null) => setCursor(sample?.point ?? null),
    [],
  );

  const view = useMemo<ReliefView>(
    () => ({ tilt, contours, section, cut, cursor, sun }),
    [tilt, contours, section, cut, cursor, sun],
  );
  const query = useMemo(
    () => encodeRelief({ tilt, contours, cut, sun }),
    [tilt, contours, cut, sun],
  );
  return {
    view,
    query,
    setTilt,
    setContours,
    toggleSection,
    setCut,
    swap,
    moveNearest,
    follow,
    setSun,
  };
}
