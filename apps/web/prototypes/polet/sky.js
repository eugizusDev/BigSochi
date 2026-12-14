import * as T from './three.webgpu.min.js';
import { skyState, SOCHI } from './flight/sun.js';
import { detailTexture } from './flight/detail.js';

const {Fn,uniform,vec2,vec3,texture,positionWorld,cameraPosition,mix,smoothstep,dot}=T.TSL;

export function sochiHour() {
  const date=new Date(Date.now()+SOCHI.utcOffsetH*3600e3);
  return Math.round((date.getUTCHours()+date.getUTCMinutes()/60)*4)/4;
}

export function sharedUniforms(map,tier) {
  const size=tier==='high'?512:256;
  const grain=new T.DataTexture(detailTexture(size),size,size);
  grain.wrapS=grain.wrapT=T.RepeatWrapping;
  grain.magFilter=T.LinearFilter;
  grain.minFilter=T.LinearMipmapLinearFilter;
  // Detail is already band-limited by the three distance bands and TAA.
  // Reserve anisotropic sampling for the imagery and coastline.
  grain.anisotropy=1;
  grain.generateMipmaps=true;grain.needsUpdate=true;
  const u={grain,extent:vec2(map.width,map.depth),clock:uniform(0),scale:uniform(1),
    roads:uniform(1),rivers:uniform(1),buildings:uniform(1),trees:uniform(1),satellite:uniform(1),shadows:uniform(1),
    lamps:uniform(0),stars:uniform(0),fog:uniform(0),sight:uniform(0),cover:uniform(0),rain:uniform(0),drift:uniform(0),
    weightsA:uniform(new T.Vector4()),weightsB:uniform(new T.Vector4())};
  for(const name of ['keyLight','sunDirection','sun','sky','zenith','horizon','glow']) {
    u[name]=uniform(new T.Vector3());
  }
  return u;
}

export function applySky(u,renderer,lights,options) {
  const {hour,weather,scale,roads,rivers,surface,relief}=options;
  const s=skyState(new Date(),hour);
  for(const name of ['sun','sky','zenith','horizon','glow']) u[name].value.fromArray(s[name]);
  for(const name of ['keyLight','sunDirection']) u[name].value.copy(s[name]);
  const {cover,fog,rain}=weather;
  u.cover.value=cover;u.rain.value=rain;u.fog.value=fog;
  u.stars.value=s.stars*(1-cover);u.lamps.value=s.lamps;
  const cloud=Math.max(0,cover-.08);
  u.sun.value.multiplyScalar(1-.84*cloud);
  u.glow.value.multiplyScalar(1-cloud);
  u.sky.value.lerp(u.horizon.value,cloud*.32).multiplyScalar(1-.22*rain);
  u.zenith.value.lerp(u.horizon.value,cloud*.72).multiplyScalar(1-.42*rain);
  u.horizon.value.multiplyScalar(1-.33*rain);
  u.roads.value=+roads;u.rivers.value=+rivers;u.buildings.value=+options.buildings;u.trees.value=+options.trees;
  u.satellite.value={schematic:.37,terrain:.09,satellite:.88}[surface];
  u.scale.value=scale;u.shadows.value=+relief;
  const angle=(Math.atan2(s.keyLight.z,s.keyLight.x)*4/Math.PI+8)%8;
  const lo=Math.floor(angle),weights=new Float32Array(8);
  weights[lo]=1-(angle-lo);weights[(lo+1)%8]=angle-lo;
  u.weightsA.value.fromArray(weights);u.weightsB.value.fromArray(weights,4);
  renderer.toneMappingExposure=s.exposure;
  for(const {sun,ambient} of lights) {
    if(!sun.target.parent) sun.position.copy(u.keyLight.value);
    sun.color.fromArray(u.sun.value.toArray());sun.intensity=1.3;
    ambient.color.fromArray(u.sky.value.toArray());ambient.intensity=4;
    ambient.groundColor.fromArray(u.horizon.value.toArray()).multiplyScalar(.45);
  }
}

export function skyColour(u,ray) {
  const rise=smoothstep(-.04,.55,ray.y).pow(.53);
  const facing=dot(ray,u.sunDirection).saturate();
  const high=mix(u.horizon,u.zenith,rise);
  const glow=u.glow.mul(facing.pow(9).mul(.64).add(facing.pow(128).mul(.9)));
  return high.add(glow);
}

