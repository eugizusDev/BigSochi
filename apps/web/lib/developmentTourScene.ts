import * as THREE from 'three';
import { sunAt } from '@bigsochi/ui';
import type { DevelopmentArchitecture, TourViewpoint } from './developmentArchitecture';
import { buildFromPlan, type TourModel } from './developmentPlanMassing';
import type { DevelopmentPlan } from './developmentPlans';
import { buildSchematic } from './developmentSchematic';
import { createMaterials } from './developmentTourKit';

// The 3D tour: renderer, light, camera. The model comes from real footprints on
// the real relief where they are known, otherwise from the schematic massing.

/** Light is shown for the summer solstice, the longest day. */
export const SUN_DAY = '2026-06-21';

export type TourController = {
  readonly flyToStop: (index: number) => void;
  readonly setSunHour: (hour: number) => void;
  readonly setAutoTour: (enabled: boolean) => void;
  readonly resize: () => void;
  readonly dispose: () => void;
};

export type TourCallbacks = {
  readonly onStopChange?: (index: number) => void;
  readonly onAutoTourChange?: (enabled: boolean) => void;
};

type SunDirection = { readonly azimuth: number; readonly elevation: number };

/** Radians: azimuth clockwise from north. Without a plan there is no north, so the arc is illustrative. */
function sunDirection(hour: number, plan: DevelopmentPlan | null): SunDirection {
  if (plan) return sunAt(SUN_DAY, hour, plan.origin);
  const t = Math.max(0, Math.min(1, (hour - 6.5) / 13.5));
  return { azimuth: Math.PI * (1.65 - t * 1.3), elevation: Math.sin(t * Math.PI) * 1.05 };
}

function buildModel(
  arch: DevelopmentArchitecture,
  plan: DevelopmentPlan | null,
  mats: ReturnType<typeof createMaterials>,
  ground: THREE.Material,
): TourModel {
  if (plan) return buildFromPlan(plan, arch.slug, arch.landscape.setting, mats, ground);
  return { ...buildSchematic(arch, mats), groundAt: () => 0 };
}

function planPalette({ facade }: DevelopmentPlan) {
  const { base, accent, glass, roofColor } = facade;
  return { wall: base, trim: base, accent, glass, roof: roofColor };
}

