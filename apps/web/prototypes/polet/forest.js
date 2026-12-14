import * as T from './three.webgpu.min.js';
import { coreWeight } from './reliefPasses.js';
import { overlay } from './surface.js';
import { canopyMaterial, crownCards, crownShadows } from './canopy.js';
import { atmosphere } from './sky.js';
import { propInstances } from './scenery.js';

const {Fn,If,uniform,vec2,vec3,vec4,uint,hash,storage,instancedArray,atomicStore,atomicAdd,atomicLoad,
  instanceIndex,texture,mix,smoothstep,dot}=T.TSL;

function treeMaterial(u,data,info,far,landUse) {
  if(landUse) {
    // The WebGL grove has no compute pass. Reject unsuitable sites in the
    // vertex stage using the same two maps, without reading them back to JS.
    const {density}=planting(data.xz,info.z,landUse,T.TSL.float(0));
    const visible=density.greaterThan(info.x).select(1,0);
    data=vec4(data.xyz,data.w.mul(visible));
    info=vec4(info.xy,.82,info.w);
  }
  const angle=info.x.mul(6.283),c=angle.cos(),s=angle.sin();
  const rotate=p=>vec2(c.mul(p.x).sub(s.mul(p.z)),s.mul(p.x).add(c.mul(p.z)));
  const tint=mix(vec3(.025,.056,.037),vec3(.087,.119,.047),info.w);
  const colour=mix(tint,vec3(.025,.069,.049),info.y.mul(.77));
  return canopyMaterial(u,data,info,colour,rotate,far);
}

function planting(p,canopy,{roads,parcels},d) {
  const plan=roads?roads.sample(p):vec4(0);
  const street=plan.g.max(plan.a).mul(smoothstep(.68,1.14,d).oneMinus());
  const lot=parcels?parcels.sample(p):vec4(0,0,0,1);
  const parcel=lot.rgb.mul(smoothstep(.79,1.14,d).oneMinus());
  const park=smoothstep(.69,.85,parcel.r);
  const woods=smoothstep(.87,.99,parcel.r);
  const reserved=parcel.g.max(parcel.b).max(parcel.r.mul(park.oneMinus()).mul(.3))
    .max(lot.a.oneMinus().mul(smoothstep(1.02,1.14,d).oneMinus()));
  const density=canopy.max(park.mul(.43).add(woods.mul(.54)))
    .mul(smoothstep(.035,.18,street.max(reserved)).oneMinus());
  return {density,park};
}

function foliage(map,u,p,sample,relief,d) {
  const {streets,satellite,photo}=relief;
  const uv=p.div(u.extent).add(.5);
  const colour=overlay(texture(map.imagery,uv).level(0).rgb,photo,p,d,10);
  const mask=overlay(texture(map.mask,uv).level(0).rgb,streets,p,d,4,
    fine=>vec3(smoothstep(.16,.26,fine.r),smoothstep(.22,.42,fine.gb))
      .max(smoothstep(.066,.24,fine.a.oneMinus())));
  const green=colour.g.sub(colour.r.mul(.9));
  // Shaded mountain woods also have a weak absolute green signal. Recover
  // these stands above the coastal belt without filling streets or clearings.
  const hill=smoothstep(.28,.92,sample.x);
  const canopy=smoothstep(.006,mix(.04,.023,hill),green).mul(smoothstep(.15,.32,colour.g).oneMinus());
  const clear=mask.r.max(mask.g).max(mask.b);
  const {density,park}=planting(p,canopy,relief,d);
  const local=density.mul(smoothstep(.035,.18,clear).oneMinus());
  const dry=satellite?.waterAlpha?overlay(vec3(1),satellite,p,d,23,
    fine=>vec3(smoothstep(.89,.99,fine.a))).x:1;
  const regional=smoothstep(.79,.98,sample.y).mul(smoothstep(.15,.4,sample.z)).mul(dry);
  return mix(regional,local,coreWeight(p,u.extent)).mul(smoothstep(1.86,2.24,sample.x).oneMinus())
    .mul(smoothstep(.002,.016,sample.x).max(park));
}

