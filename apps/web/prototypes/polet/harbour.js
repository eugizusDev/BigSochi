import * as T from './three.webgpu.min.js';
import { landmarkBuilder } from './soaring.js';

// Keep surveyed polygons. Where OSM supplies only a centreline, widen it in
// metres, with a bounded mitre so tight turns cannot produce a long spike.
function perimeter(points,pier,marina) {
  if(points.length>3&&points[0].equals(points.at(-1))) return points.slice(0,-1);
  const normal=(a,b)=>new T.Vector2(a.y-b.y,b.x-a.x).normalize();
  const left=[],right=[];
  for(const [i,p] of points.entries()) {
    const a=normal(points[i-1]??p,p),b=normal(p,points[i+1]??p);
    const n=a.clone().add(b).normalize();
    n.multiplyScalar((marina?.0012:pier?.002:.003)/Math.max(.5,n.dot(i?a:b)));
    left.push(p.clone().add(n));right.push(p.clone().sub(n));
  }
  return left.concat(right.reverse());
}

export function quayIndex(ways,project) {
  const groups=new Map();
  const station=project([39.718525,43.580799]);
  for(const way of ways) {
    const points=way.points.map(ll=>{
      const {x,z}=project(ll);
      return new T.Vector2(x,z);
    });
    const i=Math.floor(points[0].x/3),j=Math.floor(points[0].y/3),key=`${i},${j}`;
    if(!groups.has(key)) groups.set(key,{x:3*i+1.5,z:3*j+1.5,structures:[]});
    const marina=way.pier&&Math.hypot(points[0].x-station.x,points[0].y-station.z)<.26;
    const shape=perimeter(points,way.pier,marina);
    // The four long floating pontoons run towards the terminal. Retain the
    // original lines separately from the deck polygon to seat the hulls.
    const span=points.at(-1).clone().sub(points[0]);
    const berths=marina&&span.x>.083&&span.y<-.04&&span.y>-.095?points:null;
    groups.get(key).structures.push({shape,pier:way.pier,berths,finger:marina&&!berths?points:null});
  }
  return [...groups.values()];
}

export function drawQuays(ctx,map,view,scale) {
  const {width:w,height:h}=ctx.canvas;
  if(!map.style.buildings||w/scale>25) return;
  ctx.save();
  ctx.setTransform(scale,0,0,scale,w/2-view.x*scale,h/2-view.z*scale);
  ctx.lineWidth=Math.max(.001,1.35/scale);
  ctx.lineJoin='round';
  for(const group of map.quays) {
    if(Math.abs(group.x-view.x)>w/(2*scale)+2.5||Math.abs(group.z-view.z)>h/(2*scale)+2.5) continue;
    for(const {shape,pier} of group.structures) {
      ctx.beginPath();
      for(const p of shape) ctx.lineTo(p.x,p.y);
      ctx.closePath();
      ctx.strokeStyle=pier?'#f4dfb8':'#a5b1aa';ctx.stroke();
      ctx.fillStyle=pier?'#ccab80':'#616f6f';ctx.fill();
    }
  }
  ctx.restore();
}

// One mesh per neighbourhood, not one draw per pier. Sit each deck on the
// lowest bank sample so the harbour stays level even on an exaggerated DSM.
function decks(group,ground,scale) {
  const b=landmarkBuilder();
  for(const {shape,pier,finger,berths} of group.structures) {
    const base=Math.min(...shape.map(p=>ground(p.x,p.y)))*1000*scale;
    const level=base+((finger||berths) ? .96 : pier ? 2.45 : 1.75);
    const point=(p,y)=>[(p.x-group.x)*1000,y,(p.y-group.z)*1000];
    const deck=shape.map(p=>point(p,level));
    const paint=pier?[.45,.36,.25]:[.255,.27,.25];
    for(const [a,c,d] of T.ShapeUtils.triangulateShape(shape,[])) {
      b.triangle(deck[a],deck[d],deck[c],paint);
    }
    for(const [i,p] of shape.entries()) {
      const j=(i+1)%shape.length,q=shape[j];
      b.quad(point(p,base-6),point(q,base-6),deck[j],deck[i],[.127,.133,.137]);
      if(!pier||p.distanceTo(q)<.015) continue;
      const count=Math.floor(p.distanceTo(q)*1000/14);
      for(let k=0;k<count;k++) {
        const at=p.clone().lerp(q,(k+.5)/count);
        b.post(point(at,level-.05),.29,.21,.9,5,[.087,.078,.06]);
      }
    }
  }
  const {positions,normals,colours}=b.cast(),geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(positions,3));
  geometry.setAttribute('normal',new T.BufferAttribute(normals,3));
  geometry.setAttribute('color',new T.BufferAttribute(colours,3));
  return geometry;
}

export function harbour(scene,map,u) {
  const material=new T.MeshLambertNodeMaterial({side:T.DoubleSide,vertexColors:true});
  const {texture,positionWorld,vec3}=T.TSL;
  material.colorNode=vec3(texture(u.grain,positionWorld.xz.mul(32)).r.mul(.48).add(.76));
  return (pos,scale,show,revision)=>{
    let active=0;
    for(const group of map.quays) {
      const near=show&&Math.hypot(group.x-pos.x,group.z-pos.z)<7;
      if(group.mesh) group.mesh.visible=near;
      if(!near) continue;
      active+=group.structures.length;
      if(group.scale===scale&&group.revision===revision) continue;
      const geometry=decks(group,map.ground,scale);
      if(!group.mesh) {
        group.mesh=new T.Mesh(geometry,material);
        group.mesh.position.set(group.x,0,group.z);
        group.mesh.scale.setScalar(.001);
        group.mesh.castShadow=true;
        scene.add(group.mesh);
      } else {
        group.mesh.geometry.dispose();
        group.mesh.geometry=geometry;
      }
      group.revision=revision;group.scale=scale;
    }
    return active;
  };
}