export function mountDevelopmentTour(
  canvas: HTMLCanvasElement,
  arch: DevelopmentArchitecture,
  plan: DevelopmentPlan | null,
  callbacks: TourCallbacks = {},
): TourController {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const skyColor = new THREE.Color('#c8dce8');
  scene.background = skyColor;

  const camera = new THREE.PerspectiveCamera(44, 1, 1, 900);

  const hemiLight = new THREE.HemisphereLight('#e7f2fa', '#4c5f47', 0.85);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#fff4de', 2.0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1536, 1536);
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const mats = createMaterials(plan ? { ...arch.palette, ...planPalette(plan) } : arch.palette);
  const groundMaterial = new THREE.MeshStandardMaterial({ color: arch.palette.ground, roughness: 0.95 });
  const { root, radius, maxHeight, groundAt } = buildModel(arch, plan, mats, groundMaterial);
  scene.add(root);

  // Shadows and haze follow the size of the site.
  const reach = Math.max(120, radius * 1.3);
  const sunDistance = Math.max(190, reach * 1.6);
  Object.assign(sunLight.shadow.camera, {
    left: -reach, right: reach, top: reach, bottom: -reach, near: 10, far: sunDistance + reach * 2,
  });
  sunLight.shadow.camera.updateProjectionMatrix();
  scene.fog = new THREE.Fog(skyColor.getHex(), Math.max(180, radius * 3), Math.max(440, radius * 7));
  camera.far = Math.max(900, radius * 9);

  // Camera spherical orbit state
  const current = { azimuth: 0.65, elevation: 0.58, distance: radius * 1.4, targetY: maxHeight * 0.25 };
  const target = { ...current };

  const stopToSpherical = (stop: TourViewpoint) => ({
    azimuth: (stop.azimuthDeg * Math.PI) / 180,
    elevation: (stop.elevationDeg * Math.PI) / 180,
    distance: Math.max(32, radius * stop.distanceScale + maxHeight * 0.45),
    targetY: Math.max(4, maxHeight * stop.targetYFactor),
  });

  const initialStop = arch.tourStops[0];
  if (initialStop) {
    Object.assign(current, stopToSpherical(initialStop));
    Object.assign(target, current);
  }

  let activeStop = 0;
  let autoTour = false;
  let autoTimer = 0;
  let sunHour = 14.5;
  let disposed = false;
  let rafId = 0;

  const updateSun = (hour: number) => {
    sunHour = Math.max(6.5, Math.min(21.5, hour));
    const { azimuth, elevation } = sunDirection(sunHour, plan);
    const lift = Math.max(0.05, elevation);
    sunLight.position.set(
      Math.sin(azimuth) * Math.cos(lift) * sunDistance,
      Math.sin(lift) * sunDistance,
      -Math.cos(azimuth) * Math.cos(lift) * sunDistance,
    );

    const daylight = Math.max(0, Math.min(1, Math.sin(elevation) / 0.87));
    const isDusk = sunHour >= 18.5 || sunHour <= 7.5;
    const nightFactor = sunHour >= 19.5 ? Math.min(1, (sunHour - 19.5) / 1.5) : 0;

    // Interpolate sky, light warmth, and architectural night window glow
    const daySky = new THREE.Color('#c7dde9');
    const goldenSky = new THREE.Color('#e8b888');
    const nightSky = new THREE.Color('#0c2430');
    const blendedSky = daySky
      .clone()
      .lerp(goldenSky, isDusk ? Math.min(1, 1 - daylight * 1.6) : 0)
      .lerp(nightSky, nightFactor);

    scene.background = blendedSky;
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(blendedSky);
    }

    sunLight.intensity = Math.max(0.22, daylight * 2.15);
    sunLight.color.set(isDusk ? '#ffd09c' : '#fff7e8');
    hemiLight.intensity = 0.35 + daylight * 0.55;
    mats.glass.emissiveIntensity = nightFactor * 0.92 + (isDusk ? 0.18 : 0);
    mats.lampGlow.emissiveIntensity = 0.15 + nightFactor * 1.8;
  };
  updateSun(sunHour);

  const resize = () => {
    const parent = canvas.parentElement;
    if (!parent) return;
    const w = Math.max(1, parent.clientWidth);
    const h = Math.max(1, parent.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();

  const flyToStop = (index: number) => {
    const stop = arch.tourStops[index];
    if (!stop) return;
    activeStop = index;
    Object.assign(target, stopToSpherical(stop));
    callbacks.onStopChange?.(index);
  };

  const setAutoTour = (enabled: boolean) => {
    autoTour = enabled;
    autoTimer = 0;
    callbacks.onAutoTourChange?.(enabled);
  };

  // --- Pointer & wheel orbit controls ---
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  const onPointerDown = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    if (autoTour) setAutoTour(false);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    target.azimuth -= dx * 0.0065;
    target.elevation = Math.max(0.11, Math.min(1.38, target.elevation + dy * 0.0055));
  };
  const onPointerUp = (e: PointerEvent) => {
    dragging = false;
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (autoTour) setAutoTour(false);
    target.distance = Math.max(24, Math.min(radius * 2.6, target.distance * (1 + e.deltaY * 0.001)));
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  let lastTime = performance.now();
  const animate = (now: number) => {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (autoTour && !dragging) {
      target.azimuth += dt * 0.16;
      autoTimer += dt;
      if (autoTimer >= 6.5 && arch.tourStops.length > 1) {
        autoTimer = 0;
        const next = (activeStop + 1) % arch.tourStops.length;
        flyToStop(next);
      }
    }

    // Smooth camera damping
    const k = 1 - Math.exp(-dt * 6.5);
    current.azimuth += (target.azimuth - current.azimuth) * k;
    current.elevation += (target.elevation - current.elevation) * k;
    current.distance += (target.distance - current.distance) * k;
    current.targetY += (target.targetY - current.targetY) * k;

    const cx = Math.sin(current.azimuth) * Math.cos(current.elevation) * current.distance;
    const cy = Math.sin(current.elevation) * current.distance + current.targetY;
    const cz = Math.cos(current.azimuth) * Math.cos(current.elevation) * current.distance;
    camera.position.set(cx, Math.max(groundAt(cx, cz) + 3, cy), cz);
    camera.lookAt(0, current.targetY, 0);

    renderer.render(scene, camera);
  };
  rafId = requestAnimationFrame(animate);

  return {
    flyToStop,
    setSunHour: updateSun,
    setAutoTour,
    resize,
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
        }
      });
      Object.values(mats).forEach((m) => m.dispose());
      groundMaterial.dispose();
      renderer.dispose();
      // Browsers keep about 16 live contexts and drop the oldest - the catalogue map.
      renderer.forceContextLoss();
    },
  };
}
