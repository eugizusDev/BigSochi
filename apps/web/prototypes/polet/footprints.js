import * as T from './three.webgpu.min.js';
import { eastKm } from './flight/range.js';

const towers=['#f1ede0','#ccd7d7','#ebd6bc','#f9f8ed','#b3c5ca','#e0e1dc','#d5bba3'];
export function facadeTint(i,h,palette) {
  const paints=h>.027?towers:palette;
  return paints[(i/14)%paints.length];
}

// Each record points to one 14-byte city.bin proxy. Keep offsets, not a
// second copy of the polygons: only triangulate buildings in visible cells.
function footprintIndex(buffer,citySize) {
  const data=new DataView(buffer??new ArrayBuffer(0));
  const offsets=new Map();
  for(let i=0;i+6<=data.byteLength;) {
    const row=data.getUint32(i,true)*14, count=data.getUint16(i+4,true);
    if(row>=citySize||count<3||i+6+count*4>data.byteLength) break;
    offsets.set(row,i+4);
    i+=6+count*4;
  }
  return {has:i=>offsets.has(i),read(i) {
    const offset=offsets.get(i),count=data.getUint16(offset,true);
    const points=[];
    for(let n=0;n<count;n++) {
      const start=offset+2+n*4;
      points.push(new T.Vector2(data.getInt16(start,true)*eastKm/804850,data.getInt16(start+2,true)/10000));
    }
    if(T.ShapeUtils.isClockWise(points)) points.reverse();
    return points;
  }};
}

// Both the chart and the 3D renderer use the same local two-kilometre
// neighbourhoods. Keep CPU outlines available even outside the camera rings.
export function cityIndex(buildings,footprints,point) {
  const buckets=new Map(),data=new DataView(buildings??new ArrayBuffer(0));
  const outlines=footprintIndex(footprints,data.byteLength);
  const palace=point([39.949949,43.404545]);
  const palette=['#dbcaaa','#e9d8bd','#bdb2a1','#b0876d','#cfd3cc','#a9b5b7'];
  for(let i=0;i+14<=data.byteLength;i+=14) {
    const x=data.getInt32(i,true)*eastKm/80485,z=data.getInt32(i+4,true)/1000;
    const w=data.getUint16(i+8,true),d=data.getUint16(i+10,true);
    // The local model replaces the ice palace's flat proxy.
    if(w>180&&Math.hypot(x-palace.x,z-palace.z)<.01) continue;
    const a=Math.floor(x/2),b=Math.floor(z/2),id=a*128+b;
    if(!buckets.has(id)) buckets.set(id,{x:a*2+1,z:b*2+1,rows:[],complex:[]});
    const bucket=buckets.get(id);
    if(outlines.has(i)) {
      const h=data.getUint8(i+12)/1000;
      bucket.complex.push({i,x,z,h,foot:.018+Math.max(w,d)*.00032,
        colour:new T.Color(facadeTint(i,h,palette))});
    } else bucket.rows.push(i);
  }
  return {data,outlines,buckets,palette};
}

function plan(bucket,{data,outlines}) {
  const path=new Path2D();
  for(const i of bucket.rows) {
    const x=data.getInt32(i,true)*eastKm/80485,z=data.getInt32(i+4,true)/1000;
    const w=data.getUint16(i+8,true)/2000,d=data.getUint16(i+10,true)/2000;
    const angle=data.getUint8(i+13)*Math.PI/255,c=Math.cos(angle),s=Math.sin(angle);
    path.moveTo(x-w*c+d*s,z-w*s-d*c);
    path.lineTo(x+w*c+d*s,z+w*s-d*c);
    path.lineTo(x+w*c-d*s,z+w*s+d*c);
    path.lineTo(x-w*c-d*s,z-w*s+d*c);
    path.closePath();
  }
  for(const {i,x,z} of bucket.complex) {
    const points=outlines.read(i);
    path.moveTo(x+points[0].x,z+points[0].y);
    for(let j=1;j<points.length;j++) path.lineTo(x+points[j].x,z+points[j].y);
    path.closePath();
  }
  return path;
}