// Like Yaraltay, cull jittered cells on the GPU and compact visible stems
// directly into the next indexed draw. No readback in the animation loop.
function indirectGrove(scene,renderer,map,light,u,far,relief) {
  const geometry=crownCards(far);
  const side=328,cell=far?.018:.0075,limit=far?42800:34000;
  const argumentsBuffer=new T.IndirectStorageBufferAttribute(new Uint32Array([geometry.index.count,0,0,0,0]),5);
  geometry.setIndirect(argumentsBuffer);
  geometry.instanceCount=limit;
  const draws=storage(argumentsBuffer,'uint',5).toAtomic(),count=draws.element(1);
  const places=instancedArray(limit,'vec4'),looks=instancedArray(limit,'vec4');
  const screen=uniform(new T.Matrix4()),eye=uniform(new T.Vector3()),center=uniform(new T.Vector2());
  const shadow=far?null:crownShadows(renderer,u,geometry,places,looks,eye);
  // The stadium bowl is a multipolygon with grass on the pitch. Neither
  // satellite greenness nor the building mask alone excludes that hole.
  const stadium=map.point([39.95588,43.40197]);
  const ledge=uniform(new T.Vector2());
  const reset=Fn(()=>{atomicStore(count,uint(0));})().compute(1);
  const plant=Fn(()=>{
    const tile=vec2(instanceIndex.mod(uint(side)),instanceIndex.div(uint(side)))
      .sub(side/2).add(center.div(cell).floor()).toVar();
    const positive=tile.add(100000);
    const seed=positive.x.toUint().add(positive.y.toUint().mul(uint(224737)));
    const random=i=>hash(seed.add(uint(1000003*i)));
    const p=tile.add(vec2(random(1),random(2))).mul(cell).toVar();
    const d=p.sub(eye.xz).length().toVar();
    // Break the LOD boundary into overlapping, world-locked bands. Shrinking
    // both whole populations together leaves a conspicuous bare ring.
    const split=random(8).mul(.38).add(.73);
    const keep=far?d.greaterThan(split).and(d.lessThan(5.2)):d.lessThan(split.add(.1));
    const outside=p.sub(vec2(stadium.x,stadium.z)).div(vec2(.142,.176)).length().greaterThan(1);
    If(keep.and(outside).and(p.sub(ledge).length().greaterThan(.041)),()=>{
      const sample=light.terrainAt(p).toVar();
      const hill=light.nearSample(p);
      const slope=hill.slope.length();
      const habitat=smoothstep(.52,1.02,slope).oneMinus();
      const base=vec3(p.x,sample.x.mul(u.scale),p.y);
      const clip=screen.mul(vec4(base,1)).toVar();
      const visible=clip.xy.abs().max(0);
      const inside=visible.x.max(visible.y).lessThan(clip.w.mul(1.09).add(.06)).and(clip.w.greaterThan(0));
      If(inside.and(random(3).lessThan(foliage(map,u,p,sample,relief,d).mul(habitat))),()=>{
        const index=atomicAdd(count,uint(1)).toVar();
        If(index.lessThan(uint(limit)),()=>{
          const blend=smoothstep(split,split.add(.1),d);
          const edge=p.sub(center).abs();
          const fade=far?blend.mul(smoothstep(3.35,5.2,d).oneMinus())
            .mul(smoothstep(2.42,2.93,edge.x.max(edge.y)).oneMinus()):blend.oneMinus();
          const h=random(4).mul(.013).add(far?.015:.011).mul(fade).mul(habitat.mul(.41).add(.59));
          const tilt=hill.slope.mul(u.scale);
          const n=vec3(tilt.x,1,tilt.y).normalize();
          const lit=dot(n,u.keyLight).saturate().mul(.57).add(.43).mul(smoothstep(-.05,.05,u.keyLight.y.asin().sub(hill.horizon)));
          places.element(index).assign(vec4(base,h));
          const fir=smoothstep(.69,1.48,sample.x.add(random(6).sub(.5).mul(.72)));
          const patch=texture(u.grain,p.div(.62)).level(1).a;
          looks.element(index).assign(vec4(random(5),fir,lit,mix(random(7),patch,.39)));
        });
      });
    });
  })().compute(side*side);
  const cap=Fn(()=>{atomicStore(count,atomicLoad(count).min(uint(limit)));})().compute(1);
  const material=treeMaterial(u,places.element(instanceIndex),looks.element(instanceIndex),far);
  // Use the terrain's height-dependent air column. A generic depth fog
  // otherwise leaves high-contrast dots floating above misty valleys.
  const {positionWorld,cameraPosition}=T.TSL;
  const ray=positionWorld.sub(cameraPosition);
  material.fog=false;
  material.colorNode=atmosphere(u,material.colorNode,positionWorld,ray.normalize(),ray.length());
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=false;scene.add(mesh);
  const direction=new T.Vector3();
  return {mesh,shadow,update(camera,settings,revision,anchor) {
    ledge.value.set(anchor?.x??1000,anchor?.z??1000);
    screen.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    eye.value.copy(camera.position);
    camera.getWorldDirection(direction).setY(0).normalize();
    const offset=far?2.45:0;
    center.value.set(camera.position.x+direction.x*offset,camera.position.z+direction.z*offset);
    renderer.compute([reset,plant,cap]);
    shadow?.(settings.relief);
  }};
}

