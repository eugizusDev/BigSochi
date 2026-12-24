import * as THREE from 'three';
import type { LandscapeSetting } from './developmentArchitecture';
import {
  groundAt,
  insideRing,
  type DevelopmentPlan,
  type FacadePattern,
  type PlanBuilding,
  type PlanPoint,
  type PlanSection,
} from './developmentPlans';
import { buildSurroundings } from './developmentPlanSurroundings';
import { buildTree, createRng, type MaterialKit } from './developmentTourKit';

// Buildings extruded from their real footprints on the real relief, 1 unit = 1 m,
// x east, z south. Window rhythm and planting are an approximation.

const STOREY_M: Readonly<Record<PlanBuilding['kind'], number>> = {
  residential: 3,
  hotel: 3.3,
  villa: 3.2,
  parking: 2.9,
  podium: 3.6,
};

const ROOF_RISE_M = 2.8;
const ROOF_INSET_M = 3.2;

export type TourModel = {
  readonly root: THREE.Group;
  readonly radius: number;
  readonly maxHeight: number;
  readonly groundAt: (x: number, z: number) => number;
};

type Rhythm = {
  readonly bay: number;
  readonly windowShare: number;
  readonly windowHeight: number;
  readonly slabDepth: number;
  /** An accent strip every n bays, 0 for none. */
  readonly finEvery: number;
};

const RHYTHM: Readonly<Record<FacadePattern, Rhythm>> = {
  'balcony-bands': { bay: 3.4, windowShare: 0.86, windowHeight: 0.72, slabDepth: 1.1, finEvery: 0 },
  'loggia-grid': { bay: 3.3, windowShare: 0.6, windowHeight: 0.58, slabDepth: 0.3, finEvery: 3 },
  'curtain-wall': { bay: 2.2, windowShare: 0.94, windowHeight: 0.88, slabDepth: 0.16, finEvery: 0 },
  'vertical-fins': { bay: 2.8, windowShare: 0.7, windowHeight: 0.8, slabDepth: 0.16, finEvery: 1 },
  'punched-windows': { bay: 3.2, windowShare: 0.5, windowHeight: 0.54, slabDepth: 0, finEvery: 0 },
  classical: { bay: 3.6, windowShare: 0.42, windowHeight: 0.62, slabDepth: 0.22, finEvery: 2 },
};

type Boxes = { readonly glass: THREE.Matrix4[]; readonly trim: THREE.Matrix4[]; readonly accent: THREE.Matrix4[] };

