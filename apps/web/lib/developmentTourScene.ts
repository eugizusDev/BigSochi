import * as THREE from 'three';
import type { DevelopmentArchitecture, TourViewpoint } from './developmentArchitecture';

// Procedural Three.js architectural maquette & virtual tour engine.
//
// Each development is constructed from its verified architectural specification
// (typology, building count, variable floor heights, facade materials, site
// amenities, and Greater Sochi coastal/mountain/river setting) at 1 unit = 1 m.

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

// Deterministic PRNG seeded by slug so every development has a stable,
// reproducible tree/site arrangement with zero random flicker across opens.
function createRng(seedStr: string): () => number {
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

type MaterialKit = {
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
};

function createMaterials(arch: DevelopmentArchitecture): MaterialKit {
  const { palette } = arch;
  return {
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
      roughness: 0.16,
      metalness: 0.65,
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

function enableShadows(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      node.castShadow = cast;
      node.receiveShadow = receive;
    }
  });
}

// Generic architectural block with floor-by-floor glazing, balcony bands,
// ground-floor lobby podium, and roof parapet.
function buildTowerBlock(
  width: number,
  depth: number,
  floors: number,
  mats: MaterialKit,
  options?: {
    readonly floorHeight?: number;
    readonly balconyOverhang?: number;
    readonly verticalFins?: boolean;
    readonly neoclassic?: boolean;
    readonly pitchedRoof?: boolean;
    readonly greenRoof?: boolean;
  },
): THREE.Group {
  const group = new THREE.Group();
  const fh = options?.floorHeight ?? 3.2;
  const totalH = floors * fh;
  const overhang = options?.balconyOverhang ?? 0.55;

  // Ground-floor podium / lobby
  const lobbyH = Math.min(fh * 1.25, totalH * 0.45);
  const podium = new THREE.Mesh(new THREE.BoxGeometry(width + 0.6, lobbyH, depth + 0.6), mats.darkBase);
  podium.position.y = lobbyH / 2;
  group.add(podium);

  const lobbyGlass = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.72, lobbyH * 0.62, depth + 0.72),
    mats.glass,
  );
  lobbyGlass.position.y = lobbyH * 0.5;
  group.add(lobbyGlass);

  // Main structural core
  const bodyH = Math.max(2.5, totalH - lobbyH);
  const core = new THREE.Mesh(new THREE.BoxGeometry(width, bodyH, depth), mats.wall);
  core.position.y = lobbyH + bodyH / 2;
  group.add(core);

  // Recessed glass bands + projecting floor slabs / balconies
  const upperFloors = Math.max(1, floors - 1);
  for (let f = 0; f < upperFloors; f++) {
    const yBase = lobbyH + f * fh;
    const glassBand = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.14, fh * 0.56, depth + 0.14),
      mats.glass,
    );
    glassBand.position.y = yBase + fh * 0.52;
    group.add(glassBand);

    // Projecting slab / balcony cornice
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(width + overhang * 2, 0.28, depth + overhang * 2),
      f % 3 === 0 ? mats.accent : mats.trim,
    );
    slab.position.y = yBase + 0.14;
    group.add(slab);
  }

  // Vertical mullions / pilasters
  if (options?.verticalFins || options?.neoclassic) {
    const step = options.neoclassic ? 4.2 : 3.6;
    const countX = Math.max(2, Math.floor(width / step));
    const finW = options.neoclassic ? 0.55 : 0.28;
    for (let i = 0; i <= countX; i++) {
      const x = -width / 2 + (i * width) / countX;
      for (const side of [-1, 1]) {
        const pilaster = new THREE.Mesh(
          new THREE.BoxGeometry(finW, bodyH + 0.4, finW),
          options.neoclassic ? mats.trim : mats.accent,
        );
        pilaster.position.set(x, lobbyH + bodyH / 2, side * (depth / 2 + 0.22));
        group.add(pilaster);
      }
    }
  }

  // Neoclassic crown cornice + semicircular balcony bays
  if (options?.neoclassic) {
    const cornice = new THREE.Mesh(
      new THREE.BoxGeometry(width + 1.4, 0.65, depth + 1.4),
      mats.trim,
    );
    cornice.position.y = totalH + 0.3;
    group.add(cornice);

    const bayGeo = new THREE.CylinderGeometry(2.1, 2.1, 0.32, 16, 1, false, -Math.PI / 2, Math.PI);
    for (let f = 1; f < upperFloors; f += 2) {
      const bay = new THREE.Mesh(bayGeo, mats.trim);
      bay.position.set(0, lobbyH + f * fh + 0.16, depth / 2 + 0.3);
      group.add(bay);
    }
  }

  // Roof treatment
  if (options?.pitchedRoof) {
    const ridgeH = Math.min(4.2, Math.max(2.2, depth * 0.28));
    const shape = new THREE.Shape();
    shape.moveTo(-depth / 2 - 0.6, 0);
    shape.lineTo(0, ridgeH);
    shape.lineTo(depth / 2 + 0.6, 0);
    shape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(shape, {
      depth: width + 1.2,
      bevelEnabled: false,
    });
    roofGeo.rotateY(Math.PI / 2);
    const pitched = new THREE.Mesh(roofGeo, mats.roof);
    pitched.position.set(-width / 2 - 0.6, totalH, 0);
    group.add(pitched);
  } else {
    const parapet = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.5, 0.75, depth + 0.5),
      mats.accent,
    );
    parapet.position.y = totalH + 0.35;
    group.add(parapet);

    const roofSurface = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.4, 0.2, depth - 0.4),
      options?.greenRoof ? mats.foliageLight : mats.roof,
    );
    roofSurface.position.y = totalH + 0.55;
    group.add(roofSurface);
  }

  enableShadows(group);
  return group;
}

