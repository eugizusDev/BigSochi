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
    roads:uniform(1),rivers:uniform(1),buildings:uniform(1),satellite:uniform(1),shadows:uniform(1),
    lamps:uniform(0),stars:uniform(0),fog:uniform(0),sight:uniform(0),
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
  u.stars.value=s.stars;u.lamps.value=s.lamps;
  u.fog.value={clear:0,mist:.35,fog:1}[weather];
  u.roads.value=+roads;u.rivers.value=+rivers;u.buildings.value=+options.buildings;
  u.satellite.value={schematic:.37,terrain:.09,satellite:.88}[surface];
  u.scale.value=scale;u.shadows.value=+relief;
  const angle=(Math.atan2(s.keyLight.z,s.keyLight.x)*4/Math.PI+8)%8;
  const lo=Math.floor(angle),weights=new Float32Array(8);
  weights[lo]=1-(angle-lo);weights[(lo+1)%8]=angle-lo;
  u.weightsA.value.fromArray(weights);u.weightsB.value.fromArray(weights,4);
  renderer.toneMappingExposure=s.exposure;
  for(const {sun,ambient} of lights) {
    sun.position.copy(u.keyLight.value);
    sun.color.fromArray(s.sun);sun.intensity=1.3;
    ambient.color.fromArray(s.sky);ambient.intensity=4;
    ambient.groundColor.fromArray(s.horizon).multiplyScalar(.45);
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
  // Approximate the density integral along the view ray: a distant summit
  // viewed from the coast still has sea-level haze in front of it.
  const mean=h.add(cameraPosition.y.div(u.scale)).mul(.5);
  const density=mean.div(-2.6).exp().mul(.73).add(.27).mul(u.fog.mul(4).add(1)).div(37);
  const mist=h.div(mix(.085,.33,u.fog)).negate().exp().mul(smoothstep(.15,.55,h).oneMinus());
  const depth=d.sub(.4).max(0).mul(density).mul(mist.mul(1.7).add(1));
  const air=skyColour(u,ray);
  const scatter=mix(u.sky.mul(.8),air,smoothstep(1.2,34,d));
  const colour=mix(scatter,lit,depth.negate().exp());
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
    const drift=ray.xz.div(ray.y.max(.03).add(.11)).mul(.21).add(u.clock.mul(.0006));
    const cloud=texture(u.grain,drift);
    const veil=smoothstep(.56,.94,cloud.a.mul(.78).add(cloud.r.mul(.22))).mul(smoothstep(.01,.22,ray.y));
    const colour=skyColour(u,ray).add(u.sun.mul(disk.mul(4))).add(vec3(stars));
    return mix(colour,u.horizon.mul(1.12),veil.mul(.59));
  })();
  const mesh=new T.Mesh(new T.SphereGeometry(195,40,28),material);
  // Let opaque terrain reject covered sky pixels before shading the clouds.
  mesh.renderOrder=10;
  return mesh;
}
