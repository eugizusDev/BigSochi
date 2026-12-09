// Shared device gate for every 3D surface on the site.
//
// Extracted from Hero3D once the feature rows grew their own scenes: two copies
// of a rule like "skip 3D under saveData" drift apart, and the one that drifts
// is always the one nobody re-read.
//
// This runs BEFORE any lazy chunk is requested, so a device that cannot render
// the scene never pays to download three.js.

export function canRender3d(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  // The user explicitly asked the browser to conserve. Shipping a decorative
  // 600 KB payload against that instruction is user-hostile.
  if (nav.connection?.saveData) {
    return false;
  }
  // The low-RAM class, where a GPU context plus a heightmap competes with the
  // page itself.
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory < 4) {
    return false;
  }
  if ('gpu' in navigator) {
    return true;
  }
  // WebGL2 alone is still fine: three's WebGPURenderer falls back to a WebGL2
  // backend internally, so the scenes render, just without the compute path.
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}
