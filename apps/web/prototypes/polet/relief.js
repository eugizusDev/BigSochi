import * as T from './three.webgpu.min.js';
import { createHeightField, LOCAL } from './flight/heightField.js';
import { eastKm, southKm, project, localWeight } from './flight/range.js';
import { decode, tileURL } from './raster.js';
import { ringSlot, wantedTiles } from './flight/ring.js';

async function pixels(url, width, height, signal, thumbnail) {
  const response=await fetch(url,{signal});
  if(!response.ok) throw Error(`Missing raster: ${url}`);
  const image=await createImageBitmap(await response.blob(),{colorSpaceConversion:'none'});
  try {
    if(image.width!==width||image.height!==height) throw Error(`Invalid grid: ${url}`);
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(image,0,0);
    // The radar reads these pixels back when a tile or a layer changes.
    // The context's backing store is chosen on the first getContext call.
    if(thumbnail) thumbnail.getContext('2d',{willReadFrequently:true}).drawImage(image,0,0,thumbnail.width,thumbnail.height);
    return new Uint8Array(ctx.getImageData(0,0,width,height).data.buffer);
  } finally {image.close();}
}

function raster(bytes,w,h,linear=true) {
  const tex=new T.DataTexture(bytes,w,h);
  if(linear) tex.minFilter=tex.magFilter=T.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

async function manifest(path) {
  const response=await fetch(path,{cache:'no-cache'});
  if(!response.ok) throw Error(`Missing relief manifest: ${path}`);
  const meta=await response.json();
  return {...meta,available:new Set(meta.tiles.map(([x,y])=>`${x},${y}`))};
}

export async function regionalSurvey() {
  const meta=await manifest('./region/index.json');
  const {cols,rows,stepX,stepY,lonRate,latRate,west,north,tile}=meta;
  const w=Math.ceil(cols/stepX), h=Math.ceil(rows/stepY);
  if(w>2048||h>2048||tile!==240||lonRate!==1200||latRate!==1200) throw Error('Unsupported survey');
  const grid={cols,rows,stepX,stepY,tile,blendSamples:12,...project(west,north),dx:eastKm/lonRate,dz:southKm/latRate};
  const survey={grid,meta};
  const [data,photo,streets,satellite]=await Promise.all([
    pixels(`./region/base.png?v=${meta.version}`,w,h),
    overlaySurvey(survey,'detail'),overlaySurvey(survey,'streets'),overlaySurvey(survey,'satellite'),
  ]);
  const metres=decode(data,false);
  const cells=new Map();
  function cover(x,z) {
    const i=Math.round((x-grid.x)/grid.dx),j=Math.round((z-grid.z)/grid.dz);
    if(i<0||i>=cols||j<0||j>=rows) return null;
    const fine=cells.get(`${Math.floor(i/tile)},${Math.floor(j/tile)}`)?.data;
    const idx=fine?j%tile*tile+i%tile:Math.floor(j/stepY)*w+Math.floor(i/stepX);
    const bytes=fine??data,kind=bytes[idx*4+3];
    if(kind===255) return null;
    return {trees:bytes[idx*4+2]===255?1:0,urban:fine&&kind===0?1:0};
  }
  const region={grid,meta,metres,cells,cover,field:createHeightField(metres,grid),base:raster(data,w,h),path:'region'};
  return {region,photo,streets,satellite};
}

export async function localSurvey(metres,grid) {
  const data=new Uint8Array(metres.length*4);
  for(let i=0;i<metres.length;i++) {
    const h=Math.max(0,metres[i]);
    data[4*i]=h>>8;data[4*i+1]=h&255;data[4*i+3]=255;
  }
  const meta=await manifest('./relief/index.json').catch(()=>({available:new Set()}));
  if(meta.tile!==LOCAL.tile||meta.cols!==LOCAL.cols||meta.rows!==LOCAL.rows) meta.available.clear();
  return {grid:LOCAL,meta,metres,cells:new Map(),field:createHeightField(metres),base:raster(data,grid.cols,grid.rows),path:'relief/z0'};
}

async function overlaySurvey(region,path) {
  if(!region.meta.photoDetail) return null;
  const meta=await manifest(`./${path}/index.json`).catch(()=>null);
  const local=path!=='satellite';
  if(meta?.size!==({detail:768,streets:1536,satellite:600})[path]) return null;
  if(path==='streets'&&(meta.distanceM!==8||meta.coastM?.[0]!==-32||meta.coastM?.[1]!==96)) return null;
  if(!local) {
    // Inside the Sochi mosaic the newer 10 m survey completely covers the
    // regional composite. Skip those files, retaining the transition band.
    const {x,z,dx,dz,tile}=region.grid;
    for(const [tx,ty] of meta.tiles) {
      const mx=Math.abs(x+(tx+.5)*tile*dx)+tile*dx/2;
      const mz=Math.abs(z+(ty+.5)*tile*dz)+tile*dz/2;
      if(localWeight(mx,mz)===1) meta.available.delete(`${tx},${ty}`);
    }
  }
  return {grid:local?LOCAL:region.grid,meta,path,overlays:new Map()};
}

export function groundSampler(local,region) {
  return (x,z)=>{
    const t=localWeight(x,z);
    const outer=t<1?region.field.heightKm(x,z):0;
    return t>0?outer*(1-t)+local.field.heightKm(x,z)*t:outer;
  };
}

function createRing(renderer,survey,ring) {
  const {grid,meta,field,path}=survey;
  const size=field?grid.tile:meta.size,side=ring*size;
  // Only the GPU ever reads this atlas. The slot table keeps unfilled cells
  // invisible; uploading a blank CPU mirror used to cost 117 MiB on high.
  // Use data-texture coordinates on both backends. RenderTarget textures
  // automatically invert Y in WebGL, while the copied tile rows do not.
  const atlas=raster(null,side,side);
  atlas.source.dataReady=false;
  const stencil=!!(field&&grid.blendSamples),dim=stencil?ring*3:ring;
  // Only height stencils need filtered addressing. Keeping the three tiny
  // colour-ring tables in uniform buffers frees three fragment texture slots
  // on adapters with the WebGPU minimum of 16 sampled textures.
  const slots=field?raster(new Uint8Array(dim*dim*4),dim,dim,stencil):null;
  const records=field?null:Array.from({length:dim*dim},()=>new T.Vector4());
  const focus=T.TSL.uniform(new T.Vector2());
  const radius=(ring/2-.5)*grid.tile*Math.min(grid.dx,grid.dz);
  if(survey.overlays) survey.window={center:focus.value,radius};
  const members=new Map();
  const staging=raster(new Uint8Array(size*size*4),size,size);
  if(!field&&path!=='streets') atlas.colorSpace=staging.colorSpace=T.SRGBColorSpace;
  const bytes=slots?.image.data;
  let center,revision=0,changed=false;

  function uploadWeights() {
    if(bytes) bytes.fill(0);
    else for(const row of records) row.set(0,0,0,0);
    for(const {tx,ty,slot,status,weight} of members.values()) {
      if(status!=='resident') continue;
      if(records) {
        records[slot].set(tx+1,ty+1,weight,0);
        continue;
      }
      if(!stencil) {
        bytes.set([tx+1,ty+1,Math.round(weight*255),0],slot*4);
        continue;
      }
      const weights=field.edgeWeights(tx,ty);
      const start=slot%ring*3+Math.floor(slot/ring)*3*dim;
      for(let i=0;i<9;i++) {
        const index=start+i%3+Math.floor(i/3)*dim;
        bytes.set([tx+1,ty+1,Math.round(weights[i]*255),0],index*4);
      }
    }
    if(slots) slots.needsUpdate=true;
    changed=false;
  }

  function move(x,z) {
    focus.value.set(x,z);
    field?.setFocus(x,z,radius);
    // An even ring straddles the closest tile boundary, not the current
    // tile's NW corner. This also preloads east/south neighbours on low.
    const tx=Math.round((x-grid.x)/grid.dx/grid.tile), ty=Math.round((z-grid.z)/grid.dz/grid.tile);
    if(center?.tx===tx&&center.ty===ty) return;
    center={tx,ty};
    const wanted=wantedTiles(center,ring,meta.available);
    const keep=new Set(wanted.map(t=>ringSlot(t.tx,t.ty,ring)));
    for(const [slot,t] of members) {
      if(keep.has(slot)&&wanted.some(p=>p.tx===t.tx&&p.ty===t.ty)) continue;
      t.abort?.abort();
      field?.dropTile(t.tx,t.ty);
      survey.cells?.delete(`${t.tx},${t.ty}`);
      survey.overlays?.delete(`${t.tx},${t.ty}`);
      members.delete(slot);
      changed=true;
      if(t.status==='resident') revision++;
    }
    for(const t of wanted) {
      const slot=ringSlot(t.tx,t.ty,ring);
      if(!members.has(slot)) members.set(slot,{...t,slot,status:'queued',tries:0,weight:0});
    }
  }

  async function load(t) {
    const {tx,ty,slot}=t;
    t.status='loading';
    t.abort=new AbortController();
    const timeout=setTimeout(()=>t.abort.abort(),10000);
    try {
      const url=tileURL(survey,tx,ty);
      const thumb=survey.overlays?document.createElement('canvas'):null;
      if(thumb) thumb.width=thumb.height=grid===LOCAL?320:grid.tile*(ring===4?2:1);
      const data=await pixels(url,size,size,t.abort.signal,thumb);
      if(members.get(slot)!==t) return;
      const metres=field?decode(data,grid===LOCAL):null;
      staging.image.data=data;staging.needsUpdate=true;
      renderer.copyTextureToTexture(staging,atlas,null,new T.Vector2(slot%ring*size,Math.floor(slot/ring)*size));
      if(thumb) survey.overlays.set(`${tx},${ty}`,{thumb,t});
      survey.cells?.set(`${tx},${ty}`,{metres,data:grid===LOCAL?null:data});
      field?.setTile(tx,ty,metres);
      t.status='resident';
    } catch {
      t.status=++t.tries<2?'queued':'failed';
    } finally {clearTimeout(timeout);}
  }

  function fade(dt) {
    let changing=false;
    for(const t of members.values()) {
      if(t.status!=='resident'||t.weight===1) continue;
      t.weight=Math.min(1,t.weight+dt/.6);
      const quantized=Math.round(t.weight*255);
      field?.setWeight(t.tx,t.ty,quantized/255);
      changing=true;
      if(t.weight===1) revision++;
    }
    if(changed||changing) uploadWeights();
    return changing;
  }
  return {grid,base:survey.base,atlas,slots,records:records&&T.TSL.uniformArray(records),ring,size,focus,radius,members,move,fade,load,
    waterAlpha:!!meta.waterAlpha,get revision(){return revision;}};
}

// One global request budget. A late response cannot overwrite a recycled slot,
// even if the player leaves a tile and returns before its image decodes.
export function createRelief(renderer,map,tier) {
  const local=createRing(renderer,map.local,tier==='high'?8:4);
  const region=createRing(renderer,map.region,tier==='high'?4:2);
  // The editor can stream its own local tiles on a phone without reserving
  // a pair of full-size GPU atlases for the entire flight.
  const photo=map.photo&&tier==='high'?createRing(renderer,map.photo,4):null;
  const streets=map.streets&&tier==='high'?createRing(renderer,map.streets,2):null;
  const satellite=map.satellite?createRing(renderer,map.satellite,tier==='high'?4:2):null;
  const rings=[local,photo,streets,region,satellite].filter(Boolean);
  let dirty=true;
  map.requests=0;
  function update({x,z},dt) {
    dirty=false;
    for(const r of rings) {
      r.move(x,z);
      dirty=r.fade(dt)||dirty;
    }
    if(map.requests>=4) return;
    const queue=[];
    for(const r of rings) {
      const {grid:g}=r;
      for(const t of r.members.values()) {
        if(t.status!=='queued') continue;
        const dx=g.x+(t.tx+.5)*g.tile*g.dx-x,dz=g.z+(t.ty+.5)*g.tile*g.dz-z;
        const penalty=r.grid!==LOCAL&&localWeight(x,z)===1?32:0;
        queue.push({r,t,d:Math.hypot(dx,dz)+penalty});
      }
    }
    queue.sort((a,b)=>a.d-b.d);
    for(const {r,t} of queue.slice(0,4-map.requests)) {
      map.requests++;
      r.load(t).finally(()=>{map.requests--;dirty=true;});
    }
  }
  function stats() {
    let resident=0,pending=0,failed=0,photos=0,masks=0;
    for(const r of rings) for(const t of r.members.values()) {
      if(t.status==='resident') {
        if(r===photo||r===satellite) photos++;
        else if(r===streets) masks++;
        else resident++;
      }
      else if(t.status==='failed') failed++;
      else pending++;
    }
    return {resident,photos,masks,pending,failed,requests:map.requests,revision:local.revision+region.revision};
  }
  return {local,region,photo,streets,satellite,update,stats,get dirty(){return dirty;}};
}
