import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { groundAt, type DevelopmentPlan, type PlanLine, type PlanPoint, type PlanTerrain } from './developmentPlans';
import type { MaterialKit } from './developmentTourKit';

// What stands around a development: neighbours as plain volumes, roads and
// rivers draped over the relief, the sea at its real level.

const NEIGHBOUR_STOREY_M = 3;
const STRIDE_M = 8;

/** Points every few metres, cut where the line leaves the modelled land. */
function strides(points: readonly PlanPoint[], half: number): readonly (readonly PlanPoint[])[] {
  const runs: PlanPoint[][] = [[]];
  const push = (p: PlanPoint) => {
    if (Math.max(Math.abs(p[0]), Math.abs(p[1])) < half) runs.at(-1)!.push(p);
    else if (runs.at(-1)!.length) runs.push([]);
  };
  points.slice(1).forEach((b, i) => {
    const a = points[i]!;
    const count = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STRIDE_M));
    for (let k = i === 0 ? 0 : 1; k <= count; k++) {
      push([a[0] + ((b[0] - a[0]) * k) / count, a[1] + ((b[1] - a[1]) * k) / count]);
    }
  });
  return runs.filter((run) => run.length > 1);
}

function ribbon(run: readonly PlanPoint[], width: number, lift: number, terrain: PlanTerrain): readonly number[] {
  const sides = run.map(([x, y], i) => {
    const [ax, ay] = run[Math.max(0, i - 1)]!;
    const [bx, by] = run[Math.min(run.length - 1, i + 1)]!;
    const length = Math.hypot(bx - ax, by - ay) || 1;
    const [ox, oy] = [(-(by - ay) / length) * (width / 2), ((bx - ax) / length) * (width / 2)];
    return [[x + ox, y + oy], [x - ox, y - oy]].map(
      ([px, py]) => [px!, groundAt(terrain, px!, py!) + lift, -py!] as const,
    );
  });
  return sides.slice(1).flatMap((next, i) => {
    const [l, r] = sides[i]!;
    const [nl, nr] = next;
    return [...l!, ...r!, ...nr!, ...l!, ...nr!, ...nl!];
  });
}

function drape(lines: readonly PlanLine[], lift: number, terrain: PlanTerrain, material: THREE.Material): THREE.Mesh {
  const positions = lines.flatMap((l) => strides(l.points, terrain.half).flatMap((run) => ribbon(run, l.width, lift, terrain)));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

function neighbours({ surroundings, terrain }: DevelopmentPlan, material: THREE.Material): THREE.Mesh | null {
  const volumes = surroundings.buildings.map(({ footprint, floors }) => {
    const grounds = footprint.map(([x, y]) => groundAt(terrain, x, y));
    const low = Math.min(...grounds) - 1;
    const top = grounds.reduce((s, g) => s + g, 0) / grounds.length + floors * NEIGHBOUR_STOREY_M;
    const shape = new THREE.Shape(footprint.map(([x, y]) => new THREE.Vector2(x, y)));
    return new THREE.ExtrudeGeometry(shape, { depth: top - low, bevelEnabled: false })
      .rotateX(-Math.PI / 2)
      .translate(0, low, 0);
  });
  if (!volumes.length) return null;
  const mesh = new THREE.Mesh(mergeGeometries(volumes), material);
  volumes.forEach((v) => v.dispose());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildSurroundings(plan: DevelopmentPlan, mats: MaterialKit): THREE.Group {
  const { terrain, surroundings } = plan;
  const group = new THREE.Group();
  const houses = neighbours(plan, mats.neighbour);
  if (houses) group.add(houses);
  group.add(
    drape(surroundings.lines.filter((l) => l.kind === 'road'), 0.45, terrain, mats.asphalt),
    drape(surroundings.lines.filter((l) => l.kind === 'river'), 0.35, terrain, mats.sea),
  );
  if (Math.min(...terrain.heights) < terrain.seaLevel + 0.4) {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(terrain.half * 2, terrain.half * 2), mats.sea);
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = terrain.seaLevel + 0.6;
    group.add(sea);
  }
  return group;
}
