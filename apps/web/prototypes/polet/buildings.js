import * as T from './three.webgpu.min.js';
import { eastKm } from './flight/range.js';
import { facadeTint, outlineMesh } from './footprints.js';
import { roofscape } from './roofscape.js';
import { settlements } from './settlements.js';
import { localSights } from './landmarks.js';
import { harbour } from './harbour.js';

const {vec2,vec3,positionWorld,normalWorld,cameraPosition,mix,smoothstep,dot,varying}=T.TSL;

// Only the buildings cast into this small, sun-aligned map. Mountains already
// have their own skyline passes. Reuse it until the centre, sun or terrain changes.
export function cityShadows(scene,renderer,map,u,sun) {
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  scene.add(sun.target);
  const shadow=sun.shadow;
  shadow.autoUpdate=false;
  shadow.mapSize.set(1536,1536);
  shadow.bias=-.000045;
  // Hardware bilinear depth comparison is already a 2x2 PCF. Temporal
  // sampling handles subpixel motion without five more disk samples.
  if(renderer.backend.isWebGPUBackend) {
    shadow.filterNode=({depthTexture,shadowCoord})=>T.TSL.texture(depthTexture,shadowCoord.xy).compare(shadowCoord.z);
  }
  Object.assign(shadow.camera,{left:-2.2,right:2.2,bottom:-2.2,top:2.2,near:.1,far:16});
  shadow.camera.updateProjectionMatrix();
  u.cityShadow=T.TSL.shadow(sun);
  let version=-1,previous;
  const direction=new T.Vector3();
  return (pos,settings,revision)=>{
    const center=sun.target.position;
    if(previous===settings&&version===revision&&Math.hypot(center.x-pos.x,center.z-pos.z)<.48&&direction.distanceTo(u.keyLight.value)<.007) return;
    direction.copy(u.keyLight.value);
    version=revision;previous=settings;
    center.set(pos.x,map.ground(pos.x,pos.z)*settings.scale,pos.z);
    sun.position.copy(center).addScaledVector(u.keyLight.value,8);
    shadow.needsUpdate=true;
  };
}

function facadeMaterial(u,tier,outline=false) {
  const mat=new T.MeshLambertNodeMaterial();
  const p=positionWorld.mul(1000);
  // The wall plane is constant along each side, even on a triangulated
  // outline. Choose the bay width and glazing per facade in the vertex stage.
  const plane=dot(positionWorld.xz,normalWorld.xz);
  const bay=outline?T.TSL.attribute('bay','vec3'):null;
  const style=outline?bay.z:plane.mul(34.79).sin().mul(.5).add(.5);
  const along=outline?bay.x:dot(p.xz,vec2(normalWorld.z,normalWorld.x.negate()));
  const grid=varying(vec3(along.div(style.mul(1.35).add(2.75)),(outline?bay.y:p.y).div(3.1),style));
  const facade=grid.xy;
  const cell=facade.fract().sub(.5).abs();
  const distance=positionWorld.sub(cameraPosition).length();
  const sharp=smoothstep(.56,2.4,distance).oneMinus();
  const walls=normalWorld.y.abs().oneMinus();
  const strip=smoothstep(.45,.88,grid.z);
  const paneX=cell.x.sub(strip.mul(.18)),paneY=cell.y.sub(strip.mul(.052));
  const pane=smoothstep(.18,.28,paneX).oneMinus().mul(smoothstep(.21,.32,paneY).oneMinus());
  const glass=mix(strip.mul(.24).add(.25),pane,sharp).mul(walls);
  const light=dot(facade.floor(),vec2(.0671,.1237)).sin().mul(197.41).fract();
  const reflection=mix(vec3(.028,.057,.085),vec3(.17,.28,.36),light);
  const course=smoothstep(.35,.47,cell.y).mul(sharp).mul(walls);
  let paint=mix(vec3(.77,.78,.77),reflection,glass).mul(course.mul(.32).oneMinus());
  if(tier==='high') {
    // At low altitude resolve a central mullion and a shaded lintel. Fade
    // them before either becomes a single-pixel line on the skyline.
    const close=smoothstep(.22,.96,distance).oneMinus();
    const frame=smoothstep(.016,.052,cell.x).oneMinus().mul(glass);
    const shade=smoothstep(.47,.78,facade.y.fract()).mul(glass);
    paint=paint.mul(shade.mul(close).mul(.47).oneMinus()).add(frame.mul(close).mul(.32));
    // Alternate recessed loggias, bright balcony slabs and reflective
    // curtain walls. The sky reflection changes as the bird banks past.
    const side=dot(normalWorld,cameraPosition.sub(positionWorld).normalize()).saturate();
    const sheen=side.oneMinus().pow(3).mul(.27).add(strip.mul(.095));
    const loggia=smoothstep(.12,.2,grid.z).mul(smoothstep(.53,.64,grid.z).oneMinus());
    const recess=loggia.mul(sharp).mul(walls).mul(smoothstep(.34,.48,cell.x).oneMinus());
    const rail=smoothstep(.27,.34,cell.y).mul(facade.y.fract().lessThan(.5).select(1,0));
    paint=mix(paint,mix(paint.mul(.57),vec3(.64,.67,.64),rail),recess)
      .add(u.sky.mul(sheen.mul(glass)));
  }
  const deck=T.TSL.texture(u.grain,positionWorld.xz.mul(4.5)).rg;
  const roof=deck.x.mul(.21).add(deck.y.mul(.14)).add(.44);
  mat.colorNode=paint.mul(mix(roof,1,walls));
  mat.emissiveNode=vec3(1,.52,.17).mul(glass.mul(u.lamps).mul(mix(.29,smoothstep(.43,.8,light),sharp)));
  return mat;
}

