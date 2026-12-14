import * as T from './three.webgpu.min.js';

// Each part retains its OSM outline. Index the packed offsets, and only
// materialise paths as the player comes close enough to see the parcel.
export function districtIndex(bytes,city) {
  if(!bytes||!city||bytes.byteLength<8) return null;
  const data=new DataView(bytes),count=data.getUint32(4,true),version=data.getUint32(0);
  const header=version===0x42533032?12:version===0x42533031?8:0;
  if(!header||14*count!==city.byteLength||header+7*count>bytes.byteLength) return null;
  const stems=header===12?data.getUint32(8,true):0,points=header+7*count,endTrees=points+11*stems;
  if(endTrees>bytes.byteLength) return null;
  const cells=new Map(),lots=[],plantings=new Map();
  for(let i=points;i<endTrees;i+=11) {
    const x=data.getInt32(i,true)/4000,z=data.getInt32(i+4,true)/4000;
    const key=Math.floor(x)*256+Math.floor(z);
    if(!plantings.has(key)) plantings.set(key,[]);
    plantings.get(key).push({x,z,kind:data.getUint8(i+8),height:data.getUint8(i+9),row:data.getUint8(i+10)});
  }
  function treesAt(x,z,radius) {
    const trees=[];
    for(let i=Math.floor(x-radius);i<=x+radius;i++) for(let j=Math.floor(z-radius);j<=z+radius;j++) {
      const group=plantings.get(i*256+j);
      if(group) for(const tree of group) {
        if(Math.abs(tree.x-x)<=radius&&Math.abs(tree.z-z)<=radius) trees.push(tree);
      }
    }
    return trees;
  }
  let total=0;
  for(let i=endTrees;i<bytes.byteLength;) {
    if(i+11>bytes.byteLength) return null;
    const type=data.getUint8(i),n=data.getUint16(i+1,true),end=i+11+(n-1)*4;
    if(n<3||end>bytes.byteLength||type<1||type>10) return null;
    const x=data.getInt32(i+3,true)/4,z=data.getInt32(i+7,true)/4;
    if(type===3) lots.push({i,n,x:x*.001,z:z*.001});
    const key=Math.floor(x/1000)*256+Math.floor(z/1000);
    if(!cells.has(key)) cells.set(key,{rows:[],left:x,right:x,near:z,far:z});
    const cell=cells.get(key);
    cell.rows.push(i);
    for(let j=i+7;j<end;j+=4) {
      const a=j===i+7?x:x+data.getInt16(j,true)/4,b=j===i+7?z:z+data.getInt16(j+2,true)/4;
      cell.left=Math.min(a,cell.left);cell.right=Math.max(a,cell.right);
      cell.near=Math.min(b,cell.near);cell.far=Math.max(b,cell.far);
    }
    i=end;total++;
  }
  function paths(cell) {
    const groups=[];
    for(const i of cell.rows) {
      const type=data.getUint8(i),n=data.getUint16(i+1,true);
      const x=data.getInt32(i+3,true)/4,z=data.getInt32(i+7,true)/4;
      const path=groups[type]??=new Path2D();
      const pitch=type===6||type===7?[[x,z]]:null;
      path.moveTo(x,z);
      for(let j=i+11;j<i+11+4*(n-1);j+=4) {
        const a=x+data.getInt16(j,true)/4,b=z+data.getInt16(j+2,true)/4;
        path.lineTo(a,b);pitch?.push([a,b]);
      }
      path.closePath();
      if(pitch) markings(groups.lines??=new Path2D(),pitch,type===6);
    }
    return groups;
  }
  function paint(ctx,x,z,half,colours,detail=false) {
    const visible=[];
    for(const cell of cells.values()) if(cell.left<x+half&&cell.right>x-half&&cell.near<z+half&&cell.far>z-half)
      visible.push(cell.paths??=paths(cell));
    for(const type of [1,9,10,2,8,3,5,6,7,4]) {
      ctx.fillStyle=colours[type];
      for(const groups of visible) if(groups[type]) {
        if(detail&&type===4) {
          ctx.lineWidth=4;ctx.strokeStyle=colours[9];ctx.stroke(groups[type]);
        }
        ctx.fill(groups[type]);
      }
    }
    if(detail) {
      ctx.lineWidth=.85;ctx.strokeStyle='#ffff66';
      for(const group of visible) if(group.lines) ctx.stroke(group.lines);
    }
  }
  const colour=(i,offset)=>{
    const j=header+i/2+offset;
    return (data.getUint8(j)<<16|data.getUint8(j+1)<<8|data.getUint8(j+2))||null;
  };
  function parking(eye) {
    const nearby=[];
    for(const lot of lots) {
      if(Math.abs(lot.x-eye.x)>.95||Math.abs(lot.z-eye.z)>.95) continue;
      if(!lot.spaces) {
        const ring=[[0,0]];
        for(let j=lot.i+11;j<lot.i+11+(lot.n-1)*4;j+=4)
          ring.push([data.getInt16(j,true)/4,data.getInt16(j+2,true)/4]);
        lot.spaces=parkingSpaces(lot,ring);
      }
      for(const spot of lot.spaces) {
        const distance=(spot.x-eye.x)**2+(spot.z-eye.z)**2;
        if(distance<.67**2) nearby.push({...spot,distance});
      }
    }
    return nearby.sort((a,b)=>a.distance-b.distance);
  }
  const style=i=>data.getUint8(header+i/2);
  return {paint,total,parking,treesAt,stems,roof:i=>style(i)&7,front:i=>style(i)>>3,tile:i=>colour(i,1),wall:i=>colour(i,4)};
}