function cardBatch(scene,u,capacity,landUse) {
  const geometry=crownCards(false);
  const places=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
  const looks=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
  geometry.setAttribute('stand',places);geometry.setAttribute('look',looks);
  geometry.instanceCount=0;
  const material=treeMaterial(u,T.TSL.attribute('stand','vec4'),T.TSL.attribute('look','vec4'),false,landUse);
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=false;
  scene.add(mesh);
  return {places,looks,mesh,commit(count) {
    geometry.instanceCount=count;
    places.needsUpdate=looks.needsUpdate=true;
  }};
}

// Keep surveyed tree centres and heights. Fill anonymous rows with a single
// species per avenue; date palms are restricted to the coastal lowlands.
function avenues(scene,map,u) {
  const cards=cardBatch(scene,u,Math.min(4096,map.district.stems));
  const palms=propInstances(scene,u,map.models.palm,64);
  const matrix=new T.Matrix4(),size=new T.Vector3();
  let key,count=0;
  return (eye,settings,revision,anchor)=>{
    cards.mesh.visible=settings.trees;
    if(palms) palms.visible=settings.trees;
    if(!settings.trees) return {streetTrees:0,palms:0};
    const next=[Math.round(eye.x*8),Math.round(eye.z*8),settings.scale,revision,anchor?.x,anchor?.z].join();
    if(next!==key) {
      key=next;count=0;
      if(palms) palms.count=0;
      const sites=map.district.treesAt(eye.x,eye.z,1.28);
      const dist=p=>(eye.x-p.x)**2+(eye.z-p.z)**2;
      for(const p of sites.sort((a,b)=>dist(a)-dist(b))) {
        const {x,z,kind,row,height}=p;
        if(dist(p)>1.28**2||count===cards.places.count) break;
        if(anchor&&Math.hypot(anchor.x-x,anchor.z-z)<.041) continue;
        if(Number.isFinite(map.obstacles.top(p,p,1,.0008))) continue;
        const y=map.ground(x,z);
        const seed=Math.abs(Math.sin(x*9393+z*533));
        const family=kind||(row&&row%4===0&&y<.025?3:row%5===1||y>.98?2:1);
        const tall=height||(row?7+row%5+seed*2:8+seed*9);
        if(family===3&&palms&&palms.count<palms.instanceMatrix.count&&dist(p)<.68**2) {
          matrix.makeRotationY(seed*6.28).scale(size.setScalar(tall/9590)).setPosition(x,y*settings.scale,z);
          palms.setMatrixAt(palms.count++,matrix);
        } else {
          cards.places.setXYZW(count,x,y*settings.scale-.0003,z,tall*.0011);
          cards.looks.setXYZW(count++,seed,+(family===2),.79,(seed*4.3)%1);
        }
      }
      cards.commit(count);
      if(palms) palms.instanceMatrix.needsUpdate=true;
    }
    return {streetTrees:count,palms:palms?.count??0};
  };
}

