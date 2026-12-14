import * as T from './three.webgpu.min.js';
import { GLTFLoader } from './GLTFLoader.js';

// Tint once in the spread pose so the darker flight feathers and the golden
// nape move with the rig. The source texture and normal map supply the barbs.
function tintPlumage(mesh,pelvis,head) {
  const forward=head.clone().sub(pelvis).setY(0);
  const neck=forward.length();
  forward.normalize();
  const across=new T.Vector3(forward.z,0,-forward.x);
  const tint=new T.Color(),tips=new T.Color('#413d40'),gold=new T.Color('#cb9a63');
  const p=new T.Vector3(),count=mesh.geometry.attributes.position.count;
  const colour=new T.BufferAttribute(new Float32Array(count*3),3);
  const smooth=T.MathUtils.smoothstep;
  for(let i=0;i<count;i++) {
    mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld).sub(pelvis);
    const wing=Math.abs(p.dot(across))/neck,along=p.dot(forward)/neck;
    tint.set('#896c56').lerp(tips,Math.max(smooth(wing,1.3,3.8),smooth(-along,.1,1.4)));
    tint.lerp(gold,smooth(along,.37,.9)*(1-smooth(wing,.21,.56)));
    colour.setXYZ(i,tint.r,tint.g,tint.b);
  }
  mesh.geometry.setAttribute('color',colour);
  mesh.material.vertexColors=true;
  mesh.material.roughness=.8;
}

// The supplied White Eagle rig has one 0.6 s clip. Anchor its pelvis, ease
// back to the full-span frame after a burst and keep the original skinning.
export async function loadEagle() {
  const {scene, animations} = await new GLTFLoader().loadAsync('./eagle.glb');
  const mixer = new T.AnimationMixer(scene);
  const action = mixer.clipAction(animations[0]).play();
  const spread = .07, period = animations[0].duration;
  action.time = spread;
  mixer.update(0);
  scene.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(scene, true);
  const size = bounds.getSize(new T.Vector3());
  const center = bounds.getCenter(new T.Vector3());
  const pelvis = scene.getObjectByName('Bip01_Pelvis_02').getWorldPosition(new T.Vector3());
  const head = scene.getObjectByName('Bip01_Head_08').getWorldPosition(new T.Vector3());
  const model = new T.Group(), body = new T.Group();
  model.rotation.y = Math.atan2(head.x - pelvis.x, pelvis.z - head.z);
  model.scale.setScalar(3.35 / Math.max(size.x, size.z));
  scene.traverse(child => {
    if (!child.isMesh) return;
    child.frustumCulled = false;
    tintPlumage(child,pelvis,head);
  });
  scene.position.sub(pelvis.setZ(center.z));
  model.add(scene);
  body.add(model);
  let last = 0;
  return {
    body,
    soar(t, bank, roll, sprint) {
      const dt = T.MathUtils.clamp(t - last, 0, .12);
      last = t;
      if (!t) action.time = spread;
      const beat = sprint || (t > .8 && (t - .8) % 6.4 < 1.65);
      const rest = ((spread - action.time + period * 1.5) % period) - period / 2;
      action.time = (action.time + period + (beat ? dt * (sprint ? .95 : .7) : rest * Math.min(dt*6,1))) % period;
      mixer.update(0);
      body.rotation.set(.33 + Math.sin(t*1.6)*.025, -bank*.23, -bank*.78 + roll * Math.PI*2, 'ZXY');
    },
  };
}

// Local -Z is forward. Each feather is a curved vane with a raised shaft.
// Batch the plumage by joint, rather than issuing a draw call per feather.
function plumage() {
  const vertices = [], colors = [], indices = [];
  function feather(a, b, breadth, tint, arch, bend = 0) {
    const perpendicular = new T.Vector3(a[2] - b[2], 0, b[0] - a[0]).normalize();
    const base = new T.Color(tint);
    for (let i = 0; i <= 8; ++i) {
      const t = i / 8;
      const barbs = Math.pow(Math.sin(Math.PI * (.06 + .94 * t)), .38);
      const along = new T.Vector3(...a).lerp(new T.Vector3(...b), t);
      along.y += Math.sin(t * Math.PI) * arch;
      along.addScaledVector(perpendicular, Math.sin(Math.PI * t) * bend);
      for (let j = -2; j <= 2; j++) {
        const k = vertices.length / 3;
        const v = along.clone().addScaledVector(perpendicular, breadth * barbs * j / 2);
        v.y += (.5 - Math.abs(j) * .32) * breadth * barbs * .42;
        vertices.push(...v.toArray());
        const intensity = (j === 0 ? 1.24 : j === 1 ? .97 : j === -1 ? .81 : .48) *
          (t > .8 ? .69 : t > .46 && t < .58 ? 1.12 : 1);
        colors.push(...base.clone().multiplyScalar(intensity).toArray());
        if (j > -2 && i) indices.push(k - 6, k - 1, k, k - 6, k, k - 5);
      }
    }
  }
  function mesh() {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return new T.Mesh(geometry, new T.MeshStandardMaterial({ vertexColors:true, side:T.DoubleSide }));
  }
  return { feather, mesh };
}

