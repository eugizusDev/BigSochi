import { tileURL } from './raster.js';
import { traceContours } from './flight/contours.js';

// The map may be inspecting a peak hundreds of kilometres from the bird.
// Never move the physics clipmaps or evict their textures to serve the editor.
function visibleTiles(map,view,aspect) {
  const width=map.width/view.zoom,height=width*aspect;
  const tiles=[];
  function collect(dem,colour,local) {
    const {grid:g}=dem;
    const dx=g.dx*g.tile,dz=g.dz*g.tile;
    const x0=Math.floor((view.x-width/2-g.x)/dx),x1=Math.floor((view.x+width/2-g.x)/dx);
    const y0=Math.floor((view.z-height/2-g.z)/dz),y1=Math.floor((view.z+height/2-g.z)/dz);
    for(let tx=x0;tx<=x1;tx++) for(let ty=y0;ty<=y1;ty++) {
      const name=`${tx},${ty}`;
      if(!colour.meta.available.has(name)||!dem.meta.available.has(name)) continue;
      const x=g.x+tx*dx,z=g.z+ty*dz;
      const distance=Math.hypot(x+dx/2-view.x,z+dz/2-view.z);
      const {size}=colour.meta;
      const surveys=local?[dem,colour,map.streets]:[dem,colour];
      const urls=surveys.map(s=>tileURL(s,tx,ty));
      const edge=local?{x:x*1000,z:z*1000,halfX:map.width*500,halfZ:map.depth*500}:null;
      tiles.push({key:colour.path+name,path:colour.path,tx,ty,x,z,dx,dz,distance,
        job:{urls,side:g.tile,size,dx:dx*1000/size,dz:dz*1000/size,local:edge,style:map.style,
          waterAlpha:colour.meta.waterAlpha}});
    }
  }
  if(width<=88&&map.satellite) collect(map.region,map.satellite,false);
  if(width<=28&&map.photo&&map.streets) collect(map.local,map.photo,true);
  return tiles.sort((a,b)=>a.distance-b.distance);
}

// Stroke in CSS pixels, even at maximum zoom. Rebuild only when a newly
// arrived neighbour provides the next row or column of height samples.
function contours(ctx,map,tile,cache,x,y,scale,labels) {
  const {path,tx,ty,dx,dz,job:{side,local}}=tile;
  const at=(i,j)=>cache.get(`${path}${tx+i},${ty+j}`);
  const grid=at(0,0),east=at(1,0),south=at(0,1),corner=at(1,1);
  const mask=(east?1:0)+(south?2:0)+(corner?4:0);
  if(grid.mask!==mask) {
    const major=new Path2D(),minor=new Path2D(),ticks=[];
    traceContours(grid,side,{east,south,corner},(h,a,b,c,d)=>{
      if(a===c&&b===d) return;
      const u=tile.x+a*dx/side,v=tile.z+b*dz/side;
      const core=Math.max(Math.abs(u)-map.width/2,Math.abs(v)-map.depth/2)<-3.2;
      if(core!==!!local) return;
      const line=h%500?minor:major;
      line.moveTo(u,v);line.lineTo(tile.x+c*dx/side,tile.z+d*dz/side);
      if(line===major&&(Math.floor(a)+Math.floor(b))%16===0) ticks.push({x:u,z:v,h});
    });
    Object.assign(grid,{major,minor,ticks,mask});
  }
  const {width:w,height:h,clientWidth}=ctx.canvas,unit=w/clientWidth;
  ctx.save();
  ctx.setTransform(scale,0,0,scale,x({x:0}),y({z:0}));
  ctx.lineCap='round';
  if(w/scale<16) {
    ctx.strokeStyle='#38433751';ctx.lineWidth=.68*unit/scale;ctx.stroke(grid.minor);
  }
  ctx.strokeStyle='#25382ec2';ctx.lineWidth=1.14*unit/scale;ctx.stroke(grid.major);
  ctx.restore();
  if(labels.length>=6) return;
  for(const p of grid.ticks) {
    const a=x(p),b=y(p);
    if(a<28*unit||b<12*unit||a>w-28*unit||b>h-12*unit) continue;
    if(labels.some(q=>q.h===p.h||Math.hypot(q.x-a,q.y-b)<106*unit)) continue;
    labels.push({x:a,y:b,h:p.h,name:`${p.h} м`});
    if(labels.length>=6) break;
  }
}

export function chartTiles(map,canvas,redraw) {
  const cache=new Map();
  let visible=[],worker,active,frame,style;
  function clear() {
    cancelAnimationFrame(frame);
    worker?.terminate();worker=null;
    if(active) map.requests-=active.job.urls.length;
    active=null;
    for(const image of cache.values()) image?.bitmap.close();
    cache.clear();visible=[];
  }
  function next() {
    if(active) return;
    const tile=visible.find(t=>!cache.has(t.key));
    if(!tile) return;
    if(map.requests+tile.job.urls.length>4) {
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(next);
      return;
    }
    if(!worker) {
      worker=new Worker(new URL('./chartWorker.js',import.meta.url),{type:'module'});
      worker.onmessage=({data})=>{
        map.requests-=active.job.urls.length;
        if(visible.some(t=>t.key===active.key)) cache.set(active.key,data);
        else data?.bitmap.close();
        active=null;
        redraw();
        next();
      };
      worker.onerror=()=>{clear();canvas.dataset.loading='false';};
    }
    active=tile;
    map.requests+=tile.job.urls.length;
    worker.postMessage(tile.job);
  }
  function update(view) {
    if(style!==map.style) {clear();style=map.style;}
    visible=typeof OffscreenCanvas==='undefined'?[]:visibleTiles(map,view,canvas.height/canvas.width);
    for(const [key,image] of cache) if(!visible.some(t=>t.key===key)) {
      image?.bitmap.close();cache.delete(key);
    }
    next();
  }
  function draw(ctx,x,y,scale,local,labels) {
    let loaded=0;
    const lines=[];
    for(const tile of visible) {
      const image=cache.get(tile.key);
      if(!image||!!tile.job.local!==local) continue;
      const left=Math.round(x(tile)),top=Math.round(y(tile));
      const right=Math.round(x(tile)+tile.dx*scale),bottom=Math.round(y(tile)+tile.dz*scale);
      ctx.drawImage(image.bitmap,left,top,right-left,bottom-top);
      if(image.heights&&canvas.width/scale<=28) lines.push(tile);
      loaded++;
    }
    for(const tile of lines) contours(ctx,map,tile,cache,x,y,scale,labels);
    canvas.dataset[local?'local':'regional']=loaded;
    canvas.dataset.loading=String(cache.size<visible.length);
  }
  return {update,draw,clear};
}
