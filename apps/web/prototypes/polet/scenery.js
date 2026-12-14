import * as T from './three.webgpu.min.js';

// OSM anchors used to bake the three venue plans in flight-sculpt.py.
// The ordinary extrusion doubles as the fallback when the library is absent.
export const arenas=[
  [39.952929,43.408734,'sirius'],
  [39.958359,43.407438,'iceberg'],
  [39.951923,43.402390,'shayba'],
];

// Sculta exports hard edges as separate vertices. Preserve those splits while
// restoring normals. All coordinates here are local Y-up metres, as in glTF.
export async function scenery() {
  const models={};
  if(typeof DecompressionStream==='undefined') return models;
  try {
    const r=await fetch('./scenery.bin',{signal:AbortSignal.timeout(7000)});
    if(!r.ok) return models;
    const bytes=await new Response(r.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
    const data=new DataView(bytes);
    if(data.getUint32(0)!==0x53433031) return models;
    for(let i=4;i<bytes.byteLength;) {
      const name=new TextDecoder().decode(new Uint8Array(bytes,i,12)).replace(/\0+$/,'');
      const n=data.getUint32(i+12,true),size=data.getUint32(i+16,true);
      i+=20;
      if(!n||n>65535||size%3||i+10*n+2*size>bytes.byteLength) break;
      const positions=Float32Array.from(new Int16Array(bytes,i,n*3),v=>v*.01);
      const paint=new Float32Array(3*n),lamps=new Float32Array(n);
      i+=6*n;
      for(let j=0;j<n;j++,i+=4) {
        for(let k=0;k<3;k++) paint[j*3+k]=data.getUint8(i+k)/255;
        lamps[j]=data.getUint8(i+3)/255;
      }
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',new T.BufferAttribute(positions,3));
      geometry.setAttribute('paint',new T.BufferAttribute(paint,3));
      geometry.setAttribute('lamp',new T.BufferAttribute(lamps,1));
      geometry.setIndex(new T.BufferAttribute(new Uint16Array(bytes,i,size),1));
      geometry.computeVertexNormals();
      models[name]=geometry;
      i+=2*size;
    }
  } catch { /* Older and partially cached builds retain their procedural landmarks. */ }
  return models;
}

export function propInstances(scene,u,geometry,capacity) {
  if(!geometry) return null;
  const {attribute,vec3}=T.TSL;
  const material=new T.MeshLambertNodeMaterial();
  material.colorNode=attribute('paint','vec3');
  material.emissiveNode=vec3(1,.54,.22).mul(attribute('lamp','float')).mul(u.lamps);
  const mesh=new T.InstancedMesh(geometry,material,capacity);
  mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;
  mesh.castShadow=true;
  scene.add(mesh);
  return mesh;
}

function moorings(quays) {
  const boats=[];
  const docks=quays.flatMap(group=>group.structures);
  const fingers=docks.filter(d=>d.finger).map(d=>d.finger);
  for(const {berths} of docks) {
    if(!berths) continue;
    const start=berths[0],end=berths.at(-1),length=start.distanceTo(end);
    const dir=end.clone().sub(start).normalize();
    for(const side of [-1,1]) {
      // Fit the hulls *between* the OSM finger piers, including the rows
      // where only one side of the main pontoon has a finger.
      const stops=[0,length-.008];
      for(const line of fingers) {
        const offsets=line.map(p=>p.clone().sub(start));
        const across=offsets.map(v=>dir.cross(v)*side);
        if(Math.min(...across)>.002||Math.max(...across)<.005) continue;
        const at=dir.dot(offsets[0]);
        if(at>0&&at<length-.008) stops.push(at);
      }
      stops.sort((a,b)=>a-b);
      for(let j=1;j<stops.length;j++) {
        const gap=stops[j]-stops[j-1]-.003;
        const count=Math.floor(gap/.0049);
        for(let k=0;k<count;k++) {
          const at=stops[j-1]+.0015+gap*(k+.5)/count;
          const seed=Math.abs(Math.sin(at*718+side+start.x*11));
          if(seed<.3) continue;
          const size=.66+.46*seed;
          const offset=side*(.00185+size*.0053);
          boats.push({x:start.x+dir.x*at-dir.y*offset,z:start.y+dir.y*at+dir.x*offset,
            angle:Math.atan2(-dir.x*side,-dir.y*side),size});
        }
      }
    }
  }
  return boats;
}

// Keep the scene cost independent of the number of mapped parking lots.
// Positions change only as the local DEM settles or the camera changes cell.
export function streetProps(scene,map,u) {
  const cars=propInstances(scene,u,map.district&&map.models.saloon,224);
  const boats=propInstances(scene,u,map.models.launch,128);
  const berths=boats?moorings(map.quays):[];
  const palette=['#ece9e1','#7a8287','#35373c','#d5d7d9','#304e6c','#642f2a','#eeeeee','#a8abae'].map(c=>new T.Color(c));
  const matrix=new T.Matrix4(),size=new T.Vector3();
  let key;
  return (eye,scale,show,revision)=>{
    const next=[Math.round(eye.x*6),Math.round(eye.z*6),Math.round(eye.y*3),scale,revision].join();
    if(show&&next!==key) {
      key=next;
      if(cars) {
        cars.count=0;
        for(const {x,z,angle,seed} of map.district.parking(eye)) {
          const y=map.ground(x,z)*scale;
          if(Math.abs(y-eye.y)>.62||Number.isFinite(map.obstacles.top({x,z},{x,z},scale,.002))) continue;
          const dx=scale*(map.ground(x+.002,z)-y/scale)/.002,dz=scale*(map.ground(x,z+.002)-y/scale)/.002;
          if(Math.hypot(dx,dz)>.22) continue;
          const c=Math.cos(angle),s=Math.sin(angle),k=.00092+(seed%17)*.00001;
          matrix.makeRotationY(angle).scale(size.setScalar(k)).setPosition(x,y+.00005,z);
          matrix.elements[1]=k*(dx*c-dz*s);matrix.elements[9]=k*(dx*s+dz*c);
          cars.setMatrixAt(cars.count,matrix);
          cars.setColorAt(cars.count++,palette[(seed>>>8)%palette.length]);
          if(cars.count===cars.instanceMatrix.count) break;
        }
        cars.instanceMatrix.needsUpdate=true;
        if(cars.instanceColor) cars.instanceColor.needsUpdate=true;
      }
      if(boats) {
        boats.count=0;
        for(const {x,z,angle,size:k} of berths) {
          if(Math.hypot(x-eye.x,z-eye.z,eye.y)>1.65) continue;
          const y=map.ground(x,z);
          if(y>.001) continue;
          matrix.makeRotationY(angle).scale(size.setScalar(.001*k)).setPosition(x,y*scale,z);
          boats.setMatrixAt(boats.count++,matrix);
          if(boats.count===boats.instanceMatrix.count) break;
        }
        boats.instanceMatrix.needsUpdate=true;
      }
    }
    if(cars) cars.visible=show&&cars.count>0;
    if(boats) boats.visible=show&&boats.count>0;
    return {cars:cars?.visible?cars.count:0,boats:boats?.visible?boats.count:0};
  };
}
