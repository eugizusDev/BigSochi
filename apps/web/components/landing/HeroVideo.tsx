'use client';

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';

// Cinematic hero background: a muted, looping render of the region that plays
// behind the headline. It sits in the same slot the WebGPU terrain used to
// occupy and layers on top of HeroAtmosphere (the CSS gradient), so every
// failure path - JS off, video blocked, reduced motion - lands on the poster
// frame or, below that, the gradient that always shipped.
//
// The markup is identical on server and client (no conditional rendering) so
// there is no hydration mismatch; reduced-motion handling and the fade-in both
// happen in an effect after mount.
export function HeroVideo() {
  const ref = useRef<HTMLVideoElement | null>(null);
  const reduced = useReducedMotion();
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const v = ref.current;
    if (!v) {
      return;
    }
    // preload="auto" can fire loadeddata BEFORE hydration attaches onLoadedData,
    // so the fade-in event is missed and the clip stays at opacity 0. Reconcile
    // from readyState (>= HAVE_CURRENT_DATA) so it reveals either way.
    if (v.readyState >= 2) {
      setLoaded(true);
    }
    // Honour the OS "reduce motion" setting: hold on the poster frame rather
    // than looping video. A paused <video> shows its poster, so this needs no
    // separate image element.
    if (reduced) {
      v.pause();
      return;
    }
    // Some engines need an explicit play() call when autoplay is gated by a
    // permission policy; swallow the rejection (autoplay of a muted video is
    // allowed, but a rejected promise must not surface as an unhandled error).
    v.play().catch(() => {});
  }, [reduced]);

  return (
    <div className="lp-hero-video" aria-hidden="true">
      <video
        ref={ref}
        className={`lp-hero-video__media${loaded ? ' is-loaded' : ''}`}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        poster="/hero/hero-poster.jpg"
        onLoadedData={() => setLoaded(true)}
      >
        <source src="/hero/hero.mp4" type="video/mp4" />
      </video>
    </div>
  );
}
