'use client';

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Canvas, useFrame, useThree, type RootState } from '@react-three/fiber';
import {
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import type { HeroRoute } from '../../lib/heroRoutes';
import { sampleHeightmap, type Heightmap } from '../../lib/terrain/heightmap';
import { getSharedHeightmap } from '../../lib/terrain/sharedHeightmap';
import { TERRAIN_WIDTH, TERRAIN_DEPTH, geoToScene } from '../../lib/terrain/projection';
import { makeTerrainMaterial } from '../hero3d/materials';
import { detectQuality } from '../hero3d/quality';

// Full-bleed scrollytelling terrain. The massif is the BACKGROUND of the
// section, not a card: on scroll the camera dives from an overview toward the
// route, one random route draws itself as a ribbon, and a geo-marker rides the
// ribbon's growing tip like a scrubber. Route draw and marker position are the
// same value (markerT), so the pin is literally the pen drawing the line.
//
// Shares the terrain engine, heightmap and projection with the hero.

const glFactory = async (props: { canvas: EventTarget }) => {
  const renderer = new WebGPURenderer({
    canvas: props.canvas as HTMLCanvasElement,
    antialias: true,
    alpha: true,
  });
  await renderer.init();
  return renderer;
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => n * n * (3 - 2 * n);
const UP = new Vector3(0, 1, 0);

export type TerrainScrollySceneProps = {
  readonly route: HeroRoute | null;
  /** 0..1 progress through the sticky scrolly, written by the parent per frame. */
  readonly scrollRef: RefObject<number>;
  readonly reducedMotion: boolean;
  readonly onReady?: () => void;
};

// Terrain surface (create + dispose in one effect; reducedMotion forced so the
// cursor ripple is dropped - this is a backdrop, not a toy).
function Terrain({ heightmap, segX, segZ }: { heightmap: Heightmap; segX: number; segZ: number }) {
  const invalidate = useThree((s) => s.invalidate);
  const [res, setRes] = useState<{
    geometry: PlaneGeometry;
    material: ReturnType<typeof makeTerrainMaterial>;
  } | null>(null);
  useEffect(() => {
    const geometry = new PlaneGeometry(TERRAIN_WIDTH, TERRAIN_DEPTH, segX, segZ);
    geometry.rotateX(-Math.PI / 2);
    const material = makeTerrainMaterial(heightmap, true);
    setRes({ geometry, material });
    invalidate();
    return () => {
      geometry.dispose();
      material.material.dispose();
      material.texture.dispose();
      setRes(null);
    };
  }, [heightmap, segX, segZ, invalidate]);
  if (!res) {
    return null;
  }
  return (
    <mesh geometry={res.geometry}>
      <primitive object={res.material.material} attach="material" />
    </mesh>
  );
}

// The route ribbon + the travelling geo-marker + the fly-in camera, all driven
// from ONE scroll value so they can share the route curve without threading it
// through React state.
function Journey({
  route,
  heightmap,
  scrollRef,
  reducedMotion,
}: {
  route: HeroRoute;
  heightmap: Heightmap;
  scrollRef: RefObject<number>;
  reducedMotion: boolean;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const [group, setGroup] = useState<Group | null>(null);
  const built = useRef<{
    curve: CatmullRomCurve3;
    tube: TubeGeometry;
    tubeTotal: number;
    pin: Group;
    ring: Mesh;
    center: Vector3;
    radius: number;
  } | null>(null);

  // Reused scratch vectors - one allocation, mutated each frame.
  const scratch = useMemo(
    () => ({
      mp: new Vector3(),
      des: new Vector3(),
      look: new Vector3(),
      dir: new Vector3(),
      right: new Vector3(),
    }),
    [],
  );

  useEffect(() => {
    const sample = (u: number, v: number) => sampleHeightmap(heightmap, u, v);
    const pts = route.points.map((p) => {
      const s = geoToScene(p.lng, p.lat, null, sample);
      return new Vector3(s.x, s.y + 0.09, s.z);
    });
    if (pts.length < 2) {
      return;
    }

    // Route centre + extent, so the camera can frame the whole ribbon and zoom
    // toward it rather than chasing the marker so tightly the line is unseen.
    const center = new Vector3();
    for (const q of pts) {
      center.add(q);
    }
    center.multiplyScalar(1 / pts.length);
    let radius = 0.5;
    for (const q of pts) {
      radius = Math.max(radius, q.distanceTo(center));
    }

    const g = new Group();
    const curve = new CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
    const seg = Math.min(220, Math.max(48, pts.length * 22));
    const tube = new TubeGeometry(curve, seg, 0.06, 8, false);
    const tubeTotal = tube.index ? tube.index.count : tube.attributes.position!.count;
    tube.setDrawRange(0, reducedMotion ? tubeTotal : 0);
    const tubeMat = new MeshBasicNodeMaterial({
      color: new Color('#3ec6ff'),
      transparent: true,
      opacity: 1,
      depthWrite: false,
      toneMapped: false,
    });
    const tubeMesh = new Mesh(tube, tubeMat);
    tubeMesh.frustumCulled = false;
    g.add(tubeMesh);

    // Geo-marker: a bright head on a short stem with a flat pulse ring at its
    // foot - reads as a map pin dropped on the terrain.
    const pin = new Group();
    const pinMat = new MeshBasicNodeMaterial({ color: new Color('#eaf6ff'), toneMapped: false });
    const stemMat = new MeshBasicNodeMaterial({ color: new Color('#39b6ec'), toneMapped: false });
    const head = new Mesh(new SphereGeometry(0.11, 16, 12), pinMat);
    head.position.y = 0.34;
    const stem = new Mesh(new CylinderGeometry(0.02, 0.02, 0.34, 8), stemMat);
    stem.position.y = 0.17;
    pin.add(stem, head);
    const ring = new Mesh(
      new RingGeometry(0.14, 0.2, 28),
      new MeshBasicNodeMaterial({
        color: new Color('#39b6ec'),
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    pin.add(ring);
    pin.frustumCulled = false;
    g.add(pin);

    built.current = { curve, tube, tubeTotal, pin, ring, center, radius };
    setGroup(g);
    invalidate();
    return () => {
      tube.dispose();
      tubeMat.dispose();
      head.geometry.dispose();
      pinMat.dispose();
      stem.geometry.dispose();
      stemMat.dispose();
      ring.geometry.dispose();
      (ring.material as MeshBasicNodeMaterial).dispose();
      built.current = null;
      setGroup(null);
    };
  }, [route, heightmap, reducedMotion, invalidate]);

  useFrame(({ camera, clock }) => {
    const b = built.current;
    if (!b) {
      return;
    }
    const p = reducedMotion ? 0.5 : clamp01(scrollRef.current ?? 0);
    // Marker travels the FULL route across the scroll; small head/tail pad so
    // the line is not fully drawn on the first pixel and completes near the end.
    const t = clamp01((p - 0.04) / 0.9);

    // Ribbon draws exactly up to the marker - the pin is the pen tip.
    b.tube.setDrawRange(0, Math.floor(b.tubeTotal * t));
    b.curve.getPointAt(t, scratch.mp);
    b.pin.position.copy(scratch.mp);
    b.pin.position.y -= 0.09; // undo the ribbon lift so the pin foot meets ground
    if (!reducedMotion) {
      b.ring.scale.setScalar(1 + Math.sin(clock.elapsedTime * 3) * 0.18);
    }

    // Route-showcase camera: keep the WHOLE route framed and dolly in as the
    // section scrolls, so the reader watches the ribbon trace across the massif
    // with the marker leading - "приближается ... прокладывается линией". Eased
    // and damped for a smooth glide rather than a scrubbed jump.
    const e = smooth(p);
    // Frame relative to the ROUTE's own extent so the ribbon stays the subject
    // and the massif is context around it. Wide at the top, tightening as the
    // section scrolls - the "приближается" dive, but never so far the route is
    // a speck on the whole massif.
    const reff = Math.max(b.radius, 1.4);
    const az = -0.7 + p * 0.9;
    // Stay far enough back that the coarse regional DEM reads as smooth relief
    // rather than facets, while still dollying in enough to feel like an
    // approach. The bright ribbon - not raw proximity - carries the focus.
    const dist = reff * 4.3 + (reff * 3.1 - reff * 4.3) * e;
    const height = Math.max(3.6, reff * 2.7 + (reff * 2.0 - reff * 2.7) * e);
    scratch.des.set(b.center.x + Math.sin(az) * dist, height, b.center.z + Math.cos(az) * dist);
    camera.position.lerp(scratch.des, reducedMotion ? 1 : 0.08);
    scratch.look.copy(b.center).lerp(scratch.mp, 0.45);
    // Pan the aim camera-left so the route slides into the right ~60% of the
    // frame, clear of the left-hand text panel - you read the message AND watch
    // the line trace, instead of the panel covering the route.
    scratch.dir.subVectors(scratch.look, camera.position).normalize();
    scratch.right.crossVectors(scratch.dir, UP).normalize();
    scratch.look.addScaledVector(scratch.right, -dist * 0.17);
    camera.lookAt(scratch.look);
  });

  if (!group) {
    return null;
  }
  return <primitive object={group} />;
}

export default function TerrainScrollyScene({
  route,
  scrollRef,
  reducedMotion,
  onReady,
}: TerrainScrollySceneProps) {
  const [heightmap, setHeightmap] = useState<Heightmap | null>(null);
  const rendererRef = useRef<WebGPURenderer | null>(null);
  const quality = useMemo(() => detectQuality(), []);

  useEffect(() => {
    let cancelled = false;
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
      .catch(() => {});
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
      camera={{ fov: 45, near: 0.1, far: 200, position: [0, 7.6, 12.5] }}
      onCreated={(state: RootState) => {
        rendererRef.current = state.gl as unknown as WebGPURenderer;
      }}
      style={{ width: '100%', height: '100%', display: 'block' }}
    >
      <directionalLight position={[-7, 4.2, 5]} intensity={2.1} color="#fff4e6" />
      <hemisphereLight args={['#dbe8f7', '#46525f', 1.0]} />
      {heightmap && (
        <>
          <Terrain heightmap={heightmap} segX={quality.segX} segZ={quality.segZ} />
          {route && (
            <Journey
              route={route}
              heightmap={heightmap}
              scrollRef={scrollRef}
              reducedMotion={reducedMotion}
            />
          )}
        </>
      )}
    </Canvas>
  );
}