// Bionic organic wave building (Volna Residences, Benefit Sea Breeze).
function buildBionicWaveBlock(
  length: number,
  depth: number,
  floors: number,
  mats: MaterialKit,
): THREE.Group {
  const group = new THREE.Group();
  const fh = 3.4;

  for (let f = 0; f < floors; f++) {
    const taper = 1 - f * 0.06;
    const w = length * taper;
    const d = depth * (1 - f * 0.04);
    const waveShift = Math.sin(f * 0.8) * 1.4;

    // Sculpted elliptical-wave terrace slab
    const shape = new THREE.Shape();
    const rx = w / 2;
    const ry = d / 2;
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const ripple = 1 + 0.09 * Math.sin(a * 3 + f * 0.6);
      const x = Math.cos(a) * rx * ripple;
      const y = Math.sin(a) * ry * ripple;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }

    const slabGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.45, bevelEnabled: false });
    slabGeo.rotateX(-Math.PI / 2);
    const slab = new THREE.Mesh(slabGeo, f === 0 ? mats.trim : mats.wall);
    slab.position.set(waveShift, f * fh, 0);
    group.add(slab);

    // Recessed curved glass floor
    const glassGeo = new THREE.ExtrudeGeometry(shape, { depth: fh - 0.45, bevelEnabled: false });
    glassGeo.rotateX(-Math.PI / 2);
    glassGeo.scale(0.86, 1, 0.82);
    const glass = new THREE.Mesh(glassGeo, mats.glass);
    glass.position.set(waveShift, f * fh + 0.45, 0);
    group.add(glass);
  }

  // Green rooftop terrace
  const topR = Math.min(length, depth) * 0.34;
  const greenCap = new THREE.Mesh(
    new THREE.CylinderGeometry(topR, topR * 1.05, 0.35, 28),
    mats.foliageLight,
  );
  greenCap.position.set(0, floors * fh + 0.15, 0);
  group.add(greenCap);

  enableShadows(group);
  return group;
}