export function prism(ring: readonly PlanPoint[], from: number, to: number, material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape(ring.map(([x, y]) => new THREE.Vector2(x, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: to - from, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = from;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

const UP = new THREE.Vector3(0, 1, 0);

function box(x: number, y: number, north: number, angle: number, size: THREE.Vector3): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, -north),
    new THREE.Quaternion().setFromAxisAngle(UP, angle),
    size,
  );
}

/** Windows, slabs and fins along one wall. The ring runs counter-clockwise, so outside is on its right. */
function dressWall(a: PlanPoint, b: PlanPoint, base: number, floors: number, storey: number, rhythm: Rhythm, out: Boxes): void {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = Math.hypot(dx, dy);
  if (length < 1.2) return;
  const [ux, uy] = [dx / length, dy / length];
  const angle = Math.atan2(uy, ux);
  const at = (along: number, off: number): PlanPoint => [a[0] + ux * along + uy * off, a[1] + uy * along - ux * off];
  const bays = Math.max(1, Math.round(length / rhythm.bay));
  const bay = length / bays;
  const { glass, trim, accent } = out;

  for (let floor = 0; floor < floors; floor++) {
    const y = base + floor * storey;
    for (let i = 0; i < bays; i++) {
      const [x, north] = at((i + 0.5) * bay, 0.03);
      const size = new THREE.Vector3(bay * rhythm.windowShare, storey * rhythm.windowHeight, 0.16);
      glass.push(box(x, y + storey * 0.52, north, angle, size));
    }
    if (floor > 0 && rhythm.slabDepth > 0) {
      const [x, north] = at(length / 2, rhythm.slabDepth / 2);
      trim.push(box(x, y, north, angle, new THREE.Vector3(length, 0.2, rhythm.slabDepth)));
      if (rhythm.slabDepth > 1) {
        const [rx, rNorth] = at(length / 2, rhythm.slabDepth);
        accent.push(box(rx, y + 0.45, rNorth, angle, new THREE.Vector3(length, 0.7, 0.06)));
      }
    }
  }
  if (!rhythm.finEvery) return;
  for (let i = 0; i <= bays; i += rhythm.finEvery) {
    const [x, north] = at(i * bay, 0.2);
    accent.push(box(x, base + (floors * storey) / 2, north, angle, new THREE.Vector3(rhythm.finEvery === 3 ? 0.9 : 0.24, floors * storey, 0.42)));
  }
}

/** Slopes rising inwards from every eave, flat on top: holds for any outline. */
function pitchedRoof(ring: readonly PlanPoint[], y: number, material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape(ring.map(([x, n]) => new THREE.Vector2(x, n)));
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: ROOF_RISE_M,
    bevelSize: ROOF_INSET_M,
    bevelOffset: 0.5 - ROOF_INSET_M,
    bevelSegments: 1,
  });
  const mesh = new THREE.Mesh(geometry.rotateX(-Math.PI / 2), material);
  mesh.position.y = y;
  mesh.castShadow = true;
  return mesh;
}

type SectionTop = { readonly meshes: readonly THREE.Object3D[]; readonly top: number };

function buildSection(section: PlanSection, kind: PlanBuilding['kind'], plan: DevelopmentPlan, mats: MaterialKit, boxes: Boxes): SectionTop {
  const { footprint, floors } = section;
  const grounds = footprint.map(([x, y]) => groundAt(plan.terrain, x, y));
  const lowest = Math.min(...grounds);
  const base = grounds.reduce((s, g) => s + g, 0) / grounds.length;
  const storey = STOREY_M[kind];
  const top = base + floors * storey;
  const service = kind === 'parking' || kind === 'podium';

  const meshes: THREE.Object3D[] = [
    prism(footprint, lowest - 2, base + 0.01, mats.darkBase),
    prism(footprint, base, top, service ? mats.trim : mats.wall),
  ];
  const rhythm = RHYTHM[kind === 'parking' ? 'punched-windows' : plan.facade.pattern];
  footprint.forEach((point, i) => {
    dressWall(point, footprint[(i + 1) % footprint.length]!, base, floors, storey, rhythm, boxes);
  });
  if (plan.facade.roof === 'pitched' && !service) {
    meshes.push(pitchedRoof(footprint, top, mats.roof));
  } else {
    meshes.push(prism(footprint, top, top + 0.7, service ? mats.walkway : mats.roof));
  }
  return { meshes, top };
}

function instanced(matrices: readonly THREE.Matrix4[], material: THREE.Material, cast: boolean): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, matrices.length);
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  return mesh;
}

