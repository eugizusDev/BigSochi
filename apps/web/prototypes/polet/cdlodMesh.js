import * as T from './three.webgpu.min.js';
import { TIERS, selectPatches } from './flight/cdlod.js';

const {Fn,vec2,vec3,attribute,uniform,cameraPosition,positionGeometry}=T.TSL;

export function createTerrainMesh(map,material,elevation,scale,tier) {
  const cfg=TIERS[tier],live=tier==='high'?32:16,still=tier==='high'?64:live;
  const n=uniform(live);
  const plane=new T.PlaneGeometry(1,1,still,still).rotateX(-Math.PI/2);
  const geometry=new T.InstancedBufferGeometry();
  geometry.setIndex(plane.index);
  // The live draw references only the even vertices. A photo uses the full
  // grid for smoother distant silhouettes, without swapping GPU pipelines.
  if(still!==live) {
    const coarse=new T.PlaneGeometry(1,1,live,live).index.array;
    const indices=new Uint16Array(coarse.length+plane.index.count);
    for(let i=0;i<coarse.length;i++) {
      const x=coarse[i]%(live+1),y=Math.floor(coarse[i]/(live+1));
      indices[i]=2*(x+y*(still+1));
    }
    indices.set(plane.index.array,coarse.length);
    geometry.setIndex(new T.BufferAttribute(indices,1));
  }
  geometry.setAttribute('position',plane.attributes.position);
  geometry.setAttribute('normal',plane.attributes.normal);
  const instances=new T.InstancedBufferAttribute(new Float32Array(cfg.maxPatches*4),4);
  instances.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('terrainPatch',instances);
  const altitude=uniform(0);
  material.positionNode=Fn(()=>{
    const patch=attribute('terrainPatch','vec4');
    const cell=positionGeometry.xz.add(.5).mul(n).round();
    const spacing=patch.z.div(n);
    const point=patch.xy.add(cell.mul(spacing));
    const d=vec3(point.sub(cameraPosition.xz),altitude).length();
    const range=patch.w.exp2().mul(cfg.nearKm);
    const morph=d.sub(range.mul(.85)).div(range.mul(.15)).saturate();
    const p=point.sub(cell.mod(vec2(2)).mul(spacing).mul(morph));
    return vec3(p.x,elevation(p).x.mul(.001).mul(scale),p.y);
  })();
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=false;
  const bounds={minX:-640,minZ:-640,maxX:640,maxZ:640};
  const frustum=new T.Frustum(), matrix=new T.Matrix4(), box=new T.Box3();
  function update(camera,photo) {
    n.value=photo?still:live;
    geometry.setDrawRange(photo&&live!==still?6*live*live:0,6*n.value*n.value);
    const {x,y,z}=camera.position;
    altitude.value=Math.max(0,y-map.ground(x,z)*scale.value);
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(matrix,camera.coordinateSystem);
    const patches=selectPatches(cfg,{x,z,heightKm:altitude.value},bounds,p=>{
      box.min.set(p.x,0,p.z);
      box.max.set(p.x+p.sizeKm,5.7*scale.value,p.z+p.sizeKm);
      return frustum.intersectsBox(box);
    });
    patches.forEach(({x,z,sizeKm,level},i)=>instances.setXYZW(i,x,z,sizeKm,level));
    geometry.instanceCount=patches.length;
    instances.needsUpdate=true;
    return patches.length;
  }
  return {mesh,update};
}