// Glass-roofed central atrium building (Atrium Avenue).
function buildAtriumBlock(floors: number, mats: MaterialKit): THREE.Group {
  const group = new THREE.Group();
  const fh = 3.2;
  const h = floors * fh;
  const wingW = 14;
  const wingD = 34;
  const gap = 12;

  const leftWing = buildTowerBlock(wingW, wingD, floors, mats, {
    floorHeight: fh,
    verticalFins: true,
  });
  leftWing.position.set(-(gap / 2 + wingW / 2), 0, 0);
  group.add(leftWing);

  const rightWing = buildTowerBlock(wingW, wingD, floors, mats, {
    floorHeight: fh,
    verticalFins: true,
  });
  rightWing.position.set(gap / 2 + wingW / 2, 0, 0);
  group.add(rightWing);

  // Connecting back bridge
  const bridge = buildTowerBlock(gap + 2, 9, floors, mats, { floorHeight: fh });
  bridge.position.set(0, 0, -wingD / 2 + 4.5);
  group.add(bridge);

  // Iconic barrel-vaulted glass atrium skylight spanning the courtyard
  const vaultGeo = new THREE.CylinderGeometry(
    gap / 2 + 1.2,
    gap / 2 + 1.2,
    wingD - 4,
    20,
    1,
    true,
    0,
    Math.PI,
  );
  vaultGeo.rotateZ(Math.PI / 2);
  vaultGeo.rotateY(Math.PI / 2);
  const vault = new THREE.Mesh(vaultGeo, mats.glass);
  vault.position.set(0, h + 0.4, 1);
  group.add(vault);

  // Atrium steel ribs
  for (let z = -12; z <= 12; z += 6) {
    const rib = new THREE.Mesh(
      new THREE.TorusGeometry(gap / 2 + 1.3, 0.22, 8, 20, Math.PI),
      mats.accent,
    );
    rib.position.set(0, h + 0.4, z);
    group.add(rib);
  }

  enableShadows(group);
  return group;
}

// M-shaped deluxe terraced coastal ensemble (MANTERA Residence by Megabudka).
function buildMShapedDeluxe(mats: MaterialKit): THREE.Group {
  const group = new THREE.Group();
  const wings = [
    { x: -28, z: 0, w: 12, d: 34, fl: 6 },
    { x: -12, z: -6, w: 16, d: 18, fl: 8 },
    { x: 12, z: -6, w: 16, d: 18, fl: 8 },
    { x: 28, z: 0, w: 12, d: 34, fl: 6 },
  ];
  for (const b of wings) {
    const wing = buildTowerBlock(b.w, b.d, b.fl, mats, {
      floorHeight: 3.4,
      neoclassic: true,
      greenRoof: true,
      balconyOverhang: 0.9,
    });
    wing.position.set(b.x, 0, b.z);
    group.add(wing);
  }
  // Central brass-trimmed colonnade pavilion
  const center = buildTowerBlock(14, 12, 7, mats, {
    floorHeight: 3.4,
    neoclassic: true,
    balconyOverhang: 1.0,
  });
  center.position.set(0, 0, -14);
  group.add(center);

  enableShadows(group);
  return group;
}

