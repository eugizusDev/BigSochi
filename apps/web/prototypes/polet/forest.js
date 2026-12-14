import * as T from './three.webgpu.min.js';
import { coreWeight } from './reliefPasses.js';
import { overlay } from './surface.js';
import { canopyMaterial, distantCrowns } from './canopy.js';
import { atmosphere } from './sky.js';

const {Fn,If,uniform,vec2,vec3,vec4,uint,hash,storage,instancedArray,atomicStore,atomicAdd,atomicLoad,
  positionGeometry,normalGeometry,instanceIndex,varying,texture,mix,smoothstep,dot}=T.TSL;

// A twisted pair of rings keeps the near canopy round in plan and profile.
// The vertex shader narrows the upper ring into a fir in the mountain belt.
function crowns() {
  const positions=[0,1,0],indices=[],normals=[0,1,0];
  const sides=5,r=.27;
  for(let i=0;i<sides;i++) {
    const a=i*2*Math.PI/sides,c=Math.cos(a),s=Math.sin(a);
    const k=1+2*i,next=1+2*((i+1)%sides);
    const u=Math.cos(a+.48),v=Math.sin(a+.48);
    positions.push(c*r*.76,.81+.045*s,s*r*.76,u*r,.41+.065*c,v*r);
    normals.push(.72*c,.68,.72*s,u,.05,v);
    indices.push(0,next,k,k,next,k+1,k+1,next,next+1,k+1,next+1,1+2*sides);
  }
  positions.push(0,0,0);normals.push(0,-1,0);
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geometry.setIndex(indices);
  return geometry;
}

function treeMaterial(u,places,looks,far) {
  const data=places.element(instanceIndex),info=looks.element(instanceIndex);
  const angle=info.x.mul(6.283),c=angle.cos(),s=angle.sin();
  const rotate=p=>vec2(c.mul(p.x).sub(s.mul(p.z)),s.mul(p.x).add(c.mul(p.z)));
  const tint=mix(vec3(.022,.065,.03),vec3(.098,.164,.043),info.w);
  const colour=mix(tint,vec3(.022,.065,.046),info.y.mul(.72));
  if(far) return canopyMaterial(u,data,info,colour,rotate);
  const mat=new T.MeshBasicNodeMaterial();
  const upper=smoothstep(.48,.75,positionGeometry.y).mul(.68);
  const taper=info.y.mul(upper).oneMinus();
  const spread=positionGeometry.x.mul(11).add(positionGeometry.z.mul(7)).add(angle.mul(2)).sin();
  const xz=rotate(positionGeometry).mul(mix(1.36,.91,info.y)).mul(taper).mul(spread.mul(.17).add(1));
  const height=positionGeometry.y.mul(mix(.88,1.17,info.y));
  mat.positionNode=data.xyz.add(vec3(xz.x,height.sub(.17),xz.y).mul(data.w));
  const normal=rotate(normalGeometry);
  const lightSide=dot(vec3(normal.x,normalGeometry.y,normal.y),u.keyLight).mul(.5).add(.5);
  const ambient=u.sky.mul(.87),direct=u.sun.mul(lightSide.mul(info.z));
  const lit=varying(colour.mul(ambient.add(direct)).mul(positionGeometry.y.mul(.84).add(.29)));
  // Use the rest pose so leaf detail follows the tree, not the camera.
  const uv=varying(positionGeometry.xz.add(positionGeometry.y.mul(vec2(.42,.73))).mul(.6).add(info.x));
  const leaf=texture(u.grain,uv);
  mat.colorNode=lit.mul(leaf.r.mul(.65).add(leaf.b.mul(.68)).add(.19));
  return mat;
}

function foliage(map,u,p,sample,{streets,satellite,roads},d) {
  const uv=p.div(u.extent).add(.5);
  const colour=texture(map.imagery,uv).level(0).rgb;
  const mask=overlay(texture(map.mask,uv).level(0).rgb,streets,p,d,4,
    fine=>vec3(smoothstep(.16,.26,fine.r),smoothstep(.22,.42,fine.gb))
      .max(smoothstep(.066,.24,fine.a.oneMinus())));
  const green=colour.g.sub(colour.r.mul(.9));
  // Shaded mountain woods also have a weak absolute green signal. Recover
  // these stands above the coastal belt without filling streets or clearings.
  const hill=smoothstep(.28,.92,sample.x);
  const canopy=smoothstep(.009,mix(.044,.026,hill),green).mul(smoothstep(.15,.32,colour.g).oneMinus());
  const clear=mask.r.max(mask.g).max(mask.b);
  const street=roads?roads.sample(p).g.mul(smoothstep(.68,1.14,d).oneMinus()):0;
  const local=canopy.mul(smoothstep(.035,.18,clear.max(street)).oneMinus());
  const dry=satellite?.waterAlpha?overlay(vec3(1),satellite,p,d,23,
    fine=>vec3(smoothstep(.89,.99,fine.a))).x:1;
  const regional=smoothstep(.79,.98,sample.y).mul(smoothstep(.15,.4,sample.z)).mul(dry);
  return mix(regional,local,coreWeight(p,u.extent)).mul(smoothstep(1.86,2.24,sample.x).oneMinus())
    .mul(smoothstep(.002,.016,sample.x));
}

