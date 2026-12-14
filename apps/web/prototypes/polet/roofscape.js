import * as T from './three.webgpu.min.js';
import { propInstances } from './scenery.js';

// One bounded instance stream for the closest roof silhouettes. Read the
// actual roof elevation from the built mesh, including during DEM fades.
export function roofscape(scene,map,cube,u) {
  const {data,buckets,outlines}=map.city;
  const limit=5200;
  const mesh=new T.InstancedMesh(cube,new T.MeshLambertMaterial(),limit);
  const balconies=propInstances(scene,u,map.models.balcony,1152);
  const matrix=new T.Matrix4(),size=new T.Vector3(),colour=new T.Color();
  mesh.frustumCulled=false;mesh.visible=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);
  let key,count=0;
  function box(x,y,z,w,h,d,angle,paint) {
    if(count>=limit) return;
    matrix.makeRotationY(angle).scale(size.set(w,h,d)).setPosition(x,y+h/2,z);
    mesh.setMatrixAt(count,matrix);
    mesh.setColorAt(count++,colour.set(paint));
  }
  function trim({x,z,w,d,top,angle,i,plant,dist,shape,home}) {
    const metres=home?home.floors*3.1:data.getUint8(i+12);
    const use=home?2:map.district?.front(i)??0;
    const loggias=balconies&&!home?.frames&&metres>=15&&dist<.62**2&&(use===3||(use<4&&i%56!==0));
    const rim=(a,b,c,e)=>{
      const span=Math.hypot(c-a,e-b);
      if(span<.001) return;
      box(x+(a+c)/2,top-.00012,z+(b+e)/2,span+.00032,.00087,.00052,Math.atan2(b-e,c-a),'#ccc6b8');
      if(!loggias||span<.014||span>.15) return;
      const bays=Math.floor((span-.002)/.00375);
      const step=i%42===0?1:2;
      matrix.makeRotationY(Math.atan2(e-b,a-c)).scale(size.setScalar(.001));
      for(let j=0;j<bays;j+=step) {
        const t=(j+.5)/bays;
        for(let level=3.1;level<metres-2.25;level+=3.1) {
          if(balconies.count>=balconies.instanceMatrix.count) return;
          matrix.setPosition(x+a+(c-a)*t,top-level*.001,z+b+(e-b)*t);
          balconies.setMatrixAt(balconies.count++,matrix);
        }
      }
    };
    if(shape||outlines.has(i)) {
      const points=shape??outlines.read(i);
      let a=points.at(-1);
      for(const b of points) {rim(a.x,a.y,b.x,b.y);a=b;}
    } else {
      const u=Math.cos(angle)*w/2,v=-Math.sin(angle)*w/2;
      const s=Math.sin(angle)*d/2,t=Math.cos(angle)*d/2;
      for(const k of [-1,1]) {
        rim(k*(u-s),k*(v-t),k*(u+s),k*(v+t));
        rim(k*(s+u),k*(t+v),k*(s-u),k*(t-v));
      }
    }
    if(!plant||plant.radius<.00145) return;
    const span=Math.min(.008,plant.radius*1.35);
    const height=span>.004?.00285:.00152;
    const cap=i%42===0?'#cbc1ab':'#b8c5c6';
    box(plant.x,top-.0001,plant.z,span,height,span*.7,angle,'#767573');
    box(plant.x,top+height-.0001,plant.z,span*1.1,.00038,span*.79,angle,cap);
    if(span>.004) {
      const side=span*.19;
      box(plant.x-side*Math.cos(angle),top+height+.00028,plant.z+side*Math.sin(angle),
        span*.32,.00047,span*.41,angle,'#4e595e');
    }
  }
  function nearby(eye) {
    const sites=[];
    const add=(i,x,z,top,plant)=>{
      const dist=(x-eye.x)**2+(z-eye.z)**2+(top-eye.y)**2;
      if(dist>1.12**2) return;
      const w=data.getUint16(i+8,true)/1000,d=data.getUint16(i+10,true)/1000;
      if(!outlines.has(i)&&(map.district?.roof(i)??0)>1) return;
      if(data.getUint8(i+12)<=16&&Math.max(w,d)<=.048&&(!plant||w*d<.00052)) return;
      if(!outlines.has(i)) plant={x,z,radius:Math.min(w,d)*.38};
      sites.push({i,x,z,top,w,d,plant,dist,angle:-data.getUint8(i+13)*Math.PI/255});
    };
    for(const b of buckets.values()) {
      if(!b.block||Math.abs(b.x-eye.x)>2.12||Math.abs(b.z-eye.z)>2.12) continue;
      for(const p of b.complex) {
        if(p.podium) continue;
        if(!p.home) {add(p.i,p.x,p.z,p.top,p.plant);continue;}
        const dist=(p.x-eye.x)**2+(p.z-eye.z)**2+(p.top-eye.y)**2;
        if(dist<1.12**2) sites.push({...p,i:p.home.id,angle:-p.home.angle,dist});
      }
      const a=b.block.instanceMatrix.array;
      for(let j=0;j<b.rows.length;j++) {
        const k=16*j;
        add(b.rows[j],a[k+12],a[k+14],a[k+13]+a[k+5]*.5);
      }
    }
    return sites.sort((a,b)=>a.dist-b.dist);
  }
  return (eye,scale,show,revision)=>{
    if(!show) {
      mesh.visible=false;
      if(balconies) balconies.visible=false;
      return {rooftops:0,balconies:0};
    }
    const next=[Math.round(eye.x*4),Math.round(eye.y*4),Math.round(eye.z*4),scale,revision].join();
    if(key!==next) {
      key=next;count=0;
      if(balconies) balconies.count=0;
      for(const site of nearby(eye)) {
        trim(site);
        if(count>=limit) break;
      }
      mesh.count=count;
      mesh.instanceMatrix.needsUpdate=true;
      if(balconies) balconies.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
    }
    mesh.visible=count>0;
    if(balconies) balconies.visible=balconies.count>0;
    return {rooftops:count,balconies:balconies?.count??0};
  };
}