function pitchedRoof() {
  // Ridge along the longer axis, with hipped ends inset from the eaves.
  const a=[-.5,0,-.5], b=[.5,0,-.5], c=[.5,0,.5], d=[-.5,0,.5];
  const e=[-.32,1,0], f=[.32,1,0];
  const faces=[a,e,b, b,e,f, b,f,c, c,f,d, d,f,e, d,e,a];
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(faces.flat(),3));
  geometry.computeVertexNormals();
  return geometry;
}

export function cityBlocks(scene,map,u,tier) {
  const {buckets,data,outlines,palette}=map.city;
  const tiles=['#99543e','#806455','#626569','#9a7660','#a14733','#616e72'];
  const sights=localSights(scene,map,u);
  const quays=harbour(scene,map,u);
  const cube=new T.BoxGeometry(),hip=pitchedRoof(),walls=facadeMaterial(u,tier);
  const rooftops=tier==='high'?roofscape(scene,map,cube):null;
  const regional=settlements(scene,map,cube,walls,tier);
  const detailed=facadeMaterial(u,tier,true);
  detailed.vertexColors=true;
  const roof=new T.MeshLambertMaterial(),matrix=new T.Matrix4(),tint=new T.Color(),size=new T.Vector3();

  function populate(bucket,scale,revision) {
    const count=bucket.rows.length;
    if(!bucket.block) {
      // r185 turns small instance arrays into per-length uniform buffers. A
      // common floor keeps neighbourhoods on the same vertex-buffer pipeline
      // instead of compiling dozens of shaders on the first city flyover.
      const capacity=Math.max(1025,count);
      bucket.block=new T.InstancedMesh(cube,walls,capacity);
      bucket.block.count=count;
      bucket.roofs=new T.InstancedMesh(hip,roof,capacity);
      bucket.block.castShadow=bucket.roofs.castShadow=true;
      scene.add(bucket.block,bucket.roofs);
      if(bucket.complex.length) {
        bucket.detail=outlineMesh(outlines,bucket.complex,detailed);
        bucket.detail.mesh.castShadow=true;
        scene.add(bucket.detail.mesh);
      }
    }
    bucket.detail?.place(map.ground,scale);
    let roofs=0;
    for(const [j,i] of bucket.rows.entries()) {
      const x=data.getInt32(i,true)*eastKm/80485,z=data.getInt32(i+4,true)/1000;
      const w=data.getUint16(i+8,true)/1000,d=data.getUint16(i+10,true)/1000;
      const h=data.getUint8(i+12)/1000,foot=.012+Math.min(.07,Math.max(w,d)*.33)*scale;
      const base=map.ground(x,z)*scale,angle=-data.getUint8(i+13)*Math.PI/255;
      matrix.makeRotationY(angle).scale(size.set(w,h+foot,d)).setPosition(x,base+(h-foot)*.5,z);
      bucket.block.setMatrixAt(j,matrix);
      bucket.block.setColorAt(j,tint.set(facadeTint(i,h,palette)));
      if(h>.016||Math.max(w,d)>.048||tier==='low') continue;
      const rise=Math.min(.004,Math.min(w,d)*.24);
      size.set(Math.max(w,d)*1.055,rise,Math.min(w,d)*1.055);
      matrix.makeRotationY(angle+(w<d?Math.PI/2:0)).scale(size).setPosition(x,base+h-.00015,z);
      bucket.roofs.setMatrixAt(roofs,matrix);
      bucket.roofs.setColorAt(roofs++,tint.set(tiles[(i/14)%tiles.length]));
    }
    bucket.roofs.count=roofs;
    for(const mesh of [bucket.block,bucket.roofs]) {
      mesh.instanceMatrix.needsUpdate=true;
      mesh.computeBoundingSphere();
    }
    bucket.scale=scale;bucket.revision=revision;
    bucket.fine=map.detailedAt(bucket.x,bucket.z);
  }

  return (pos,scale,show,revision,eye)=>{
    sights(pos,scale,show);
    let active=0;
    for(const b of buckets.values()) {
      const d=Math.hypot(pos.x-b.x,pos.z-b.z);
      if(b.block&&d>10) {
        scene.remove(b.block,b.roofs);
        b.block.dispose();b.roofs.dispose();
        if(b.detail) {
          scene.remove(b.detail.mesh);b.detail.mesh.geometry.dispose();b.detail=null;
        }
        b.block=b.roofs=null;
      }
      const near=show&&d<(tier==='low'?4.6:7);
      if(near&&(!b.block||b.scale!==scale||!b.fine&&b.revision!==revision)) populate(b,scale,revision);
      if(near) active+=b.rows.length+b.complex.length;
      if(b.block) {
        b.block.visible=near&&b.block.count>0;
        if(b.detail) b.detail.mesh.visible=near;
        b.roofs.visible=near&&b.roofs.count>0&&d<4.2;
      }
    }
    return {buildings:active,rooftops:rooftops?.(eye,scale,show,revision)??0,
      regional:regional(pos,scale,show,revision),quays:quays(pos,scale,show,revision)};
  };
}