// Fit court lines only to nearly rectangular surveyed pitches. The same
// moving ground texture carries the paint, including on sloping terrain.
function markings(lines,ring,tennis) {
  let longest=0,area=0,angle;
  for(const [i,[x,z]] of ring.entries()) {
    const [a,b]=ring[(i+1)%ring.length],span=Math.hypot(a-x,b-z);
    area+=x*b-z*a;
    if(span>longest) {longest=span;angle=Math.atan2(b-z,a-x);}
  }
  if(longest<4) return;
  const c=Math.cos(angle),s=Math.sin(angle);
  const u=ring.map(([x,z])=>x*c+z*s),v=ring.map(([x,z])=>z*c-x*s);
  const a=Math.min(...u),b=Math.min(...v),w=Math.max(...u)-a,h=Math.max(...v)-b;
  if(Math.abs(area)<1.9*w*h||Math.min(w,h)<7) return;
  const x=a+w/2,z=b+h/2;
  const transform=new DOMMatrix([c,s,-s,c,c*x-s*z,s*x+c*z]);
  if(h>w) transform.rotateSelf(90);
  const length=Math.max(w,h)*.46,side=Math.min(w,h)*.44;
  const ink=new Path2D();
  ink.rect(-length,-side,2*length,2*side);
  ink.moveTo(0,-side);ink.lineTo(0,side);
  if(tennis) {
    ink.rect(-length*.54,-side*.75,length*1.08,side*1.5);
    ink.moveTo(-length*.54,0);ink.lineTo(length*.54,0);
  } else {
    ink.moveTo(side*.27,0);ink.arc(0,0,side*.27,0,2*Math.PI);
    for(const sign of [-1,1]) ink.rect(sign*length,-side*.58,-sign*length*.31,side*1.16);
  }
  lines.addPath(ink,transform);
}