/** The relief as a cut-out block, like an architect's site model. */
function buildTerrain({ terrain }: DevelopmentPlan, ground: THREE.Material, side: THREE.Material): THREE.Group {
  const { half, cells, heights } = terrain;
  const surface = new THREE.PlaneGeometry(half * 2, half * 2, cells, cells);
  surface.rotateX(-Math.PI / 2);
  const position = surface.getAttribute('position');
  heights.forEach((h, i) => position.setY(i, h));
  surface.computeVertexNormals();
  const top = new THREE.Mesh(surface, ground);
  top.receiveShadow = true;

  const floor = Math.min(...heights) - 8;
  const step = (half * 2) / cells;
  const line = Array.from({ length: cells + 1 }, (_, i) => -half + i * step);
  const back = [...line].reverse();
  // Counter-clockwise, so that every side faces outwards.
  const edges: readonly (readonly PlanPoint[])[] = [
    back.map((x) => [x, half] as const),
    line.map((x) => [x, -half] as const),
    line.map((y) => [half, y] as const),
    back.map((y) => [-half, y] as const),
  ];
  const positions = edges.flatMap((edge) =>
    edge.slice(1).flatMap(([bx, by], i) => {
      const [ax, ay] = edge[i]!;
      const [ha, hb] = [groundAt(terrain, ax, ay), groundAt(terrain, bx, by)];
      return [ax, ha, -ay, ax, floor, -ay, bx, floor, -by, ax, ha, -ay, bx, floor, -by, bx, hb, -by];
    }),
  );
  const skirt = new THREE.BufferGeometry();
  skirt.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  skirt.computeVertexNormals();
  return new THREE.Group().add(top, new THREE.Mesh(skirt, side));
}

function plantTrees(plan: DevelopmentPlan, setting: LandscapeSetting, seed: string, mats: MaterialKit): THREE.Group {
  const rng = createRng(seed);
  const taken = [...plan.buildings.flatMap((b) => b.sections), ...plan.features, ...plan.surroundings.buildings].map(
    (s) => s.footprint,
  );
  const roads = plan.surroundings.lines.flatMap((l) => l.points);
  const palms = setting === 'coastal' || setting === 'urban_park';
  const group = new THREE.Group();
  for (let i = 0; i < 160; i++) {
    const spread = plan.terrain.half * 0.94;
    const [x, y] = [(rng() * 2 - 1) * spread, (rng() * 2 - 1) * spread];
    const clear = [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].every(
      ([ox, oy]) => !taken.some((ring) => insideRing(ring, x + ox!, y + oy!)),
    );
    const dry = groundAt(plan.terrain, x, y) > plan.terrain.seaLevel + 1.5;
    const offRoad = roads.every(([rx, ry]) => Math.hypot(rx - x, ry - y) > 9);
    const tree = buildTree(palms ? rng() > 0.6 : false, 0.9 + rng() * 0.9, mats);
    if (!clear || !dry || !offRoad) continue;
    tree.position.set(x, groundAt(plan.terrain, x, y), -y);
    group.add(tree);
  }
  return group;
}

const FEATURE_MATERIAL: Readonly<Record<string, keyof MaterialKit>> = { pool: 'poolWater', road: 'walkway' };

export function buildFromPlan(
  plan: DevelopmentPlan,
  slug: string,
  setting: LandscapeSetting,
  mats: MaterialKit,
  groundMaterial: THREE.Material,
): TourModel {
  const root = new THREE.Group();
  root.add(buildTerrain(plan, groundMaterial, mats.darkBase), buildSurroundings(plan, mats));

  const boxes: Boxes = { glass: [], trim: [], accent: [] };
  let maxHeight = 6;
  for (const building of plan.buildings) {
    for (const section of building.sections) {
      const { meshes, top } = buildSection(section, building.kind, plan, mats, boxes);
      root.add(...meshes);
      maxHeight = Math.max(maxHeight, top);
    }
  }
  root.add(
    instanced(boxes.glass, mats.glass, false),
    instanced(boxes.trim, mats.trim, true),
    instanced(boxes.accent, mats.accent, false),
  );
  for (const { kind, footprint } of plan.features) {
    const level = Math.max(...footprint.map(([x, y]) => groundAt(plan.terrain, x, y)));
    const mesh = prism(footprint, level - 1, level + 0.25, mats[FEATURE_MATERIAL[kind] ?? 'poolDeck']);
    mesh.castShadow = false;
    root.add(mesh);
  }
  root.add(plantTrees(plan, setting, slug, mats));

  return {
    root,
    radius: Math.max(34, plan.reach, maxHeight * 1.15),
    maxHeight,
    groundAt: (x, z) => groundAt(plan.terrain, x, -z),
  };
}