function buildTree(isPalm: boolean, scale: number, mats: MaterialKit): THREE.Group {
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

function buildPool(width: number, depth: number, mats: MaterialKit): THREE.Group {
  const g = new THREE.Group();
  const deck = new THREE.Mesh(new THREE.BoxGeometry(width + 3.2, 0.35, depth + 3.2), mats.poolDeck);
  deck.position.y = 0.18;
  g.add(deck);
  const water = new THREE.Mesh(new THREE.BoxGeometry(width, 0.42, depth), mats.poolWater);
  water.position.y = 0.2;
  g.add(water);
  enableShadows(g, false, true);
  return g;
}

function buildMasterplan(arch: DevelopmentArchitecture, mats: MaterialKit): {
  readonly root: THREE.Group;
  readonly radius: number;
  readonly maxHeight: number;
} {
  const root = new THREE.Group();
  const rng = createRng(arch.slug);
  const count = arch.buildingsCount;
  const fh = 3.2;
  const maxHeight = arch.floorsMax * fh;
  let radius = 48;

  // Optional elevated landscaped stylobate deck
  const stylobateY = arch.landscape.hasStylobate ? 4.2 : 0;
  if (arch.landscape.hasStylobate) {
    const stW = 92;
    const stD = 68;
    const stylobate = new THREE.Mesh(new THREE.BoxGeometry(stW, stylobateY, stD), mats.darkBase);
    stylobate.position.y = stylobateY / 2;
    const deckTop = new THREE.Mesh(new THREE.BoxGeometry(stW - 1, 0.25, stD - 1), mats.walkway);
    deckTop.position.y = stylobateY + 0.12;
    root.add(stylobate, deckTop);
  }

  const pickFloors = (index: number, total: number): number => {
    if (arch.floorsMin === arch.floorsMax) return arch.floorsMax;
    const ratio = total <= 1 ? 1 : (index % 3) / 2;
    return Math.round(arch.floorsMin + (arch.floorsMax - arch.floorsMin) * ratio);
  };

  // --- Place buildings according to the illustrative typology ---
  switch (arch.typology) {
    case 'm_shaped_deluxe': {
      const m = buildMShapedDeluxe(mats);
      m.position.y = stylobateY;
      root.add(m);
      radius = 58;
      break;
    }

    case 'club_atrium': {
      const atrium = buildAtriumBlock(arch.floorsMax, mats);
      atrium.position.y = stylobateY;
      root.add(atrium);
      radius = 38;
      break;
    }

    case 'bionic_waves': {
      const waveCount = Math.min(count, 5);
      const spacing = 26;
      for (let i = 0; i < waveCount; i++) {
        const angle = (i - (waveCount - 1) / 2) * 0.42;
        const b = buildBionicWaveBlock(
          waveCount === 1 ? 30 : 22,
          waveCount === 1 ? 18 : 13,
          pickFloors(i, waveCount),
          mats,
        );
        if (waveCount === 1) {
          b.position.set(0, stylobateY, 0);
        } else {
          const row = i % 2;
          b.position.set((i - (waveCount - 1) / 2) * spacing * 0.72, stylobateY, row * 20 - 12);
          b.rotation.y = angle * 0.4;
        }
        root.add(b);
      }
      radius = waveCount === 1 ? 34 : 62;
      break;
    }

    case 'british_townhouses': {
      // 19 townhouse blocks arranged in 4 lush hillside lanes
      const rows = 4;
      const cols = 5;
      let placed = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols && placed < count; c++) {
          const block = buildTowerBlock(14, 7.5, pickFloors(placed, count), mats, {
            floorHeight: 3.1,
            pitchedRoof: true,
            balconyOverhang: 0.25,
          });
          block.position.set((c - 2) * 20, r * 1.4, (r - 1.5) * 18);
          root.add(block);
          placed++;
        }
      }
      radius = 66;
      break;
    }

    case 'alpine_chalet': {
      // Main stepped mountain towers + cluster of pitched-roof private chalets
      const mainCount = Math.max(1, count);
      for (let i = 0; i < mainCount; i++) {
        const isSmallChalet = arch.floorsMax <= 5;
        const tower = buildTowerBlock(
          isSmallChalet ? 16 : 20,
          isSmallChalet ? 12 : 15,
          pickFloors(i, mainCount),
          mats,
          {
            floorHeight: 3.3,
            pitchedRoof: isSmallChalet,
            verticalFins: !isSmallChalet,
            balconyOverhang: 0.85,
          },
        );
        tower.position.set((i - (mainCount - 1) / 2) * 28, i * 1.2, -10);
        root.add(tower);
      }
      const chalets = arch.landscape.chaletsCount ?? 0;
      for (let i = 0; i < chalets; i++) {
        const chalet = buildTowerBlock(9.5, 7.5, 2, mats, {
          floorHeight: 3.0,
          pitchedRoof: true,
          balconyOverhang: 0.45,
        });
        const angle = (i / Math.max(1, chalets)) * Math.PI - Math.PI / 2;
        chalet.position.set(Math.sin(angle) * 34, 0, 14 + Math.cos(angle) * 14);
        chalet.rotation.y = -angle * 0.5;
        root.add(chalet);
      }
      radius = 58;
      break;
    }

    case 'neoclassic_palace': {
      const shown = Math.min(count, 8);
      if (shown === 1) {
        const mansion = buildTowerBlock(24, 18, arch.floorsMax, mats, {
          floorHeight: 3.4,
          neoclassic: true,
          balconyOverhang: 0.7,
        });
        root.add(mansion);
        radius = 36;
      } else {
        // Grand symmetrical court opening toward the sea/park
        for (let i = 0; i < shown; i++) {
          const t = shown === 1 ? 0 : i / (shown - 1);
          const angle = (t - 0.5) * Math.PI * 0.95;
          const dist = shown > 5 ? 42 : 32;
          const wing = buildTowerBlock(18, 12, pickFloors(i, shown), mats, {
            floorHeight: 3.35,
            neoclassic: true,
            greenRoof: arch.floorsMax <= 5,
            balconyOverhang: 0.75,
          });
          wing.position.set(Math.sin(angle) * dist, 0, -Math.cos(angle) * dist * 0.72);
          wing.rotation.y = -angle;
          root.add(wing);
        }
        radius = shown > 5 ? 68 : 54;
      }
      break;
    }

    case 'resort_highrise': {
      // Iconic elongated coastal modernist tower with flanking low-rise podiums
      const main = buildTowerBlock(42, 14, arch.floorsMax, mats, {
        floorHeight: 3.15,
        verticalFins: true,
        balconyOverhang: 0.9,
      });
      main.position.set(0, 0, -6);
      root.add(main);
      const spa = buildTowerBlock(22, 12, 2, mats, {
        floorHeight: 3.4,
        greenRoof: true,
      });
      spa.position.set(0, 0, 12);
      root.add(spa);
      radius = 52;
      break;
    }

    case 'coastal_pavilions': {
      const shown = Math.min(count, 20);
      const cols = Math.min(shown > 12 ? 5 : 4, shown);
      const rows = Math.ceil(shown / cols);
      for (let i = 0; i < shown; i++) {
        const r = Math.floor(i / cols);
        const c = i % cols;
        const pav = buildTowerBlock(17, 11, pickFloors(i, shown), mats, {
          floorHeight: 3.25,
          verticalFins: true,
          balconyOverhang: 0.85,
        });
        pav.position.set(
          (c - (cols - 1) / 2) * 24,
          r * 1.1,
          (r - (rows - 1) / 2) * 20 - 6,
        );
        root.add(pav);
      }
      radius = shown > 12 ? 84 : shown > 6 ? 68 : 54;
      break;
    }

    case 'stylobate_cascades': {
      const shown = Math.min(count, 8);
      for (let i = 0; i < shown; i++) {
        const row = Math.floor(i / 3);
        const col = i % 3;
        const tower = buildTowerBlock(17, 14, pickFloors(i, shown), mats, {
          floorHeight: 3.15,
          verticalFins: true,
          greenRoof: true,
          balconyOverhang: 0.65,
        });
        tower.position.set((col - 1) * 27, stylobateY + row * 1.8, row * 24 - 16);
        root.add(tower);
      }
      radius = 68;
      break;
    }

    case 'club_boutique': {
      const shown = Math.min(count, 4);
      for (let i = 0; i < shown; i++) {
        const b = buildTowerBlock(
          shown === 1 ? 24 : 20,
          shown === 1 ? 16 : 13,
          pickFloors(i, shown),
          mats,
          {
            floorHeight: 3.35,
            verticalFins: true,
            balconyOverhang: 0.95,
          },
        );
        b.position.set((i - (shown - 1) / 2) * 26, stylobateY, i % 2 === 0 ? -4 : 6);
        root.add(b);
      }
      radius = shown === 1 ? 36 : 48;
      break;
    }

    case 'monolith_towers':
    default: {
      const shown = Math.min(count, 15);
      const cols = shown >= 12 ? 5 : shown >= 7 ? 4 : 3;
      const rows = Math.ceil(shown / cols);
      for (let i = 0; i < shown; i++) {
        const r = Math.floor(i / cols);
        const c = i % cols;
        const tower = buildTowerBlock(15, 13, pickFloors(i, shown), mats, {
          floorHeight: 3.1,
          verticalFins: true,
          balconyOverhang: 0.55,
        });
        tower.position.set(
          (c - (cols - 1) / 2) * 23,
          stylobateY + (arch.landscape.setting === 'foothill' ? r * 1.6 : 0),
          (r - (rows - 1) / 2) * 23 - 6,
        );
        root.add(tower);
      }
      radius = shown >= 10 ? 82 : 66;
      break;
    }
  }

  // --- Site amenities: pools, parking, walkways, landscaping ---
  if (arch.landscape.hasPool) {
    const pools = Math.min(arch.landscape.poolCount ?? 1, 3);
    for (let p = 0; p < pools; p++) {
      const pool = buildPool(pools === 1 ? 22 : 14, 9, mats);
      pool.position.set((p - (pools - 1) / 2) * 20, stylobateY, radius * 0.42);
      root.add(pool);
    }
  }

  if (arch.landscape.hasParking) {
    const parking = buildTowerBlock(22, 14, 4, mats, {
      floorHeight: 2.6,
      balconyOverhang: 0.2,
    });
    parking.position.set(-radius * 0.62, 0, radius * 0.25);
    root.add(parking);
  }

  // Central promenade / pedestrian plaza
  const plaza = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.92, radius * 0.96, 0.16, 48),
    mats.walkway,
  );
  plaza.position.y = -0.05;
  plaza.receiveShadow = true;
  root.add(plaza);

  // Subtropical trees & palms around the perimeter
  const treeCount =
    arch.landscape.treesDensity === 'high' ? 46 : arch.landscape.treesDensity === 'medium' ? 28 : 16;
  const preferPalms = arch.landscape.setting === 'coastal' || arch.landscape.setting === 'urban_park';
  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * Math.PI * 2 + rng() * 0.25;
    const dist = radius * (0.72 + rng() * 0.42);
    const tree = buildTree(preferPalms ? rng() > 0.42 : rng() > 0.85, 0.85 + rng() * 0.55, mats);
    tree.position.set(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
    root.add(tree);
  }

  // Warm garden path bollards (illuminate at dusk)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.3, 6), mats.darkBase);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), mats.lampGlow);
    post.position.set(Math.cos(a) * radius * 0.65, 0.65, Math.sin(a) * radius * 0.65);
    bulb.position.set(Math.cos(a) * radius * 0.65, 1.35, Math.sin(a) * radius * 0.65);
    root.add(post, bulb);
  }

  // --- Ground & Greater Sochi environmental horizon ---
  const groundMat = new THREE.MeshStandardMaterial({
    color: arch.palette.ground,
    roughness: 0.95,
  });
  const ground = new THREE.Mesh(new THREE.CylinderGeometry(360, 360, 1.2, 64), groundMat);
  ground.position.y = -0.7;
  ground.receiveShadow = true;
  root.add(ground);

  if (arch.landscape.setting === 'coastal') {
    // Black Sea horizon in front (+Z)
    const seaMat = new THREE.MeshStandardMaterial({
      color: '#114d66',
      roughness: 0.22,
      metalness: 0.3,
    });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(720, 320), seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, -0.02, radius + 168);
    sea.receiveShadow = true;
    root.add(sea);

    if (arch.landscape.hasBeach) {
      const beachMat = new THREE.MeshStandardMaterial({ color: '#c8bea8', roughness: 0.95 });
      const beach = new THREE.Mesh(new THREE.BoxGeometry(260, 0.18, 22), beachMat);
      beach.position.set(0, -0.01, radius + 10);
      beach.receiveShadow = true;
      root.add(beach);
    }
  } else if (arch.landscape.setting === 'river') {
    const riverMat = new THREE.MeshStandardMaterial({
      color: '#1f6c80',
      roughness: 0.25,
      metalness: 0.2,
    });
    const river = new THREE.Mesh(new THREE.PlaneGeometry(420, 26), riverMat);
    river.rotation.x = -Math.PI / 2;
    river.position.set(0, 0.02, radius + 18);
    river.rotation.z = -0.08;
    root.add(river);
  }

  // Distant Caucasus ridge silhouette behind (-Z) for mountain & foothill sites
  if (arch.landscape.setting === 'mountain' || arch.landscape.setting === 'foothill') {
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: arch.landscape.setting === 'mountain' ? '#3a5159' : '#4a6463',
      roughness: 0.96,
    });
    for (let i = 0; i < 7; i++) {
      const h = (arch.landscape.setting === 'mountain' ? 88 : 52) + rng() * 48;
      const r = 68 + rng() * 44;
      const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), ridgeMat);
      peak.position.set((i - 3) * 84, h / 2 - 4, -220 - rng() * 55);
      peak.rotation.y = rng() * Math.PI;
      root.add(peak);
    }
  }

  return { root, radius, maxHeight };
}

