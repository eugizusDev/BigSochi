import * as T from './three.webgpu.min.js';
import { eastKm } from './flight/range.js';
import { facadeStyle, facadeTint, outlineMesh, surveyedPaint } from './footprints.js';
import { roofscape } from './roofscape.js';
import { settlements } from './settlements.js';
import { localSights } from './landmarks.js';
import { harbour } from './harbour.js';
import { streetProps } from './scenery.js';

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
  // Both backends support bilinear depth comparison (2x2 PCF). Avoid a
  // second disk filter on the terrain, especially with WebGL 2's 4x MSAA.
  shadow.filterNode=({depthTexture,shadowCoord})=>T.TSL.texture(depthTexture,shadowCoord.xy).compare(shadowCoord.z);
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
  // Align the top storey to the roof, not to sea level. Fit complete bays
  // between the two corners of each box; curved outlines carry arc length.
  const {attribute,normalGeometry,uv}=T.TSL;
  const bay=outline?attribute('bay','vec3'):attribute('front','vec4');
  const style=outline?bay.z:bay.w;
  const width=style.mul(1.35).add(2.75);
  const span=outline?null:mix(bay.x,bay.y,normalGeometry.x.abs());
  const along=outline?bay.x.div(width):uv().x.mul(span.div(width).round().max(1));
  const grid=varying(vec3(along,(outline?bay.y:p.y.sub(bay.z)).div(3.1),style));
  const facade=grid.xy;
  const cell=facade.fract().sub(.5).abs();
  const distance=positionWorld.sub(cameraPosition).length();
  const sharp=smoothstep(.6,2.85,distance).oneMinus();
  const walls=normalWorld.y.abs().oneMinus();
  const strip=smoothstep(.45,.88,grid.z);
  const paneX=cell.x.sub(strip.mul(.205)),paneY=cell.y.sub(strip.mul(.081));
  const pane=smoothstep(.18,.28,paneX).oneMinus().mul(smoothstep(.21,.32,paneY).oneMinus());
  const shed=grid.z.greaterThan(1.05).select(1,0);
  const openings=mix(1,smoothstep(-1.07,-.97,facade.y).mul(.79),shed);
  const glass=mix(strip.mul(.32).add(.25),pane,sharp).mul(walls).mul(openings);
  const light=dot(facade.floor(),vec2(.0671,.1237)).add(grid.z.mul(7)).sin().mul(197.41).fract();
  const reflection=mix(vec3(.014,.028,.043),vec3(.187,.265,.304),light);
  const course=smoothstep(.35,.47,cell.y).mul(sharp).mul(walls);
  let paint=mix(vec3(.77,.78,.77),reflection,glass).mul(course.mul(.32).oneMinus());
  if(tier==='high') {
    // At low altitude resolve a central mullion and a shaded lintel. Fade
    // them before either becomes a single-pixel line on the skyline.
    const close=smoothstep(.32,1.18,distance).oneMinus();
    const frame=smoothstep(.016,.052,cell.x).oneMinus().mul(glass);
    const shade=smoothstep(.47,.78,facade.y.fract()).mul(glass);
    paint=paint.mul(shade.mul(close).mul(.47).oneMinus()).add(frame.mul(close).mul(.32));
    // Alternate recessed loggias, bright balcony slabs and reflective
    // curtain walls. The sky reflection changes as the bird banks past.
    const side=dot(normalWorld,cameraPosition.sub(positionWorld).normalize()).saturate();
    const sheen=side.oneMinus().pow(3).mul(.32).add(strip.mul(.145));
    const loggia=smoothstep(.12,.2,grid.z).mul(smoothstep(.53,.64,grid.z).oneMinus());
    const recess=loggia.mul(sharp).mul(walls).mul(smoothstep(.34,.48,cell.x).oneMinus());
    const rail=smoothstep(.27,.34,cell.y).mul(facade.y.fract().lessThan(.5).select(1,0));
    paint=mix(paint,mix(paint.mul(.57),vec3(.64,.67,.64),rail),recess)
      .add(u.sky.mul(sheen.mul(glass)));
    // Occasional blind stair cores, paired bays, contrasting end panels
    // and lowered blinds break up the repeating square-window lattice.
    const panel=facade.x.div(6).fract();
    const service=smoothstep(.053,.081,panel.sub(.5).abs()).oneMinus().mul(strip.oneMinus());
    const reveal=smoothstep(.43,.5,cell.x).mul(strip.oneMinus());
    const chalk=mix(vec3(.27,.235,.189),vec3(.74,.746,.72),grid.z);
    paint=mix(paint,chalk,service.mul(walls).mul(sharp))
      .mul(reveal.mul(.25).mul(sharp).mul(walls).oneMinus());
    const blind=smoothstep(.73,.88,light).mul(glass).mul(close).mul(smoothstep(.39,.46,facade.y.fract()));
    paint=mix(paint,vec3(.54,.51,.42),blind);
    const brise=smoothstep(.39,.49,cell.y).mul(strip).mul(walls).mul(sharp);
    paint=mix(paint,vec3(.8,.81,.795),brise);
    const band=grid.z.mul(4).fract();
    const mullion=facade.x.div(4).fract().sub(.5).abs();
    const fluted=smoothstep(.185,.24,mullion).oneMinus().mul(smoothstep(.1,.43,band));
    const trim=mix(vec3(.64,.419,.27),vec3(.29,.375,.425),strip);
    const contrast=mix(trim,vec3(1),glass.mul(.82).add(.16));
    paint=paint.mul(mix(vec3(1),contrast,fluted.mul(walls).mul(sharp).mul(.76)));
    const hotel=smoothstep(.55,.65,grid.z).mul(smoothstep(.8,.9,grid.z).oneMinus());
    const ribbon=mix(vec3(.081,.121,.136),vec3(.81,.8,.76),smoothstep(.26,.41,cell.y));
    paint=mix(paint,ribbon,hotel.mul(walls).mul(sharp).mul(.62));
    const corrugated=facade.x.mul(8).fract().mul(.18).add(.54);
    paint=mix(paint,vec3(corrugated),shed.mul(walls).mul(glass.oneMinus()));
    const eave=smoothstep(-.19,0,facade.y);
    paint=paint.mul(eave.mul(walls).mul(close).mul(.42).oneMinus());
  }
  const deck=T.TSL.texture(u.grain,positionWorld.xz.mul(12)).rg;
  const roofCell=p.xz.div(4.2).fract().sub(.5).abs();
  const seams=smoothstep(.435,.49,roofCell.x.max(roofCell.y));
  const roof=deck.x.mul(.28).add(deck.y.mul(.12)).add(.46).mul(seams.mul(.11).mul(sharp).oneMinus());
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
  const tiles=['#975b49','#815f52','#616366','#987661','#8b493b','#626c6e','#a6a39b','#744338','#737973'];
  const sights=localSights(scene,map,u);
  const quays=harbour(scene,map,u);
  const props=tier==='high'?streetProps(scene,map,u):null;
  const cube=new T.BoxGeometry(),hip=pitchedRoof(),walls=facadeMaterial(u,tier);
  const rooftops=tier==='high'?roofscape(scene,map,cube,u):null;
  const regional=settlements(scene,map,cube,walls,tier);
  const detailed=facadeMaterial(u,tier,true);
  detailed.vertexColors=true;
  const roof=new T.MeshLambertNodeMaterial({flatShading:true}),matrix=new T.Matrix4(),size=new T.Vector3();
  const {positionLocal,positionGeometry:local,attribute,texture}=T.TSL;
  // r185 applies instanceMatrix before positionNode. Offset only the two
  // ridge vertices, in the rotated axis of this particular house.
  const ridge=attribute('ridge','vec2');
  roof.positionNode=positionLocal.add(vec3(ridge.x,0,ridge.y).mul(local.x.mul(local.y)));
  const patina=texture(u.grain,positionWorld.xz.mul(27)).rg;
  roof.colorNode=vec3(patina.x.mul(.41).add(patina.y.mul(.22)).add(.66));

  function populate(bucket,scale,revision) {
    const count=bucket.rows.length;
    if(!bucket.block) {
      // r185 turns small instance arrays into per-length uniform buffers. A
      // common floor keeps neighbourhoods on the same vertex-buffer pipeline
      // instead of compiling dozens of shaders on the first city flyover.
      const capacity=Math.max(1025,count);
      const body=cube.clone();
      body.setAttribute('front',new T.InstancedBufferAttribute(new Float32Array(capacity*4),4));
      bucket.block=new T.InstancedMesh(body,walls,capacity);
      bucket.block.count=count;
      const shape=hip.clone();
      shape.setAttribute('ridge',new T.InstancedBufferAttribute(new Float32Array(capacity*2),2));
      bucket.roofs=new T.InstancedMesh(shape,roof,capacity);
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
      bucket.block.geometry.attributes.front.setXYZW(j,w*1000,d*1000,(base+h)*1000,facadeStyle(i,h,map.district));
      bucket.block.setColorAt(j,facadeTint(i,h,palette,map.district));
      const shape=map.district?.roof(i)??0;
      if(shape===1||(!shape&&(h>.016||Math.max(w,d)>.048))||tier==='low') continue;
      const rise=Math.min(.004,Math.min(w,d)*.24);
      size.set(Math.max(w,d)*1.055,rise,Math.min(w,d)*1.055);
      matrix.makeRotationY(angle+(w<d?Math.PI/2:0)).scale(size).setPosition(x,base+h-.00015,z);
      bucket.roofs.setMatrixAt(roofs,matrix);
      const gable=shape===2||!shape&&w*d<.0004&&i%42===0;
      const shift=gable?.5625:shape===4?-1:0;
      bucket.roofs.geometry.attributes.ridge.setXY(roofs,matrix.elements[0]*shift,matrix.elements[2]*shift);
      const paint=new T.Color(tiles[(i/14)%tiles.length]),tile=map.district?.tile(i);
      bucket.roofs.setColorAt(roofs++,surveyedPaint(paint,tile));
    }
    bucket.roofs.count=roofs;
    bucket.block.geometry.attributes.front.needsUpdate=true;
    bucket.roofs.geometry.attributes.ridge.needsUpdate=true;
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
    const range=tier==='low'?4.6:7,range2=range*range;
    for(const b of buckets.values()) {
      // These are distance comparisons, not displayed measurements: avoid a
      // square root for every neighbourhood on every mobile flight frame.
      const d2=(pos.x-b.x)**2+(pos.z-b.z)**2;
      if(b.block&&d2>100) {
        scene.remove(b.block,b.roofs);
        b.block.dispose();b.block.geometry.dispose();b.roofs.dispose();b.roofs.geometry.dispose();
        if(b.detail) {
          scene.remove(b.detail.mesh);b.detail.mesh.geometry.dispose();b.detail=null;
        }
        b.block=b.roofs=null;
      }
      const near=show&&d2<range2;
      if(near&&(!b.block||b.scale!==scale||!b.fine&&b.revision!==revision)) populate(b,scale,revision);
      if(near) active+=b.rows.length+b.complex.length;
      if(b.block) {
        b.block.visible=near&&b.block.count>0;
        if(b.detail) b.detail.mesh.visible=near;
        b.roofs.visible=near&&b.roofs.count>0&&d2<4.2**2;
      }
    }
    return {buildings:active,...props?.(eye,scale,show,revision),...rooftops?.(eye,scale,show,revision),
      regional:regional(pos,scale,show,revision),quays:quays(pos,scale,show,revision)};
  };
}
