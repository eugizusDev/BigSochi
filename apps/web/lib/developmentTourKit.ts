import * as THREE from 'three';
import type { ArchitecturalPalette } from './developmentArchitecture';

// Materials and planting shared by the schematic and the plan-based tour models.

// Deterministic PRNG seeded by slug so every development has a stable,
// reproducible tree/site arrangement with zero random flicker across opens.
export function createRng(seedStr: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type MaterialKit = {
  readonly wall: THREE.MeshStandardMaterial;
  readonly accent: THREE.MeshStandardMaterial;
  readonly roof: THREE.MeshStandardMaterial;
  readonly trim: THREE.MeshStandardMaterial;
  readonly glass: THREE.MeshStandardMaterial;
  readonly darkBase: THREE.MeshStandardMaterial;
  readonly poolWater: THREE.MeshStandardMaterial;
  readonly poolDeck: THREE.MeshStandardMaterial;
  readonly walkway: THREE.MeshStandardMaterial;
  readonly foliageDark: THREE.MeshStandardMaterial;
  readonly foliageLight: THREE.MeshStandardMaterial;
  readonly trunk: THREE.MeshStandardMaterial;
  readonly lampGlow: THREE.MeshStandardMaterial;
  readonly neighbour: THREE.MeshStandardMaterial;
  readonly asphalt: THREE.MeshStandardMaterial;
  readonly sea: THREE.MeshStandardMaterial;
};

export function createMaterials(palette: ArchitecturalPalette): MaterialKit {
  return {
    neighbour: new THREE.MeshStandardMaterial({ color: '#c9c8c0', roughness: 0.95 }),
    asphalt: new THREE.MeshStandardMaterial({ color: '#8f9290', roughness: 0.95, side: THREE.DoubleSide }),
    sea: new THREE.MeshStandardMaterial({ color: '#1c6480', roughness: 0.25, metalness: 0.25, side: THREE.DoubleSide }),
    wall: new THREE.MeshStandardMaterial({
      color: palette.wall,
      roughness: 0.72,
      metalness: 0.05,
    }),
    accent: new THREE.MeshStandardMaterial({
      color: palette.accent,
      roughness: 0.52,
      metalness: 0.16,
    }),
    roof: new THREE.MeshStandardMaterial({
      color: palette.roof,
      roughness: 0.78,
      metalness: 0.08,
    }),
    trim: new THREE.MeshStandardMaterial({
      color: palette.trim,
      roughness: 0.58,
      metalness: 0.12,
    }),
    glass: new THREE.MeshStandardMaterial({
      color: palette.glass,
      roughness: 0.2,
      metalness: 0.2,
      emissive: new THREE.Color('#ffcf86'),
      emissiveIntensity: 0.04,
    }),
    darkBase: new THREE.MeshStandardMaterial({
      color: '#243138',
      roughness: 0.65,
      metalness: 0.2,
    }),
    poolWater: new THREE.MeshStandardMaterial({
      color: '#2998b8',
      roughness: 0.14,
      metalness: 0.25,
      emissive: new THREE.Color('#13536a'),
      emissiveIntensity: 0.15,
    }),
    poolDeck: new THREE.MeshStandardMaterial({
      color: '#e5ded0',
      roughness: 0.82,
    }),
    walkway: new THREE.MeshStandardMaterial({
      color: '#d8d2c5',
      roughness: 0.88,
    }),
    foliageDark: new THREE.MeshStandardMaterial({
      color: '#2e573b',
      roughness: 0.85,
    }),
    foliageLight: new THREE.MeshStandardMaterial({
      color: '#4b7a48',
      roughness: 0.82,
    }),
    trunk: new THREE.MeshStandardMaterial({
      color: '#5f4936',
      roughness: 0.92,
    }),
    lampGlow: new THREE.MeshStandardMaterial({
      color: '#fff2cc',
      emissive: new THREE.Color('#ffda91'),
      emissiveIntensity: 0.2,
      roughness: 0.3,
    }),
  };
}

export function enableShadows(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      node.castShadow = cast;
      node.receiveShadow = receive;
    }
  });
}

export function buildTree(isPalm: boolean, scale: number, mats: MaterialKit): THREE.Group {
  const g = new THREE.Group();
  if (isPalm) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 5.5, 6), mats.trunk);
    trunk.position.y = 2.75;
    g.add(trunk);
    for (let i = 0; i < 5; i++) {
      const frond = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.8, 5), mats.foliageLight);
      frond.position.set(Math.cos((i * Math.PI * 2) / 5) * 0.9, 5.4, Math.sin((i * Math.PI * 2) / 5) * 0.9);
      frond.rotation.z = -0.8;
      frond.rotation.y = (i * Math.PI * 2) / 5;
      g.add(frond);
    }
  } else {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 2.2, 6), mats.trunk);
    trunk.position.y = 1.1;
    g.add(trunk);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(1.4, 5.2, 7), mats.foliageDark);
    crown.position.y = 4.2;
    g.add(crown);
  }
  g.scale.setScalar(scale);
  enableShadows(g, true, false);
  return g;
}
