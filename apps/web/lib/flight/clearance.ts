// Scene kilometres. Survey heights stay unexaggerated. A building remains
// e.g. 40 m tall at every terrain scale; only its foundation moves.
type Point = { x: number; z: number };
type Surface = (x: number, z: number) => number;
type Block = Point & { c: number; s: number; a: number; b: number; height: number; groundX: number; groundZ: number };

export const LOW_PASS = .055;
export const WING_MARGIN = .006;
export const ROOF_MARGIN = .014;
const cell = .128;
const id = (i: number, j: number) => i * 16384 + j;

// Slab test in the building's own axes. Use the full oriented envelope even
// for a concave outline: a courtyard is not a safe descent corridor.
function entry(block: Block, from: Point, dx: number, dz: number, margin: number) {
  const { c, s, a, b } = block;
  const x = from.x - block.x, z = from.z - block.z;
  let lo = 0, hi = 1;
  function axis(origin: number, delta: number, size: number) {
    if (Math.abs(delta) < 1e-10) return Math.abs(origin) <= size;
    const u = (-size - origin) / delta, v = (size - origin) / delta;
    lo = Math.max(lo, Math.min(u, v));
    hi = Math.min(hi, Math.max(u, v));
    return lo <= hi;
  }
  return axis(x * c + z * s, dx * c + dz * s, a + margin)
    && axis(z * c - x * s, dz * c - dx * s, b + margin) ? lo : Infinity;
}

export function obstacleField(ground: Surface) {
  const cells = new Map<number, Block[]>();
  const index = (x: number) => Math.floor(x / cell);
  function add(x: number, z: number, width: number, depth: number, angle: number, height: number,
    groundX = x, groundZ = z) {
    const c = Math.cos(angle), s = Math.sin(angle), a = width / 2, b = depth / 2;
    const block = { x, z, c, s, a, b, height, groundX, groundZ };
    const w = Math.abs(c) * a + Math.abs(s) * b, d = Math.abs(s) * a + Math.abs(c) * b;
    for (let i = index(x - w); i <= index(x + w); i++) {
      for (let j = index(z - d); j <= index(z + d); j++) {
        const key = id(i, j);
        const list = cells.get(key);
        if (list) list.push(block);
        else cells.set(key, [block]);
      }
    }
  }

  // Return the highest required world-space Y. No discount anywhere on
  // this physics tick, then ramp up to the next roof before reaching it.
  function top(from: Point, to: Point, scale: number, margin = .005, preview = 0) {
    let dx = to.x - from.x, dz = to.z - from.z;
    const step = Math.hypot(dx, dz);
    if (preview && step) {
      dx *= 1 + preview / step;
      dz *= 1 + preview / step;
    }
    // Both local half-axes grow by margin. A corner at 45 degrees can
    // therefore reach the next cell even if a single-axis pad would miss it.
    const pad = margin * Math.SQRT2;
    const left = index(from.x + Math.min(dx, 0) - pad), right = index(from.x + Math.max(dx, 0) + pad);
    const near = index(from.z + Math.min(dz, 0) - pad), far = index(from.z + Math.max(dz, 0) + pad);
    let roof = -Infinity;
    for (let i = left; i <= right; i++) for (let j = near; j <= far; j++) {
      const blocks = cells.get(id(i, j));
      if (!blocks) continue;
      for (const block of blocks) {
        const t = entry(block, from, dx, dz, margin);
        if (!Number.isFinite(t)) continue;
        const ahead = Math.max(0, t * (step + preview) - step);
        roof = Math.max(roof, ground(block.groundX, block.groundZ) * scale + block.height - ahead * .46);
      }
    }
    return roof;
  }
  return { add, top };
}

// Keep the regional proxy settlements (up to 52 m) and the upper canopy
// (up to 33 m) below the flight envelope. Leave a transition at the seam.
export function freeFloor(weight: number) {
  return LOW_PASS + (1 - weight) * .03;
}

export function safeHeight(from: Point, to: Point, ground: Surface, field: ReturnType<typeof obstacleField>,
  scale: number, floor: number) {
  const base = ground(to.x, to.z);
  const roof = field.top(from, to, scale, WING_MARGIN, .22);
  let clearance = Math.max(floor, roof + ROOF_MARGIN - base * scale);
  const dx = to.x - from.x, dz = to.z - from.z;
  const length = Math.hypot(dx, dz);
  if (length && floor < .12) {
    // Sample the next ~second of terrain. Start rounding a rising ridge
    // early, without triggering a climb at the opposite side of a valley.
    for (const d of [.016, .04, .075, .12, .17]) {
      const rise = ground(to.x + dx * d / length, to.z + dz * d / length) - base;
      clearance = Math.max(clearance, rise + floor - d * .48);
    }
  }
  return clearance;
}
