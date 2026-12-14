import * as T from './three.webgpu.min.js';

// WorldCover 50 describes built-up land, not cadastral footprints. Generate
// representative blocks only where that class is confirmed by a fine tile.
// Each lot is keyed by the source pixel, never by the camera or load order.
function noise(x,z,seed) {
  let n=Math.imul(x,374761393)+Math.imul(z,668265263)+Math.imul(seed,2246822519);
  n=Math.imul(n^(n>>>13),1274126177);
  return ((n^(n>>>16))>>>0)/4294967296;
}

function offsets(grid,radius) {
  const cells=[];
  const nx=Math.ceil(radius/grid.dx),nz=Math.ceil(radius/grid.dz);
  for(let i=-nx;i<=nx;i++) for(let j=-nz;j<=nz;j++) {
    const d=Math.hypot(i*grid.dx,j*grid.dz);
    if(d<=radius) cells.push({i,j,d});
  }
  return cells.sort((a,b)=>a.d-b.d);
}

export function settlements(scene,map,geometry,material,tier) {
  const low=tier==='low',limit=low?2800:12000,radius=low?2.45:5.1;
  const front=new T.InstancedBufferAttribute(new Float32Array(limit*4),4);
  const mesh=new T.InstancedMesh(geometry.clone().setAttribute('front',front),material,limit);
  mesh.frustumCulled=false;mesh.visible=false;
  mesh.castShadow=!low;
  scene.add(mesh);
  const {grid:g}=map.region;
  const cells=offsets(g,radius);
  const matrix=new T.Matrix4(),size=new T.Vector3(),colour=new T.Color();
  const paints=['#d9c6a9','#a8adaa','#b59177','#decfb9','#c8b7a3','#bac4c8'];
  let key,count=0;
  function populate(i,j,x,z,scale) {
    const sample=(dx,dz)=>map.region.cover(x+dx*g.dx,z+dz*g.dz)?.urban??0;
    const dense=sample(1,0)+sample(-1,0)+sample(0,1)+sample(0,-1)>=3;
    const angle=(noise(Math.floor(i/6),Math.floor(j/6),0)-.5)*.84;
    for(let k=0;k<4&&count<limit;k++) {
      const rand=n=>noise(i,j,k*7+n);
      if(rand(1)>(dense?.86:.53)) continue;
      const px=x+((k%2-.5)*.5+(rand(2)-.5)*.1)*g.dx;
      const pz=z+((Math.floor(k/2)-.5)*.5+(rand(3)-.5)*.13)*g.dz;
      const y=map.ground(px,pz);
      if(y<.001||y>2.65) continue;
      const w=.009+rand(4)*(dense?.013:.007),d=.011+rand(5)*(dense?.017:.01);
      const h=.005+rand(6)**3*(dense?.047:.009),foot=.009*scale;
      matrix.makeRotationY(angle).scale(size.set(w,h+foot,d)).setPosition(px,y*scale+(h-foot)*.5,pz);
      mesh.setMatrixAt(count,matrix);
      front.setXYZW(count,w*1000,d*1000,(y*scale+h)*1000,rand(8)*(dense?.85:.41));
      mesh.setColorAt(count++,colour.set(paints[Math.floor(rand(7)*paints.length)]));
    }
  }
  return (pos,scale,show,revision)=>{
    const inCore=Math.abs(pos.x)<map.width/2-radius&&Math.abs(pos.z)<map.depth/2-radius;
    if(!show||inCore||!map.region.cells.size) {mesh.visible=false;key=null;return 0;}
    const cx=Math.round((pos.x-g.x)/g.dx/6)*6,cz=Math.round((pos.z-g.z)/g.dz/6)*6;
    const next=[cx,cz,scale,revision].join();
    if(key!==next) {
      key=next;count=0;
      for(const cell of cells) {
        const i=cx+cell.i,j=cz+cell.j,x=g.x+i*g.dx,z=g.z+j*g.dz;
        if(Math.abs(x)<map.width/2&&Math.abs(z)<map.depth/2) continue;
        if(map.region.cover(x,z)?.urban) populate(i,j,x,z,scale);
        if(count===limit) break;
      }
      mesh.count=count;
      front.needsUpdate=mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
    }
    mesh.visible=count>0;
    return count;
  };
}