// Fit cars against the longest kerb, not in access aisles. All four corners
// must be in the actual OSM surface lot, including for concave lots.
function parkingSpaces(lot,ring) {
  let a,b,longest=0;
  for(const [j,p] of ring.entries()) {
    const q=ring[(j+1)%ring.length],d=Math.hypot(q[0]-p[0],q[1]-p[1]);
    if(d>longest) {longest=d;a=p;b=q;}
  }
  if(longest<6) return [];
  const c=(b[0]-a[0])/longest,s=(b[1]-a[1])/longest;
  const inside=(u,v)=>{
    const x=a[0]+u*c-v*s,y=a[1]+u*s+v*c;
    let hit=false,p=ring.at(-1);
    for(const q of ring) {
      if((p[1]>y)!==(q[1]>y)&&x<p[0]+(q[0]-p[0])*(y-p[1])/(q[1]-p[1])) hit=!hit;
      p=q;
    }
    return hit;
  };
  const spots=[];
  for(let u=2;u<longest-1.6;u+=2.95) {
    const seed=Math.imul(lot.i+Math.floor(u*10),2654435761)>>>0;
    if(seed%10<3) continue;
    const sign=inside(u,.5)?1:-1;
    if(![u-1.1,u+1.1].every(t=>inside(t,sign*.55)&&inside(t,sign*5.45))) continue;
    spots.push({x:lot.x+(a[0]+u*c-3*s*sign)*.001,z:lot.z+(a[1]+u*s+3*c*sign)*.001,
      angle:Math.atan2(-c,-s)+(seed&1?Math.PI:0),seed});
  }
  return spots;
}

export function drawParcels(ctx,map,view,scale) {
  const {width:w,height:h}=ctx.canvas;
  if(!map.district||w/scale>8) return;
  const k=scale/1000;
  ctx.save();
  ctx.setTransform(k,0,0,k,w/2-view.x*scale,h/2-view.z*scale);
  ctx.globalAlpha=Math.min(.74,(8-w/scale)*.25);
  map.district.paint(ctx,view.x*1000,view.z*1000,Math.max(w,h)/2/k,
    [null,'#618455','#93a86e','#8d8781','#52bcc8','#739174','#b37450','#67945c','#d2ba92','#b9ac96','#3a6948']);
  if(w/scale<3) {
    ctx.fillStyle='#336441';
    ctx.beginPath();
    for(const {x,z} of map.district.treesAt(view.x,view.z,Math.max(w,h)/2/scale)) {
      ctx.moveTo(x*1000+2.7,z*1000);ctx.arc(x*1000,z*1000,2.7,0,Math.PI*2);
    }
    ctx.fill();
  }
  ctx.restore();
}

// R: public green space; G: paved/mineral; B: outdoor pool. Different
// intensities distinguish grass, landscaped parks, pitches and court clay.
export function parcelWindow(district) {
  if(!district) return null;
  const {uniform,texture}=T.TSL;
  const canvas=document.createElement('canvas'),size=2048,span=3072;
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d');
  const tex=new T.CanvasTexture(canvas),origin=uniform(new T.Vector2());
  tex.flipY=false;tex.generateMipmaps=false;tex.minFilter=T.LinearFilter;
  let key;
  function update(p) {
    const x=Math.round(p.x/.768)*768,z=Math.round(p.z/.768)*768;
    if(key===`${x},${z}`) return;
    key=`${x},${z}`;
    origin.value.set(x/1000,z/1000);
    const k=size/span;
    ctx.setTransform(k,0,0,k,size/2-x*k,size/2-z*k);
    ctx.fillStyle='#000';
    ctx.fillRect(x-span/2,z-span/2,span,span);
    district.paint(ctx,x,z,span/2,[null,'#db0000','#980000','#008000','#0000ff','#990066',
      '#ad7700','#be0066','#00ff00','#00ca00','#ff0000'],true);
    // Reserve the root footprint in alpha so a second procedural tree
    // cannot grow through an avenue. Preserve the land-use channels.
    ctx.globalCompositeOperation='destination-out';
    ctx.fillStyle='rgba(0,0,0,.62)';
    ctx.beginPath();
    for(const tree of district.treesAt(x/1000,z/1000,1.55)) {
      const a=tree.x*1000,b=tree.z*1000;
      ctx.moveTo(a+4,b);ctx.arc(a,b,4,0,Math.PI*2);
    }
    ctx.fill();
    ctx.globalCompositeOperation='source-over';
    tex.needsUpdate=true;
  }
  const sample=p=>texture(tex,p.sub(origin).div(span/1000).add(.5)).level(0);
  return {update,sample};
}
