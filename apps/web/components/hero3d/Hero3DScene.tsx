'use client';

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Canvas, useFrame, useThree, type RootState, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import {
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import type { HeroPoi } from '../../lib/heroPois';
import { sampleHeightmap, type Heightmap } from '../../lib/terrain/heightmap';
import { getSharedHeightmap } from '../../lib/terrain/sharedHeightmap';
import { TERRAIN_WIDTH, TERRAIN_DEPTH, geoToScene, geoToUv } from '../../lib/terrain/projection';
import { makeMarkerMaterial, makeTerrainMaterial, type TerrainMaterial } from './materials';
import { detectQuality, type QualityProfile } from './quality';

// The renderer factory MUST live at module scope. R3F re-runs `configure()` when
// the `gl` prop identity changes, and an inline arrow is a new identity every
// render - that would construct a fresh WebGPURenderer (and leak its GPUDevice)
// on every parent re-render.
//
// `await renderer.init()` is mandatory: R3F does NOT call it, and
// WebGPURenderer.render() throws if the backend is not initialised. The
// WebGPU -> WebGL2 fallback is handled INSIDE init() by three's own getFallback,
// so there is deliberately no try/catch here for that case.
// The param is typed as EventTarget, not HTMLCanvasElement, on purpose. R3F's
// renderer.d.ts declares its own local `interface OffscreenCanvas extends
// EventTarget {}` stub, so its DefaultGLProps.canvas is a union of the DOM
// canvas and that stub - a type TypeScript considers unrelated to the DOM
// OffscreenCanvas ("two different types with this name exist"). DefaultGLProps
// is not re-exported from the package index, so it cannot be imported either.
// Accepting the common supertype satisfies parameter contravariance; the cast
// below is safe because R3F only ever passes the real canvas it just created.
const glFactory = async (props: { canvas: EventTarget }) => {
  const renderer = new WebGPURenderer({
    canvas: props.canvas as HTMLCanvasElement,
    antialias: true,
    alpha: true,
  });
  // Mandatory: R3F does not call init(), and render() throws on an
  // uninitialised backend. WebGPU -> WebGL2 fallback happens inside init().
  await renderer.init();
  return renderer;
};

const MARKER_SIZE = 0.075;

export type Hero3DSceneProps = {
  readonly pois: readonly HeroPoi[];
  /** 0..1 scroll progress through the hero, written by the parent each frame. */
  readonly scrollRef: RefObject<number>;
  readonly reducedMotion: boolean;
  readonly onReady?: () => void;
};

// GPU resources are created and destroyed inside ONE effect, not split between
// useMemo (create) and useEffect (destroy).
//
// useMemo is a caching hint, not a lifecycle hook: React is free to discard a
// memoised value and recompute it without ever running an effect keyed on it,
// which orphans the old GPU allocation with nothing left holding a reference to
// free it. Under Strict Mode's double-invoke that happens on every mount in dev.
// Creating and disposing in the same closure makes the pairing unbreakable.
function Terrain({
  heightmap,
  quality,
  reducedMotion,
}: {
  heightmap: Heightmap;
  quality: QualityProfile;
  reducedMotion: boolean;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const [res, setRes] = useState<{
    geometry: PlaneGeometry;
    material: TerrainMaterial['material'];
    pointer: TerrainMaterial['pointer'];
    hover: TerrainMaterial['hover'];
  } | null>(null);

  useEffect(() => {
    const geometry = new PlaneGeometry(
      TERRAIN_WIDTH,
      TERRAIN_DEPTH,
      quality.segX,
      quality.segZ,
    );
    // Bake the rotation into the vertices so local space == world space and the
    // material can displace `positionLocal.y` directly. UVs survive untouched.
    geometry.rotateX(-Math.PI / 2);
    const { material, texture, pointer, hover } = makeTerrainMaterial(heightmap, reducedMotion);
    setRes({ geometry, material, pointer, hover });
    // Under frameloop="demand" (reduced motion) R3F renders only when asked.
    // Without this the terrain mounts and is never drawn - the reader gets a
    // blank canvas faded in over the atmosphere it just replaced.
    invalidate();
    return () => {
      geometry.dispose();
      material.dispose();
      texture.dispose();
      setRes(null);
    };
  }, [heightmap, invalidate, quality.segX, quality.segZ, reducedMotion]);

  // Ease the ripple/glow back down once the cursor stops or leaves. Runs only
  // under continuous motion (frameloop 'always'); reduced motion has no rAF loop,
  // so its handler snaps hover to 0 and invalidates once instead.
  useFrame(() => {
    if (!res || reducedMotion) return;
    if (res.hover.value > 0.001) {
      res.hover.value *= 0.92;
    }
  });

  if (!res) {
    return null;
  }
  return (
    <mesh
      geometry={res.geometry}
      onPointerMove={(e: ThreeEvent<PointerEvent>) => {
        // Nearest hit wins and stops here, so hovering a marker (whose proxy
        // sits above the surface) does not also drag the ripple onto the ground.
        e.stopPropagation();
        res.pointer.value.copy(e.point);
        res.hover.value = 1;
        if (reducedMotion) invalidate();
      }}
      onPointerOut={() => {
        if (reducedMotion) {
          res.hover.value = 0;
          invalidate();
        }
      }}
    >
      <primitive object={res.material} attach="material" />
    </mesh>
  );
}

function Markers({
  pois,
  heightmap,
  reducedMotion,
}: {
  pois: readonly HeroPoi[];
  heightmap: Heightmap;
  reducedMotion: boolean;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const [mesh, setMesh] = useState<InstancedMesh | null>(null);
  const [proxy, setProxy] = useState<InstancedMesh | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);

  // Placed once and shared: the instanced draw AND the hover label read the same
  // coordinates, so the label can never drift off the marker it names.
  const placed = useMemo(() => {
    const sample = (u: number, v: number) => sampleHeightmap(heightmap, u, v);
    return pois.map((poi) => {
      const p = geoToScene(poi.lng, poi.lat, poi.elevationM, sample);
      // Lift clear of the surface so a marker is not z-fighting the ground.
      return { poi, x: p.x, y: p.y + MARKER_SIZE * 0.9, z: p.z };
    });
  }, [pois, heightmap]);

  // Same single-effect ownership as Terrain: create and dispose in one closure.
  useEffect(() => {
    const count = placed.length;
    if (count === 0) return;

    const colors = new Float32Array(count * 3);
    const c = new Color();
    const geo = new PlaneGeometry(MARKER_SIZE, MARKER_SIZE);
    const colorAttr = new InstancedBufferAttribute(colors, 3);
    const mat = makeMarkerMaterial(colorAttr, reducedMotion);
    const im = new InstancedMesh(geo, mat, count);
    const m = new Matrix4();

    // Invisible, larger hover targets. A sphere is hittable from any camera angle
    // (no billboarding needed), and colorWrite:false draws nothing while R3F
    // still raycasts it - raycasting is geometry-based, so an instance the reader
    // cannot see is still individually hoverable. This decouples a comfortable
    // hit area from the tiny visible marker.
    const proxyGeo = new SphereGeometry(1, 8, 6);
    const proxyMat = new MeshBasicNodeMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });
    const pim = new InstancedMesh(proxyGeo, proxyMat, count);
    const pm = new Matrix4();
    const noRot = new Quaternion();
    const hit = MARKER_SIZE * 2.8;
    const proxyScale = new Vector3(hit, hit, hit);
    const pos = new Vector3();

    placed.forEach((pl, i) => {
      m.makeTranslation(pl.x, pl.y, pl.z);
      im.setMatrixAt(i, m);
      pm.compose(pos.set(pl.x, pl.y, pl.z), noRot, proxyScale);
      pim.setMatrixAt(i, pm);

      // Colour by measured altitude when we have one, otherwise by the ground
      // beneath it - so a marker always agrees with the terrain it stands on.
      const uvp = geoToUv(pl.poi.lng, pl.poi.lat);
      const metres = pl.poi.elevationM ?? sampleHeightmap(heightmap, uvp.u, uvp.v);
      const t = Math.min(1, Math.max(0, metres / 2300));
      // Gems get the warm end of the scale regardless of altitude: they are the
      // editorial promise of the product, and altitude is already carried by the
      // terrain underneath them.
      if (pl.poi.tier === 'gem') {
        c.setRGB(1, 0.78, 0.35);
      } else {
        c.setHSL(0.58 - t * 0.42, 0.75, 0.62);
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    });

    colorAttr.needsUpdate = true;
    im.instanceMatrix.needsUpdate = true;
    pim.instanceMatrix.needsUpdate = true;
    // The billboard below rotates the visible mesh each frame, which would make
    // an axis-aligned bounding sphere incoherent for culling. The field is always
    // on screen anyway, so culling buys nothing.
    im.frustumCulled = false;
    pim.frustumCulled = false;

    setMesh(im);
    setProxy(pim);
    invalidate();
    return () => {
      geo.dispose();
      mat.dispose();
      im.dispose();
      proxyGeo.dispose();
      proxyMat.dispose();
      pim.dispose();
      setMesh(null);
      setProxy(null);
    };
  }, [placed, heightmap, reducedMotion, invalidate]);

  // Billboard the visible quads so markers always face the viewer as the camera
  // moves. Safe on an InstancedMesh here because every instance matrix is a PURE
  // translation, so rotating the parent node does not fight per-instance rotation.
  useFrame(({ camera }) => {
    mesh?.quaternion.copy(camera.quaternion);
  });

  if (!mesh || !proxy) {
    return null;
  }

  const active = hovered !== null ? placed[hovered] : null;

  return (
    <group>
      <primitive object={mesh} />
      <primitive
        object={proxy}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          // instanceId is what makes one instanced draw individually hoverable;
          // without it every marker would share a single hit target.
          e.stopPropagation();
          if (typeof e.instanceId === 'number') {
            setHovered(e.instanceId);
            invalidate();
          }
        }}
        onPointerOut={() => {
          setHovered(null);
          invalidate();
        }}
      />
      {active && (
        <Html
          position={[active.x, active.y + MARKER_SIZE * 2.2, active.z]}
          center
          distanceFactor={8}
          zIndexRange={[20, 0]}
          pointerEvents="none"
        >
          <span className="lp-hero-marker-label">
            {active.poi.name}
            {active.poi.elevationM !== null && <em>{Math.round(active.poi.elevationM)} м</em>}
          </span>
        </Html>
      )}
    </group>
  );
}

