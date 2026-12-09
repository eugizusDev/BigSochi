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

// Same terrain + marker scene the hero used to render, relocated here and
// given a longer camera flight: instead of animating across ~1 section's
// worth of scroll, the flight now spans the full pinned duration of
// TerrainScrollStage - roughly two sections tall. Terrain, Markers and the
// TSL materials are unchanged; only the scroll-to-camera mapping grew a
// second act.

// Module-scope for the same reason as before: an inline factory would get a
// new identity on every render and leak a GPUDevice per remount.
const glFactory = async (props: { canvas: EventTarget }) => {
  const renderer = new WebGPURenderer({
    canvas: props.canvas as HTMLCanvasElement,
    antialias: true,
    alpha: true,
  });
  await renderer.init();
  return renderer;
};

const MARKER_SIZE = 0.075;

export type TerrainScrollSceneProps = {
  readonly pois: readonly HeroPoi[];
  /** 0..1 progress across the WHOLE pinned wrapper, written by the parent each frame. */
  readonly scrollRef: RefObject<number>;
  readonly reducedMotion: boolean;
  readonly onReady?: () => void;
};

// GPU resources created and destroyed in one effect - see Hero3DScene's
// original note (still in the project history): useMemo is a caching hint,
// not a lifecycle hook, and splitting create/destroy across two hooks risks
// orphaning a GPU allocation under Strict Mode's double-invoke.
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
    const geometry = new PlaneGeometry(TERRAIN_WIDTH, TERRAIN_DEPTH, quality.segX, quality.segZ);
    geometry.rotateX(-Math.PI / 2);
    const { material, texture, pointer, hover } = makeTerrainMaterial(heightmap, reducedMotion);
    setRes({ geometry, material, pointer, hover });
    invalidate();
    return () => {
      geometry.dispose();
      material.dispose();
      texture.dispose();
      setRes(null);
    };
  }, [heightmap, invalidate, quality.segX, quality.segZ, reducedMotion]);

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

  const placed = useMemo(() => {
    const sample = (u: number, v: number) => sampleHeightmap(heightmap, u, v);
    return pois.map((poi) => {
      const p = geoToScene(poi.lng, poi.lat, poi.elevationM, sample);
      return { poi, x: p.x, y: p.y + MARKER_SIZE * 0.9, z: p.z };
    });
  }, [pois, heightmap]);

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

      const uvp = geoToUv(pl.poi.lng, pl.poi.lat);
      const metres = pl.poi.elevationM ?? sampleHeightmap(heightmap, uvp.u, uvp.v);
      const t = Math.min(1, Math.max(0, metres / 2300));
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
          <span className="lp-terrain-marker-label">
            {active.poi.name}
            {active.poi.elevationM !== null && <em>{Math.round(active.poi.elevationM)} м</em>}
          </span>
        </Html>
      )}
    </group>
  );
}

// Camera flight across the FULL pinned scroll range (both panels), not just
// one section. Act one (p near 0, "routes" panel) is the same wide establishing
// framing the hero used to open on, for visual continuity with the page above.
// Act two (p near 1, "gems" panel) pushes lower, closer and to one side, so the
// marker constellation reads as something the reader is now standing among
// rather than looking down at - the shift in vantage point IS the transition
// from "here is the terrain" to "here is what's in it".
function ScrollCamera({
  scrollRef,
  reducedMotion,
}: {
  scrollRef: RefObject<number>;
  reducedMotion: boolean;
}) {
  const target = useMemo(() => new Vector3(0, 0, 0), []);
  const drift = useRef({ x: 0, y: 0 });

  useFrame(({ camera, pointer }) => {
    // A fixed mid-flight framing under reduced motion: enough of the vista to
    // still read as "mountains" while already leaning toward the markers, so
    // neither panel's copy sits over a composition that contradicts it.
    const p = reducedMotion ? 0.32 : (scrollRef.current ?? 0);

    const targetX = reducedMotion ? 0 : pointer.x;
    const targetY = reducedMotion ? 0 : pointer.y;
    drift.current.x += (targetX - drift.current.x) * 0.045;
    drift.current.y += (targetY - drift.current.y) * 0.045;

    // Pointer parallax fades out over act two: once the camera is close among
    // the markers, a full-strength cursor lean would swing it past them.
    const parallax = 1 - p * 0.4;

    camera.position.set(
      p * 2.6 + drift.current.x * 1.15 * parallax,
      5.0 - p * 3.3 + drift.current.y * 0.45 * parallax,
      11.6 - p * 6.2,
    );
    target.set(p * 0.75 + drift.current.x * 0.35 * parallax, -0.45 + p * 0.85, -1.4 + p * 1.3);
    camera.lookAt(target);
  });
  return null;
}

export default function TerrainScrollScene({
  pois,
  scrollRef,
  reducedMotion,
  onReady,
}: TerrainScrollSceneProps) {
  const [heightmap, setHeightmap] = useState<Heightmap | null>(null);
  const rendererRef = useRef<WebGPURenderer | null>(null);

  const quality = useMemo(() => detectQuality(), []);

  const shownPois = useMemo(
    () => (pois.length > quality.maxMarkers ? pois.slice(0, quality.maxMarkers) : pois),
    [pois, quality.maxMarkers],
  );

  useEffect(() => {
    let cancelled = false;
    // Shared with any other 3D surface on the page via a module-level promise
    // (see sharedHeightmap.ts) - whichever surface mounts first sizes the fetch.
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
        // Fail-soft: the gate above keeps the static panels visible until
        // onReady fires, so a dead DEM just means this section stays flat.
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
      frameloop={reducedMotion ? 'demand' : 'always'}
      dpr={[1, quality.maxDpr]}
      camera={{ fov: 38, near: 0.1, far: 200, position: [0, 5.0, 11.6] }}
      onCreated={(state: RootState) => {
        rendererRef.current = state.gl as unknown as WebGPURenderer;
      }}
      style={{ width: '100%', height: '100%', display: 'block' }}
    >
      <directionalLight position={[-7, 4.2, 5]} intensity={2.1} color="#fff4e6" />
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