// Like Yaraltay, cull jittered cells on the GPU and compact visible stems
// directly into the next indexed draw. No readback in the animation loop.
function indirectGrove(scene,renderer,map,light,u,far,relief) {
  const geometry=far?distantCrowns():crowns();
  const side=328,cell=far?.019:.0075,limit=far?42800:34000;
  const argumentsBuffer=new T.IndirectStorageBufferAttribute(new Uint32Array([geometry.index.count,0,0,0,0]),5);
  geometry.setIndirect(argumentsBuffer);
  geometry.instanceCount=limit;
  const draws=storage(argumentsBuffer,'uint',5).toAtomic(),count=draws.element(1);
  const places=instancedArray(limit,'vec4'),looks=instancedArray(limit,'vec4');
  const screen=uniform(new T.Matrix4()),eye=uniform(new T.Vector3()),center=uniform(new T.Vector2());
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
    If(keep.and(p.sub(ledge).length().greaterThan(.041)),()=>{
      const sample=light.terrainAt(p).toVar();
      const base=vec3(p.x,sample.x.mul(u.scale),p.y);
      const clip=screen.mul(vec4(base,1)).toVar();
      const visible=clip.xy.abs().max(0);
      const inside=visible.x.max(visible.y).lessThan(clip.w.mul(1.09).add(.06)).and(clip.w.greaterThan(0));
      If(inside.and(random(3).lessThan(foliage(map,u,p,sample,relief,d))),()=>{
        const index=atomicAdd(count,uint(1)).toVar();
        If(index.lessThan(uint(limit)),()=>{
          const blend=smoothstep(split,split.add(.1),d);
          const fade=far?blend.mul(smoothstep(4,5.2,d).oneMinus()):blend.oneMinus();
          const h=random(4).mul(.012).add(far?.016:.012).mul(fade);
          const hill=light.nearSample(p),tilt=hill.slope.mul(u.scale);
          const n=vec3(tilt.x,1,tilt.y).normalize();
          const lit=dot(n,u.keyLight).saturate().mul(smoothstep(-.05,.05,u.keyLight.y.asin().sub(hill.horizon)));
          places.element(index).assign(vec4(base,h));
          const fir=smoothstep(.69,1.48,sample.x.add(random(6).sub(.5).mul(.72)));
          looks.element(index).assign(vec4(random(5),fir,lit,random(7)));
        });
      });
    });
  })().compute(side*side);
  const cap=Fn(()=>{atomicStore(count,atomicLoad(count).min(uint(limit)));})().compute(1);
  const material=treeMaterial(u,places,looks,far);
  // Use the terrain's height-dependent air column. A generic depth fog
  // otherwise leaves high-contrast dots floating above misty valleys.
  const {positionWorld,cameraPosition}=T.TSL;
  const ray=positionWorld.sub(cameraPosition);
  material.fog=false;
  material.colorNode=atmosphere(u,material.colorNode,positionWorld,ray.normalize(),ray.length());
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=false;scene.add(mesh);
  const direction=new T.Vector3();
  return {mesh,update(camera,settings,revision,anchor) {
    ledge.value.set(anchor?.x??1000,anchor?.z??1000);
    screen.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    eye.value.copy(camera.position);
    camera.getWorldDirection(direction).setY(0).normalize();
    const offset=far?2.45:0;
    center.value.set(camera.position.x+direction.x*offset,camera.position.z+direction.z*offset);
    renderer.compute([reset,plant,cap]);
  }};
}

// The fallback uses a smaller, camera-local set of the same stable cells.
function smallGrove(scene,map) {
  const mesh=new T.InstancedMesh(new T.BufferGeometry().copy(crowns()),new T.MeshLambertMaterial(),9100);
  mesh.frustumCulled=false;
  const matrix=new T.Matrix4(),colour=new T.Color(),size=new T.Vector3();
  scene.add(mesh);
  let key;
  function update(camera,settings,revision,anchor) {
    const cx=Math.round(camera.position.x*5),cz=Math.round(camera.position.z*5);
    const next=[cx,cz,revision,settings.scale,anchor?.x,anchor?.z].join();
    if(next===key) return;
    key=next;
    let count=0;
    for(let i=cx*11-53;i<cx*11+53;i++) for(let j=cz*11-53;j<cz*11+53;j++) {
      const seed=Math.imul(i,169883)^Math.imul(j,71921);
      const a=((seed>>>1)%1009)/1009,b=((seed>>>11)%509)/509;
      const x=(i+a)/55,z=(j+b)/55;
      if(anchor&&Math.hypot(anchor.x-x,anchor.z-z)<.041) continue;
      if(Math.hypot(x-cx/5,z-cz/5)>.96||(map.cover(x,z)?.trees??0)<=a) continue;
      const y=map.ground(x,z);
      if(y<.006||y>2.08) continue;
      const h=.014+.013*b;
      matrix.makeRotationY(6*a).scale(size.set(h*1.52,h,h*1.52)).setPosition(x,y*settings.scale-.003,z);
      mesh.setMatrixAt(count,matrix);
      mesh.setColorAt(count++,colour.setRGB(.026+.056*a,.083+.064*b,.035));
    }
    mesh.count=count;mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
  }
  return {mesh,update};
}

export function forest(scene,renderer,map,light,u,tier,relief) {
  const gpu=renderer.backend.isWebGPUBackend&&tier==='high';
  const groves=gpu?[false,true].map(far=>indirectGrove(scene,renderer,map,light,u,far,relief)):[smallGrove(scene,map)];
  let index=0,previous,version;
  return {gpu,get visible(){return groves[0].mesh.visible;},update(camera,settings,revision,refresh,anchor) {
    for(const g of groves) g.mesh.visible=settings.trees;
    if(!settings.trees) {previous=null;return;}
    if(previous!==settings||refresh||version!==revision) for(const g of groves) g.update(camera,settings,revision,anchor);
    else groves[index++%groves.length].update(camera,settings,revision,anchor);
    previous=settings;version=revision;
  }};
}