// Camera flight. Driven from the SAME scroll progress the CSS atmosphere uses,
// so the 3D layer and the DOM layers move as one composition rather than as two
// systems that happen to animate at once.
function ScrollCamera({
  scrollRef,
  reducedMotion,
}: {
  scrollRef: RefObject<number>;
  reducedMotion: boolean;
}) {
  const target = useMemo(() => new Vector3(0, 0, 0), []);
  // Damped pointer offset. Kept in a ref, not state: this updates every frame
  // and nothing in React renders from it.
  const drift = useRef({ x: 0, y: 0 });

  useFrame(({ camera, pointer }) => {
    const p = reducedMotion ? 0 : (scrollRef.current ?? 0);

    // Pointer parallax. The camera leans a little toward the cursor, which is
    // what turns the terrain from a picture into something the reader feels
    // they are looking AROUND. Critically damped toward the target rather than
    // snapped: raw pointer values make the scene jitter with the mouse, and the
    // lag is what reads as mass.
    const targetX = reducedMotion ? 0 : pointer.x;
    const targetY = reducedMotion ? 0 : pointer.y;
    drift.current.x += (targetX - drift.current.x) * 0.045;
    drift.current.y += (targetY - drift.current.y) * 0.045;

    // Framing: the camera sits further back and lower than a plan view, so the
    // massif reads as a horizon in the lower-right rather than a carpet under
    // the headline. Scrolling descends toward a raking angle, which is when
    // relief reads best.
    camera.position.set(
      drift.current.x * 1.15,
      5.0 - p * 2.0 + drift.current.y * 0.45,
      11.6 - p * 3.2,
    );
    target.set(drift.current.x * 0.35, -0.45 + p * 0.5, -1.4 - p * 1.1);
    camera.lookAt(target);
  });
  return null;
}

