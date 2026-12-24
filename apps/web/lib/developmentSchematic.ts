import * as THREE from 'three';
import type { DevelopmentArchitecture } from './developmentArchitecture';
import { buildTree, createRng, enableShadows, type MaterialKit } from './developmentTourKit';

// Schematic massing for developments whose real footprints are not published:
// building and storey counts are real, the arrangement and the forms are not.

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

export function buildSchematic(arch: DevelopmentArchitecture, mats: MaterialKit): {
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
