import * as T from './three.webgpu.min.js';

// OSM supplies the centreline and width, not an engineering survey of the
// deck. Span the sampled banks, with a bounded camber above the rendered DEM.
export function bridgeDecks(scene,map,u) {
  const limit=1600,box=new T.BoxGeometry();
  const profile=new T.InstancedBufferAttribute(new Float32Array(limit*4),4);
  box.setAttribute('profile',profile);
  const {attribute,positionGeometry:p,normalWorld,vec3,smoothstep,mix,texture,positionWorld,varying}=T.TSL;
  const dims=attribute('profile','vec4'),local=varying(p),road=varying(dims);
  const lanes=road.z.max(1);
  const lane=local.z.add(.5).mul(lanes);
  const edge=local.z.abs().negate().add(.5).mul(road.x);
  const offset=lane.fract().sub(.5).abs().negate().add(.5).mul(road.x.div(lanes));
  const dash=local.x.add(.5).mul(road.y).add(road.w).div(10).fract();
  const paint=smoothstep(.06,.24,offset).oneMinus().mul(dash.lessThan(.35).select(1,0))
    .max(smoothstep(.06,.21,edge.sub(.48).abs()).oneMinus()).mul(road.z.greaterThan(0).select(1,0));
  const asphalt=vec3(.076,.082,.086).mul(u.rain.mul(.35).oneMinus()).add(paint.mul(.49));
  const material=new T.MeshLambertNodeMaterial();
  material.colorNode=mix(vec3(.29,.275,.25),asphalt,normalWorld.y.greaterThan(.5).select(1,0))
    .mul(texture(u.grain,positionWorld.xz.mul(24)).r.mul(.32).add(.84));
  const decks=new T.InstancedMesh(box,material,limit);
  const concrete=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial({color:0xb8b3a5}),limit*3);
  const meshes=[decks,concrete],matrix=new T.Matrix4(),size=new T.Vector3();
  for(const mesh of meshes) {
    mesh.frustumCulled=false;mesh.visible=false;mesh.castShadow=true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
  }
  function build(bridge,scale) {
    const {points,width,flags,length}=bridge;
    const base=p=>map.ground(p.x,p.z)*scale;
    const start=base(points[0]),end=base(points.at(-1));
    const lanes=(flags&1)?0:(flags>>3&7)||((flags&2)?2:1);
    const w=width*.001;
    let pier=.027;
    for(let i=0;i<points.length;i++) {
      const b=points[i],t=b.at/length,ground=base(b);
      const arch=Math.sin(Math.PI*t)*Math.min(.005,length*.045);
      b.y=Math.min(ground+.026,Math.max(ground,start+(end-start)*t+arch))+.00036;
      if(!i) continue;
      const a=points[i-1],len=b.at-a.at;
      if(len<.00005) continue;
      const angle=Math.atan2(a.z-b.z,b.x-a.x);
      const x=(a.x+b.x)*.5,z=(a.z+b.z)*.5,y=(a.y+b.y)*.5;
      matrix.makeRotationY(angle).scale(size.set(len+.00012,.00125,w)).setPosition(x,y-.000625,z);
      matrix.elements[1]=b.y-a.y;
      profile.setXYZW(decks.count,width,len*1000,lanes,a.at*1000);
      decks.setMatrixAt(decks.count++,matrix);
      matrix.makeRotationY(angle).scale(size.set(len+.0003,.001,.00032));
      matrix.elements[1]=b.y-a.y;
      for(const side of [-.5,.5]) {
        matrix.setPosition(x+Math.sin(angle)*side*w,y+.00037,z+Math.cos(angle)*side*w);
        concrete.setMatrixAt(concrete.count++,matrix);
      }
      if(b.at>=pier) {
        pier=b.at+.027;
        if(b.y-ground>.0016) {
          matrix.makeRotationY(angle).scale(size.set(.00135,b.y-ground+.001,w*.53));
          matrix.setPosition(b.x,(ground+b.y)*.5-.001,b.z);
          concrete.setMatrixAt(concrete.count++,matrix);
        }
      }
    }
  }
  let key;
  return (eye,scale,show,revision)=>{
    const next=[Math.round(eye.x*3),Math.round(eye.z*3),scale,revision].join();
    if(show&&next!==key) {
      key=next;
      decks.count=concrete.count=0;
      const near=[];
      for(const bridge of map.ways.bridges) {
        const p=bridge.points[0];
        if(Math.hypot(p.x-eye.x,p.z-eye.z)>1.65+bridge.length) continue;
        let distance=Infinity;
        for(const q of bridge.points) distance=Math.min(distance,(q.x-eye.x)**2+(q.z-eye.z)**2);
        if(distance<1.65**2) near.push({bridge,distance});
      }
      for(const {bridge} of near.sort((a,b)=>a.distance-b.distance))
        if(decks.count+bridge.points.length<=limit) build(bridge,scale);
      profile.needsUpdate=true;
      for(const mesh of meshes) mesh.instanceMatrix.needsUpdate=true;
    }
    for(const mesh of meshes) mesh.visible=show&&mesh.count>0;
    return show?decks.count:0;
  };
}
