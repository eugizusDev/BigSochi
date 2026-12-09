import {
  Color,
  DataTexture,
  FloatType,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  NearestFilter,
  RedFormat,
  Vector3,
  type Texture,
} from 'three/webgpu';
import {
  Fn,
  cameraPosition,
  cross,
  float,
  instanceIndex,
  instancedBufferAttribute,
  mix,
  normalize,
  positionLocal,
  positionWorld,
  screenUV,
  sin,
  smoothstep,
  texture,
  time,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { InstancedBufferAttribute, Node } from 'three/webgpu';
import type { Heightmap } from '../../lib/terrain/heightmap';
import { TERRAIN_WIDTH, TERRAIN_DEPTH, elevationToSceneY } from '../../lib/terrain/projection';

// TSL node materials for the terrain scroll section (pinned behind the
// "routes" and "hidden gems" feature rows - see TerrainScrollStage). Every one
// of these compiles to WGSL on the WebGPU backend and to GLSL on the WebGL2
// fallback from the SAME source - that is the entire reason for using TSL
// rather than hand-written shaders.
//
// These are plain factories, not hooks: they own no React state, and keeping
// them outside the component tree makes the disposal contract explicit (the
// caller disposes what it created).

// TSL's generated types are precise about node SUBCLASSES (vec3() yields a
// VarNode, mix() yields a plain Node), which makes an accumulator loop fail to
// typecheck even though every value is a vec3 at runtime. Naming the common
// supertype once is cleaner than casting at each step.
type Vec3Node = Node<'vec3'>;
type FloatNode = Node<'float'>;

// The elevation ramp keeps the product's SEMANTIC hues - azure coast, emerald
// foothill, violet alpine, white snow, the same scale that drives the route
// gradient and every POI card's elevation dot - but at roughly half the chroma.
//
// That desaturation is the whole point. Those tokens were designed for a 4px
// route line and a 8px dot, where full chroma reads as a precise signal. Applied
// to 40% of the viewport they read as a screensaver: the saturated violet in
// particular dominated everything between 1200 and 2000 m, which is most of the
// visible massif. Muted, the same hues become landscape and the eye goes back to
// the headline where it belongs.
const RAMP: readonly (readonly [number, string])[] = [
  [0, '#2b7f92'], // shoreline - azure
  [180, '#2f8a6a'], // coastal slope
  [650, '#3d8a4c'], // forest belt
  [1350, '#7d8a45'], // treeline, olive
  [1900, '#8579ad'], // alpine rock - violet, ~60% of the token's chroma
  [2450, '#eef2f6'], // snow
];

// Aerial perspective. Distant terrain loses contrast and shifts toward the sky
// colour because of the air between it and the viewer - it is the single
// strongest depth cue available, and its absence is what makes untreated 3D
// terrain read as a plastic toy regardless of polygon count.
// Tuned against the actual camera framing, not guessed. With the camera at
// (0, 5, 11.6) the terrain spans roughly 8.7 units away at the southern edge to
// 16.8 at the northern one. A FOG_NEAR below that first figure fogs the entire
// massif uniformly - which is what the first attempt did, washing the elevation
// ramp out completely and throwing away the product's whole claim that this map
// knows the terrain. Starting the haze just past the foreground keeps the near
// ridges fully saturated and lets only the back of the range recede.
const HAZE = '#e9eff7';
const FOG_NEAR = 10.5;
const FOG_FAR = 19.5;

// Cursor interaction, sized to the terrain (~12.1 x 8.9 units, peaks ~0.74 unit
// tall). The wave is a shallow swell - a fraction of real relief - so it reads
// as the surface responding to the cursor, not as a deformation. The radius is a
// local patch, not the whole massif.
const WAVE_AMP = 0.08;
const WAVE_RADIUS = 2.2;
const WAVE_FREQ = 4.0;
const WAVE_SPEED = 6.0;
// The pearl glow is tighter than the wave so the light has a clear centre.
const GLOW_RADIUS = 1.35;
const GLOW_INTENSITY = 0.6;
// Peak strength of the left-column text haze (0..1 veil under the headline).
const HAZE_LEFT = 0.62;

function toVec3(hex: string): Vec3Node {
  // Color applies sRGB -> working-space conversion, so the ramp matches what the
  // CSS tokens render as rather than being 20% too bright.
  const c = new Color(hex);
  return vec3(float(c.r), float(c.g), float(c.b));
}

/** Heightmap -> single-channel float texture. NearestFilter is load-bearing:
 *  R32Float is not filterable on WebGPU, and linear sampling silently produces
 *  a black texture on that backend. Smoothing happens on the CPU during decode
 *  (see heightmap.ts) precisely because the GPU cannot filter this format. */
export function makeHeightTexture(hm: Heightmap): Texture {
  const tex = new DataTexture(hm.data, hm.width, hm.height, RedFormat, FloatType);
  tex.magFilter = NearestFilter;
  tex.minFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export type TerrainMaterial = {
  readonly material: MeshStandardNodeMaterial;
  /** Returned so the caller can dispose it. `material.dispose()` does NOT free
   *  this: Material.dispose only walks the standard map slots (map, normalMap,
   *  ...), and a texture referenced from a positionNode/colorNode graph is
   *  invisible to it. Left implicit, it leaks a full float heightmap on the GPU
   *  every time the scene remounts. */
  readonly texture: Texture;
  /** Cursor world position uniform; update `.value` from a raycast hit. The
   *  ripple and glow read its xz. */
  readonly pointer: { value: Vector3 };
  /** 0..1 hover intensity uniform; driven to 1 on pointer move and decayed to 0
   *  so the ripple and glow fade when the cursor stops or leaves. */
  readonly hover: { value: number };
};

/**
 * Terrain surface: vertex displacement from the heightmap, normals recomputed
 * analytically, colour from the elevation ramp, then aerial perspective.
 *
 * Normals MUST be recomputed. A PlaneGeometry displaced in the vertex stage
 * keeps its original flat +Y normals, so every lighting calculation would treat
 * the mountains as a flat sheet and the relief would vanish under uniform
 * shading - the single most common way a displaced-plane terrain looks wrong.
 */
export function makeTerrainMaterial(hm: Heightmap, reducedMotion: boolean): TerrainMaterial {
  const tex = makeHeightTexture(hm);
  const mat = new MeshStandardNodeMaterial({ roughness: 0.96, metalness: 0 });

  // Cursor interaction uniforms. `pointer` is the world-space hit on the terrain
  // (only xz is read); `hover` is a 0..1 intensity the scene drives to 1 on move
  // and decays to 0, so the ripple and glow ease out when the cursor leaves. The
  // pointer starts far outside the terrain so nothing glows before the first move.
  const uPointer = uniform(new Vector3(0, 0, 1e4));
  const uHover = uniform(0);

  // Metres -> scene units, exaggeration already folded in.
  const unitsPerMetre = float(elevationToSceneY(1));
  const hUv = uv();

  mat.positionNode = Fn(() => {
    const h = texture(tex, hUv).r.mul(unitsPerMetre);
    // Rotation is baked into the geometry, so local +Y is up and the plane's
    // vertices start at y = 0.
    if (reducedMotion) {
      return positionLocal.add(vec3(float(0), h, float(0)));
    }
    // A travelling ripple around the cursor. positionLocal.xz == world xz here
    // (the -90deg rotation is baked into the vertices and the mesh is at the
    // origin), so a plain xz distance to the pointer is correct. Only the height
    // is nudged - normals stay from the heightmap - which keeps this to a couple
    // of ALU ops per vertex, cheap enough for the low-power WebGPU target.
    const d = positionLocal.xz.sub(uPointer.xz).length() as unknown as FloatNode;
    const ring = sin(d.mul(float(WAVE_FREQ)).sub(time.mul(float(WAVE_SPEED))));
    const falloff = smoothstep(float(WAVE_RADIUS), float(0), d);
    const wave = ring.mul(falloff).mul(uHover).mul(float(WAVE_AMP));
    return positionLocal.add(vec3(float(0), h.add(wave), float(0)));
  })();

  mat.normalNode = Fn(() => {
    const texel = vec2(float(1 / hm.width), float(1 / hm.height));
    const hL = texture(tex, hUv.sub(vec2(texel.x, float(0)))).r.mul(unitsPerMetre);
    const hR = texture(tex, hUv.add(vec2(texel.x, float(0)))).r.mul(unitsPerMetre);
    const hD = texture(tex, hUv.sub(vec2(float(0), texel.y))).r.mul(unitsPerMetre);
    const hU = texture(tex, hUv.add(vec2(float(0), texel.y))).r.mul(unitsPerMetre);

    // World-space distance spanned by the two-texel sample gap on each axis.
    const dx = float((2 * TERRAIN_WIDTH) / hm.width);
    const dz = float((2 * TERRAIN_DEPTH) / hm.height);

    // uv.v grows north and north is -Z, hence the negative dz component.
    const tangent = vec3(dx, hR.sub(hL), float(0));
    const bitangent = vec3(float(0), hU.sub(hD), dz.negate());
    // cross(tangent, bitangent) is what yields +Y on flat ground; the reverse
    // order points the surface inward and the terrain renders black.
    return normalize(cross(tangent, bitangent));
  })();

  mat.colorNode = Fn(() => {
    const metres = texture(tex, hUv).r;

    let acc: Vec3Node = toVec3(RAMP[0]![1]);
    for (let i = 1; i < RAMP.length; i += 1) {
      const lo = RAMP[i - 1]![0];
      const hi = RAMP[i]![0];
      acc = mix(acc, toVec3(RAMP[i]![1]), smoothstep(float(lo), float(hi), metres));
    }

    // Sea is flat and dark rather than ramp-blue, so the coastline reads as a
    // real edge instead of a gradient boundary.
    const sea = smoothstep(float(0), float(14), metres);
    const ground = mix(vec3(float(0.09), float(0.19), float(0.29)), acc, sea);

    // Aerial perspective: fade toward the haze with view distance. Terrain far
    // from the camera also sits behind the headline, so this doubles as the
    // contrast relief that makes the type readable over it.
    const dist = positionWorld.sub(cameraPosition).length() as unknown as FloatNode;
    const fog = smoothstep(float(FOG_NEAR), float(FOG_FAR), dist);

    // Dissolve the plane's own border into the haze. The bbox is a rectangle,
    // and without this its western and northern edges render as a dead-straight
    // cut across the image - the single clearest tell that the viewer is looking
    // at a mesh rather than a landscape. Fading the last ~9% of the UV range
    // turns that cut into distance.
    const eu = hUv.x.min(float(1).sub(hUv.x));
    const ev = hUv.y.min(float(1).sub(hUv.y));
    const inset = smoothstep(float(0), float(0.09), eu.min(ev));

    // Left-column atmospheric haze so the headline and lead stay legible over the
    // terrain. screenUV.x is 0 at the left viewport edge, so this fog band sits
    // under the text and holds there through camera parallax - "дымка тумана
    // чтобы виднелся текст" done in-scene rather than as a flat CSS scrim.
    const leftHaze = smoothstep(float(0.5), float(0.16), screenUV.x).mul(float(HAZE_LEFT));
    const veil = fog.max(float(1).sub(inset)).max(leftHaze);
    const litHaze = mix(ground, toVec3(HAZE), veil);

    // Pearl tint where the cursor rests. The emissive halo below adds the actual
    // light; this only cools the base so the glow reads as light ON the surface
    // rather than a sticker floating over it.
    const gd = positionWorld.xz.sub(uPointer.xz).length() as unknown as FloatNode;
    const glow = smoothstep(float(GLOW_RADIUS), float(0), gd).mul(uHover);
    const withGlow = mix(litHaze, vec3(float(0.9), float(0.94), float(1)), glow.mul(float(0.35)));

    return vec4(withGlow, float(1));
  })();

  // A real emissive bloom at the cursor - pearl-like light that ADDS rather than
  // only tints, so the surface looks touched. Zero while hover is 0, so the
  // terrain is inert until the cursor lands on it; the faint iridescent shimmer
  // is dropped under reduced motion.
  mat.emissiveNode = Fn(() => {
    const gd = positionWorld.xz.sub(uPointer.xz).length() as unknown as FloatNode;
    const glow = smoothstep(float(GLOW_RADIUS), float(0), gd).mul(uHover);
    const shimmer = reducedMotion
      ? float(0.85)
      : sin(gd.mul(float(7)).sub(time.mul(float(2)))).mul(float(0.22)).add(float(0.85));
    return vec3(float(0.72), float(0.86), float(1)).mul(glow).mul(shimmer).mul(float(GLOW_INTENSITY));
  })();

  return { material: mat, texture: tex, pointer: uPointer, hover: uHover };
}

/**
 * POI markers.
 *
 * InstancedMesh with a quad, NOT THREE.Points: `PointsNodeMaterial.sizeNode` is
 * never applied when the renderer sees `object.isPoints`, on either backend, so
 * a points cloud renders at a fixed 1px and the whole constellation disappears.
 * Instanced quads also let each marker carry its own colour and pulse phase.
 */
export function makeMarkerMaterial(
  colorAttr: InstancedBufferAttribute,
  reducedMotion: boolean,
): MeshBasicNodeMaterial {
  const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  // instancedBufferAttribute takes the node type as a runtime string, so its
  // return is typed Node<string>; the literal 'vec3' we pass is what it actually
  // is. Same story for .length(), which widens to Node<string>.
  const instanceColor = instancedBufferAttribute(colorAttr, 'vec3') as unknown as Vec3Node;

  // Soft disc with a brighter core, so a marker reads as a light source rather
  // than a flat sticker. A hard-edged square would read as a UI artefact.
  const d = uv().sub(vec2(float(0.5), float(0.5))).length() as unknown as FloatNode;
  const halo = smoothstep(float(0.5), float(0.06), d);
  const core = smoothstep(float(0.22), float(0.0), d);

  // Markers also recede: without this they punch through the haze at the far
  // edge of the map and betray the depth the terrain just established.
  const dist = positionWorld.sub(cameraPosition).length() as unknown as FloatNode;
  const fade = float(1).sub(smoothstep(float(FOG_NEAR), float(FOG_FAR), dist).mul(float(0.75)));

  if (reducedMotion) {
    const tint = mix(instanceColor, vec3(float(1), float(1), float(1)), core.mul(float(0.6)));
    return Object.assign(mat, { colorNode: vec4(tint, halo.mul(fade)) });
  }

  // Per-instance phase offset so the field shimmers rather than strobing in
  // unison. The pulse lives entirely in the shader - zero JS per frame.
  const phase = instanceIndex.toFloat().mul(float(0.7));
  const pulse = sin(time.mul(float(1.1)).add(phase)).mul(float(0.18)).add(float(1));
  const tint = mix(instanceColor, vec3(float(1), float(1), float(1)), core.mul(float(0.6)));
  mat.colorNode = vec4(tint.mul(pulse), halo.mul(fade));
  return mat;
}