// The fallback uses a smaller, camera-local set of the same stable cells.
function smallGrove(scene,map,u,relief) {
  const landUse=relief.parcels?relief:null;
  const rate=landUse?70:55,span=Math.ceil(.96*rate),step=rate/5;
  const {mesh,places,looks,commit}=cardBatch(scene,u,4*span*span,landUse);
  let key;
  function update(camera,settings,revision,anchor) {
    const cx=Math.round(camera.position.x*5),cz=Math.round(camera.position.z*5);
    const next=[cx,cz,revision,settings.scale,anchor?.x,anchor?.z].join();
    if(next===key) return;
    key=next;
    let count=0;
    for(let i=cx*step-span;i<cx*step+span;i++) for(let j=cz*step-span;j<cz*step+span;j++) {
      const seed=Math.imul(i,169883)^Math.imul(j,71921);
      const a=((seed>>>1)%1009)/1009,b=((seed>>>11)%509)/509;
      const x=(i+a)/rate,z=(j+b)/rate;
      if(anchor&&Math.hypot(anchor.x-x,anchor.z-z)<.041) continue;
      if(Math.hypot(x-cx/5,z-cz/5)>.96) continue;
      const trees=map.cover(x,z)?.trees??0;
      // Parks can have sparse or missing green pixels in the overview.
      // Only local imagery can gain trees from the more precise lot map.
      if(trees<=a&&(!landUse||Math.abs(x)>map.width/2||Math.abs(z)>map.depth/2)) continue;
      const y=map.ground(x,z);
      if(y<(landUse?.001:.006)||y>2.08) continue;
      const slope=Math.hypot(map.ground(x+.014,z)-map.ground(x-.014,z),map.ground(x,z+.014)-map.ground(x,z-.014));
      if(slope>.026) continue;
      const p={x,z};
      if(Number.isFinite(map.obstacles.top(p,p,1,.002))) continue;
      const h=.014+.013*b;
      places.setXYZW(count,x,y*settings.scale-.001,z,h);
      looks.setXYZW(count++,a,T.MathUtils.smoothstep(y,.71,1.52),landUse?trees:.82,b);
    }
    commit(count);
  }
  return {mesh,update};
}

export function forest(scene,renderer,map,light,u,tier,relief) {
  const gpu=renderer.backend.isWebGPUBackend&&tier==='high';
  const groves=gpu?[false,true].map(far=>indirectGrove(scene,renderer,map,light,u,far,relief)):[smallGrove(scene,map,u,relief)];
  const streets=map.district?.stems?avenues(scene,map,u):null;
  let index=0,previous,version;
  let counts;
  return {gpu,get visible(){return groves[0].mesh.visible;},get counts(){return counts;},update(camera,settings,revision,refresh,anchor) {
    counts=streets?.(camera.position,settings,revision,anchor);
    for(const g of groves) g.mesh.visible=settings.trees;
    if(!settings.trees) {groves[0].shadow?.(false);previous=null;return;}
    if(previous!==settings||refresh||version!==revision) for(const g of groves) g.update(camera,settings,revision,anchor);
    else groves[index++%groves.length].update(camera,settings,revision,anchor);
    previous=settings;version=revision;
  }};
}