export function mountDevelopmentTour(
  canvas: HTMLCanvasElement,
  arch: DevelopmentArchitecture,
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
  scene.fog = new THREE.Fog(skyColor.getHex(), 180, 440);

  const camera = new THREE.PerspectiveCamera(44, 1, 1, 900);

  const hemiLight = new THREE.HemisphereLight('#e7f2fa', '#4c5f47', 0.85);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#fff4de', 2.0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1536, 1536);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 420;
  sunLight.shadow.camera.left = -120;
  sunLight.shadow.camera.right = 120;
  sunLight.shadow.camera.top = 120;
  sunLight.shadow.camera.bottom = -120;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const mats = createMaterials(arch);
  const { root, radius, maxHeight } = buildMasterplan(arch, mats);
  scene.add(root);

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
    // Map 06:30..20:00 across an east-to-west southern Sochi sun arc
    const t = (sunHour - 6.5) / 13.5; // 0 = sunrise, 0.5 = solar noon, 1 = sunset
    const clamped = Math.max(0, Math.min(1, t));
    const elevAngle = Math.sin(clamped * Math.PI) * 1.05; // up to ~60°
    const azimAngle = -Math.PI * 0.65 + clamped * Math.PI * 1.3;
    const sunDist = 190;

    sunLight.position.set(
      Math.sin(azimAngle) * Math.cos(elevAngle) * sunDist,
      Math.max(10, Math.sin(elevAngle) * sunDist),
      Math.cos(azimAngle) * Math.cos(elevAngle) * sunDist,
    );

    const daylight = Math.max(0, Math.sin(clamped * Math.PI));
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
    mats.glass.emissiveIntensity = 0.04 + nightFactor * 0.92 + (isDusk ? 0.18 : 0);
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
    camera.position.set(cx, Math.max(2.5, cy), cz);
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
      renderer.dispose();
      // Browsers keep about 16 live contexts and drop the oldest - the catalogue map.
      renderer.forceContextLoss();
    },
  };
}