function wing() {
  const joint = new T.Group();
  const arm = plumage(), hand = plumage();
  const palette = ['#604632', '#513827', '#674831', '#72513a', '#503a2e'];
  // Secondaries overlap; the outline has a slight narrowing at the wrist.
  for (let i = 0; i < 21; i++) {
    const t = i / 20, x = .06 + t * .96, y = Math.sin(t * 2.3) * .115;
    const lead = -.14 - t * .155;
    arm.feather([x, y, lead], [x + .12 + t * .14, y - .035, .39 - t * .19], .083, palette[i % 5], .067);
    arm.feather([x, y + .02, lead], [x + .16, y + .045, .18 - t * .19], .076, '#96683f', .076);
    arm.feather([x, y + .03, lead - .025], [x + .14, y + .095, .03 - t * .19], .066,
      i % 2 ? '#744b2b' : '#82562e', .042);
  }
  // Broad, slotted primaries are the identifying silhouette of a soaring eagle.
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const tx = .47 + .48 * Math.sin(.24 + t * 2.52) - .33 * t;
    const ty = .04 - .09 * t + .05 * Math.cos(t * 5);
    hand.feather([-.13 + t * .17, .01, -.29 + .23 * t], [tx, ty, -.38 + t * .7], .069,
      i % 2 ? '#332a28' : '#412f26', -.045, -.066);
    hand.feather([-.12, .028, -.29 + .29 * t], [tx * .59, ty * .55, -.29 + .47 * t], .087,
      palette[i % 5], .032);
  }
  const palm = hand.mesh();
  palm.position.set(.9, .105, 0);
  joint.add(arm.mesh(), palm);
  return { joint, palm };
}

function torso() {
  const group = new T.Group();
  const coat = plumage();
  const oval = (hex, x, y, z, width, height, depth) => {
    const part = new T.Mesh(new T.SphereGeometry(1, 24, 16), new T.MeshStandardMaterial({color:hex}));
    part.position.set(x, y, z);
    part.scale.set(width, height, depth);
    group.add(part);
    return part;
  };
  oval('#543826', 0, 0, .05, .155, .155, .465);
  oval('#a36c34', 0, .065, -.33, .118, .118, .192);
  oval('#eba23b', 0, .04, -.503, .053, .048, .11).rotation.x = -.35;
  for (const sign of [-1, 1]) oval('#241814', .09 * sign, .09, -.431, .018, .018, .024);
  for (let i = -7; i <= 7; ++i) {
    const t = i / 7;
    coat.feather([t * .062, .009, .18], [t * .243, -.055, .745 - .082 * t * t], .051,
      i % 2 ? '#4a3429' : '#6a4e39', .03);
    for (let row = 0; row < 5; row++) {
      const z = -.47 + row * .146, y = .15 - t * t * .09;
      coat.feather([t * .071, y, z], [t * .186, y - .046, z + .302], .04,
        ['#ca914a', '#b57a37', '#926036', '#67432c', '#513724'][row], .043);
    }
  }
  group.add(coat.mesh());
  return group;
}

export function makeEagle() {
  const body = torso(), left = wing(), right = wing();
  left.joint.scale.x = -1;
  body.add(left.joint, right.joint);
  return {
    body,
    soar(t, bank, roll, sprint) {
      const beat = sprint ? Math.sin(t * 10) : Math.sin(t * 5) * Math.max(0, Math.cos(t * .81)) ** 6;
      const spread = .047 + .026 * Math.sin(t * 2.1) + beat * .27;
      left.joint.rotation.z = -spread - bank * .034;
      right.joint.rotation.z = spread - bank * .034;
      left.palm.rotation.z = right.palm.rotation.z = .028 + .06 * Math.sin(t * 2.5) + .21 * beat;
      body.rotation.set(.33 + beat * .04, -bank * .21, -bank * .72 + roll * Math.PI * 2, 'ZXY');
    },
  };
}