export function drawBuildings(ctx,map,view,scale) {
  const {width:w,height:h}=ctx.canvas;
  const width=w/scale;
  if(!map.style.buildings||width>=14) return;
  ctx.save();
  ctx.setTransform(scale,0,0,scale,w/2-view.x*scale,h/2-view.z*scale);
  ctx.globalAlpha=Math.min(1,(14-width)/7)*(map.style.surface==='satellite'?.51:.87);
  ctx.fillStyle='#ebe3ce';ctx.strokeStyle='#4b4d45';ctx.lineWidth=1.3/scale;
  for(const b of map.city.buckets.values()) {
    if(Math.abs(b.x-view.x)>width/2+1.3||Math.abs(b.z-view.z)>h/scale/2+1.3) continue;
    b.plan??=plan(b,map.city);
    ctx.fill(b.plan);ctx.stroke(b.plan);
  }
  ctx.restore();
}

// XZ is a south-positive map. A counterclockwise ring in map coordinates
// needs reversed ceiling triangles to face +Y. Duplicate the eaves so the
// roof stays flat and each wall keeps its own normal.
function extrude(shape,building,arrays) {
  const {x,z,colour}=building;
  const {vertices,colours,indices,bays}=arrays;
  const start=vertices.length/3, triangles=T.ShapeUtils.triangulateShape(shape,[]);
  // Use one architectural rhythm per building, even around curved facades.
  const style=(building.i/14*.618034)%1;
  function vertex(p,shade,along=0) {
    vertices.push(x+p.x,0,z+p.y);
    colours.push(colour.r*shade,colour.g*shade,colour.b*shade);
    bays.push(along,0,style);
  }
  for(const p of shape) vertex(p,.52+.29*style);
  // The bounding centre of a U-shaped hotel can be in its courtyard. Put
  // the roof plant inside the widest inscribed circle of the ceiling faces.
  let radius=0;
  for(const [a,b,c] of triangles) {
    indices.push(start+a,start+c,start+b);
    const p=shape[a],q=shape[b],r=shape[c];
    const u=q.distanceTo(r),v=p.distanceTo(r),w=p.distanceTo(q),sum=u+v+w;
    const size=Math.abs((q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x))/sum;
    if(size>radius) {
      radius=size;
      building.plant={x:x+(p.x*u+q.x*v+r.x*w)/sum,z:z+(p.y*u+q.y*v+r.y*w)/sum,radius};
    }
  }
  let length=0;
  for(let j=0;j<shape.length;j++) {
    const a=shape[j],b=shape[(j+1)%shape.length],k=vertices.length/3;
    vertex(a,.54,length);vertex(a,1,length);
    length+=a.distanceTo(b)*1000;
    vertex(b,.54,length);vertex(b,1,length);
    indices.push(k,k+1,k+2,k+2,k+1,k+3);
  }
  return {start,n:shape.length,building};
}

export function outlineMesh(outlines,buildings,material) {
  const arrays={vertices:[],colours:[],indices:[],bays:[]};
  const spans=buildings.map(b=>extrude(outlines.read(b.i),b,arrays));
  const geometry=new T.BufferGeometry();
  const position=new T.Float32BufferAttribute(arrays.vertices,3);
  const bays=new T.Float32BufferAttribute(arrays.bays,3);
  geometry.setAttribute('position',position);
  geometry.setAttribute('bay',bays);
  geometry.setAttribute('color',new T.Float32BufferAttribute(arrays.colours,3));
  geometry.setIndex(arrays.indices);
  function place(ground,scale) {
    for(const {start,n,building} of spans) {
      const {x,z,h,foot}=building;
      const base=ground(x,z)*scale,top=base+h;
      building.top=top;
      for(let j=start;j<start+n;j++) position.setY(j,top);
      for(let j=start+n;j<start+5*n;j+=2) {
        position.setY(j,base-foot*scale);
        position.setY(j+1,top);
        bays.setY(j,-1000*(foot*scale+h));
      }
    }
    position.needsUpdate=bays.needsUpdate=true;
    if(!geometry.attributes.normal) geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
  return {mesh:new T.Mesh(geometry,material),place};
}