export default function Hero3DScene({
  pois,
  scrollRef,
  reducedMotion,
  onReady,
}: Hero3DSceneProps) {
  const [heightmap, setHeightmap] = useState<Heightmap | null>(null);
  const rendererRef = useRef<WebGPURenderer | null>(null);

  // Measured once. Not reactive: a device does not change class mid-session, and
  // re-deriving would rebuild every GPU resource keyed on it.
  const quality = useMemo(() => detectQuality(), []);

  // Trimmed to the tier's budget. The server already ordered by tier then
  // elevation, so truncating drops the least significant places first.
  const shownPois = useMemo(
    () => (pois.length > quality.maxMarkers ? pois.slice(0, quality.maxMarkers) : pois),
    [pois, quality.maxMarkers],
  );

  useEffect(() => {
    let cancelled = false;
    // Shared with the feature-row scenes below - see sharedHeightmap.ts. The
    // hero mounts first, so its quality tier is the one that sizes the fetch.
    // No AbortSignal here on purpose: the request is shared, and aborting it
    // because the HERO unmounted would cancel it out from under a feature scene
    // that is still waiting.
    getSharedHeightmap({
      zoom: quality.demZoom,
      width: quality.hmWidth,
      height: quality.hmHeight,
    })
      .then((hm) => {
        if (!cancelled) {
          setHeightmap(hm);
        }
      })
      .catch(() => {
        // Fail-soft: the gate above keeps the CSS atmosphere visible until
        // onReady fires, so a dead DEM just means the hero stays 2D.
      });
    return () => {
      cancelled = true;
    };
  }, [quality.demZoom, quality.hmWidth, quality.hmHeight]);

  useEffect(() => {
    if (heightmap) {
      onReady?.();
    }
  }, [heightmap, onReady]);

  // R3F disposes render lists and traverses the scene, but it never destroys the
  // WebGPU device - that is ours to release or the GPU context leaks on nav.
  useEffect(
    () => () => {
      rendererRef.current?.dispose?.();
      rendererRef.current = null;
    },
    [],
  );

  return (
    <Canvas
      gl={glFactory}
      // 'demand' under reduced motion: nothing animates, so a continuous rAF
      // loop would burn battery to redraw an identical frame.
      frameloop={reducedMotion ? 'demand' : 'always'}
      dpr={[1, quality.maxDpr]}
      camera={{ fov: 38, near: 0.1, far: 200, position: [0, 5.0, 11.6] }}
      onCreated={(state: RootState) => {
        rendererRef.current = state.gl as unknown as WebGPURenderer;
      }}
      style={{ width: '100%', height: '100%', display: 'block' }}
    >
      {/* Low, warm key light raking from the south-west: the angle that turns
          a heightmap into legible ridges instead of a flat wash. Softer than
          before so the ramp's own hues carry the image rather than being blown
          out by a hot key. */}
      <directionalLight position={[-7, 4.2, 5]} intensity={2.1} color="#fff4e6" />
      {/* Sky/ground bounce tuned to the haze colour, so unlit slopes settle into
          the aerial perspective instead of going muddy blue. Kept around 1.0:
          pushed higher it floods the elevation ramp and every band converges on
          the same pale grey-green. */}
      <hemisphereLight args={['#dbe8f7', '#46525f', 1.0]} />
      {heightmap && (
        <>
          <Terrain heightmap={heightmap} quality={quality} reducedMotion={reducedMotion} />
          {shownPois.length > 0 && (
            <Markers pois={shownPois} heightmap={heightmap} reducedMotion={reducedMotion} />
          )}
        </>
      )}
      <ScrollCamera scrollRef={scrollRef} reducedMotion={reducedMotion} />
    </Canvas>
  );
}