export function atmosphere(u,lit,world,ray,d) {
  const h=world.y.max(0).div(u.scale);
  // Integrate an exponential layer along the view ray (Simpson's rule).
  // Lower, denser mist stays in valleys; crests project through it.
  const eye=cameraPosition.y.max(0).div(u.scale);
  const near=eye.div(-2.15).exp(),far=h.div(-2.15).exp();
  const column=near.add(far).add(near.mul(far).sqrt().mul(4)).div(6);
  const mist=h.min(eye).div(mix(-.11,-.62,u.fog)).exp();
  const density=column.mul(.8).add(.2).mul(u.fog.mul(5).add(1)).div(35);
  const depth=d.sub(.18).max(0).mul(density).mul(mist.mul(u.fog.mul(2).add(.32)).add(1));
  const air=skyColour(u,ray);
  const forward=dot(ray,u.sunDirection).saturate().pow(7);
  const haze=u.sky.mul(vec3(.71,.82,.98)).add(u.sun.mul(forward).mul(.17));
  const scatter=mix(haze,air,smoothstep(1.2,38,d).max(u.fog.mul(.7)));
  const colour=mix(scatter,lit,depth.mul(u.sight.mul(.5).sub(1)).exp());
  return mix(colour,air,smoothstep(83,144,d));
}

export function createSky(u) {
  const material=new T.MeshBasicNodeMaterial({side:T.BackSide,depthWrite:false,fog:false});
  material.colorNode=Fn(()=>{
    const ray=positionWorld.sub(cameraPosition).normalize();
    const disk=smoothstep(.99989,.99998,dot(ray,u.keyLight));
    const starCell=ray.div(ray.y.max(.015).add(.1)).xz.mul(320);
    const starHash=dot(starCell.floor(),vec2(12.37,58.31)).sin().mul(4387.7).fract();
    const stars=smoothstep(.994,1,starHash).mul(u.stars).mul(smoothstep(.04,.3,ray.y));
    const drift=ray.xz.div(ray.y.max(.03).add(.11)).mul(.21).add(vec2(.0012,-.00045).mul(u.clock));
    const cloud=texture(u.grain,drift);
    const field=cloud.a.mul(.7).add(cloud.r.mul(.17)).add(texture(u.grain,drift.mul(2.6)).a.mul(.13));
    const veil=smoothstep(.59,.87,field.add(u.cover.mul(.46))).mul(smoothstep(.01,.22,ray.y));
    const colour=skyColour(u,ray).add(u.sun.mul(disk.mul(4))).add(vec3(stars));
    const clouds=u.horizon.mul(field.mul(.69).add(.8)).mul(u.rain.mul(.35).oneMinus());
    return mix(colour,clouds,veil.mul(u.cover.mul(.42).add(.58)));
  })();
  const mesh=new T.Mesh(new T.SphereGeometry(195,40,28),material);
  // Let opaque terrain reject covered sky pixels before shading the clouds.
  mesh.renderOrder=10;
  return mesh;
}

// Camera-local, depth-tested streaks. No fullscreen pass and no per-frame
// buffer writes. The daylight clock, unlike the physics clock, never warps.
export function rainfall(scene,u) {
  const {vec4,hash,instanceIndex,positionGeometry,cameraProjectionMatrix,varying}=T.TSL;
  const geometry=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2));
  geometry.instanceCount=1600;
  const id=instanceIndex.toFloat(),random=i=>hash(id.add(i*997));
  const t=random(1).add(u.clock.mul(random(2).mul(.6).add(.74))).fract();
  const x=random(3).sub(.5).mul(3.3);
  const y=t.mul(-1.6).add(.8),z=random(4).mul(.042).add(.014);
  const uv=positionGeometry.xy;
  const tip=uv.y.mul(random(5).mul(.009).add(.004));
  const width=random(6).mul(.00036).add(.00038);
  const pt=vec3(x.add(uv.x.mul(width)).sub(y.add(tip).mul(u.drift)),y.add(tip),-1).mul(z);
  const mat=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,fog:false});
  mat.vertexNode=cameraProjectionMatrix.mul(vec4(pt,1));
  mat.colorNode=u.horizon.mul(1.5);
  const along=varying(uv.y);
  mat.opacityNode=smoothstep(-1,-.46,along).mul(smoothstep(-.46,1,along).oneMinus()).mul(u.rain).mul(.38);
  const rain=new T.Mesh(geometry,mat);
  rain.frustumCulled=false;rain.renderOrder=27;
  scene.add(rain);
  return rain;
}
