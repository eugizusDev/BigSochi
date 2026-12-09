'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

// Ambient looping footage behind the hero headline. The 3D terrain that used
// to live here moved DOWN into TerrainScrollStage, which pins a bigger version
// of the same scene behind the next two sections - this layer's only job now
// is atmosphere, not data.
//
// Two ways this degrades to a still image, both deliberate:
//   - prefers-reduced-motion: the reader asked for no motion, and a video IS
//     motion - there is no "reduced" version of autoplay footage, so it never
//     mounts and the poster frame (painted natively, before hydration) stands
//     in for it permanently.
//   - Save-Data: the reader's browser is asking every site on the connection
//     to conserve bandwidth. Autoplaying ~4.4 MB against that ask is the same
//     user-hostile move canRender3d refuses for the WebGPU scene.
//
// HeroAtmosphere (the CSS gradient) stays mounted underneath in every case, so
// a reader who gets neither video nor the fallback poster still sees a
// designed background rather than a blank one.

const POSTER_SRC = '/hero/hero-poster.jpg';
const VIDEO_SRC = '/hero/hero-video.mp4';

function isSaveData(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  return Boolean(nav.connection?.saveData);
}

export function HeroVideo() {
  const reduced = useReducedMotion();
  const [saveData, setSaveData] = useState(false);
  const [ready, setReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Read once on mount, not during render: navigator is unavailable on the
  // server, and this is a device fact that cannot change mid-session anyway.
  useEffect(() => {
    setSaveData(isSaveData());
  }, []);

  if (reduced || saveData) {
    return (
      <div className="lp-hero-video" aria-hidden="true">
        <img
          className="lp-hero-video__poster"
          src={POSTER_SRC}
          alt=""
          width={1280}
          height={720}
        />
      </div>
    );
  }

  return (
    <div className="lp-hero-video" aria-hidden="true">
      {/* The poster attribute paints natively before hydration - the crossfade
          below is a polish layer over an already-complete first frame, not a
          gate the reader waits through. */}
      <motion.video
        ref={videoRef}
        className="lp-hero-video__el"
        src={VIDEO_SRC}
        poster={POSTER_SRC}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        initial={{ opacity: 0 }}
        animate={{ opacity: ready ? 1 : 0 }}
        transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        onCanPlay={() => setReady(true)}
      />
    </div>
  );
}
