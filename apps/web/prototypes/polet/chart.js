import { paintChart } from './chartPaint.js';
import { drawBuildings } from './footprints.js';
import { drawQuays } from './harbour.js';
import { drawStreets } from './streets.js';
import { drawRailways, drawRailwayTraffic } from './railways.js';
import { drawParcels } from './district.js';
import { expand } from './raster.js';
import { crosses, segment } from './flight/guidance.js';
import { safeHeight } from './flight/clearance.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const ink='#102f39',gold='#ffd070';

// The radar reuses the flight stream. A coast with no adjacent sea tile must
// already be in the same sea colour as the overview before the radial fade.
function radarTile(entry,map,key,local) {
  const {thumb,t}=entry;
  const {grid:g,cells}=local?map.local:map.region;
  const dem=cells.get(key),photo=local?map.photo.overlays.get(key):entry;
  if(!dem||!photo) return null;
  if(entry.style===map.style) return thumb;
  const ctx=thumb.getContext('2d',{willReadFrequently:true});
  const frame=ctx.createImageData(thumb.width,thumb.height);
  if(local) entry.mask??=ctx.getImageData(0,0,thumb.width,thumb.height).data;
  entry.photo??=photo.thumb.getContext('2d').getImageData(0,0,thumb.width,thumb.height).data;
  const edge=local?{x:(g.x+t.tx*g.tile*g.dx)*1000,z:(g.z+t.ty*g.tile*g.dz)*1000,
    halfX:map.width*500,halfZ:map.depth*500}:null;
  const step=g.tile*1000/thumb.width;
  paintChart(frame,{...expand(dem,g.tile,thumb.width,local),photo:entry.photo,mask:entry.mask,
    dx:g.dx*step,dz:g.dz*step,local:edge,fine:local,waterAlpha:map.satellite?.meta.waterAlpha},map.style);
  ctx.putImageData(frame,0,0);
  entry.style=map.style;
  return thumb;
}

function radarPhotos(ctx,map,x,y,scale,local) {
  const survey=local?map.streets:map.satellite;
  if(!survey?.window||local&&!map.photo?.window) return;
  const {grid:g,overlays,window:{center,radius}}=survey;
  const dx=g.tile*g.dx*scale,dz=g.tile*g.dz*scale;
  const {width:w,height:h}=ctx.canvas;
  const minimum=local?125:40;
  if(dx<minimum||!overlays.size) return;
  if(!local&&x({x:-map.width/2+7})<0&&x({x:map.width/2-7})>w&&y({z:-map.depth/2+7})<0&&y({z:map.depth/2-7})>h) return;
  const photo=survey.composite??=document.createElement('canvas').getContext('2d');
  if(photo.canvas.width!==w||photo.canvas.height!==h) {
    photo.canvas.width=w;photo.canvas.height=h;
  }
  photo.clearRect(0,0,w,h);
  photo.save();
  for(const [key,entry] of overlays) {
    const {t}=entry,left=x(g)+t.tx*dx,top=y(g)+t.ty*dz;
    if(left>w||top>h||left+dx<0||top+dz<0) continue;
    const thumb=radarTile(entry,map,key,local);
    if(!thumb) continue;
    photo.globalAlpha=t.weight;
    photo.drawImage(thumb,left,top,dx+.5,dz+.5);
  }
  const cx=x({x:center.x}),cy=y({z:center.y}),r=radius*scale;
  const fade=photo.createRadialGradient(cx,cy,r*.48,cx,cy,r);
  fade.addColorStop(0,'#000');fade.addColorStop(1,'#0000');
  photo.globalCompositeOperation='destination-in';
  photo.globalAlpha=clamp((dx-minimum)/72,0,1);
  photo.fillStyle=fade;photo.fillRect(0,0,w,h);
  photo.restore();
  ctx.drawImage(photo.canvas,0,0);
}

function background(ctx,map,view,tiles) {
  const {width:w,height:h}=ctx.canvas;
  const scale=w*view.zoom/map.width;
  const x=p=>w/2+(p.x-view.x)*scale,y=p=>h/2+(p.z-view.z)*scale;
  const corner={x:-map.width/2,z:-map.depth/2};
  ctx.fillStyle='#153645';ctx.fillRect(0,0,w,h);
  const outer=map.overview;
  ctx.drawImage(outer.raster,x(outer),y(outer),outer.width*scale,outer.depth*scale);
  const heights=[];
  if(tiles) tiles.draw(ctx,x,y,scale,false,heights);
  else radarPhotos(ctx,map,x,y,scale,false);
  // At regional scale only the continuous RGBNIR mosaic is visible.
  ctx.globalAlpha=clamp((view.zoom-.46)/.64,0,1);
  if(ctx.globalAlpha) ctx.drawImage(map.raster,x(corner),y(corner),map.width*scale,map.depth*scale);
  ctx.globalAlpha=1;
  if(tiles) tiles.draw(ctx,x,y,scale,true,heights);
  else radarPhotos(ctx,map,x,y,scale,true);
  drawQuays(ctx,map,view,scale);
  if(tiles) {
    drawParcels(ctx,map,view,scale);
    drawStreets(ctx,map,view,scale);
  }
  const unit=tiles?w/(ctx.canvas.clientWidth||w):1;
  drawRailways(ctx,map,view,scale,unit);
  if(tiles) drawBuildings(ctx,map,view,scale);
  return {x,y,scale,w,h,heights};
}

function flightBoundary(ctx,map,frame,directory,unit) {
  const {x,y,w,h}=frame;
  ctx.save();ctx.beginPath();
  for(const p of map.boundary) ctx.lineTo(x(p),y(p));
  ctx.closePath();
  // Clip the square survey grid to the actual 400 km disc. Keep the dashed
  // edge above the mask, with a separate shade for unreachable territory.
  let sites;
  if(directory) {
    ctx.save();ctx.clip();
    sites=directory.layer(ctx,frame,unit);
    ctx.restore();
  }
  ctx.lineWidth=3;ctx.strokeStyle='#ffe1a0';ctx.setLineDash([10,7]);ctx.stroke();
  ctx.rect(0,0,w,h);ctx.fillStyle=directory?'#041521da':'#091e31a6';ctx.fill('evenodd');ctx.restore();
  return sites;
}

function distanceBar(ctx,{scale,h},unit) {
  const limit=87*unit/scale,base=10**Math.floor(Math.log10(limit));
  const km=base*[5,2,1].find(n=>n*base<=limit);
  const x=14*unit,y=h-15*unit,end=x+km*scale;
  ctx.font=`600 ${11*unit}px system-ui`;ctx.textAlign='left';
  const text=km<1?`${Math.round(km*1000)} м`:`${km} км`;
  ctx.beginPath();ctx.moveTo(x,y-4*unit);ctx.lineTo(x,y);ctx.lineTo(end,y);ctx.lineTo(end,y-4*unit);
  ctx.lineWidth=4*unit;ctx.strokeStyle=ink;ctx.stroke();ctx.strokeText(text,x,y-8*unit);
  ctx.lineWidth=1.6*unit;ctx.strokeStyle=ctx.fillStyle='#fffbea';ctx.stroke();ctx.fillText(text,x,y-8*unit);
}

function circle(ctx,x,y,r,colour,outline) {
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
  ctx.fillStyle=colour;ctx.fill();ctx.strokeStyle=ink;ctx.lineWidth=outline;ctx.stroke();
}

// Pin hit testing uses the same centres as the drawing. Offset a crowded
// badge, keeping the anchor and a leader at the exact geographic location.
function markers(ctx,pins,plot,pilot,index,unit,course) {
  const {x,y,w,h}=plot;
  const used=pilot?[{x:x(pilot),y:y(pilot)}]:[];
  const focus=course?.focus;
  if(focus) used.push({x:x(focus),y:y(focus)});
  const badges=[],r=11*unit;
  for(const [i,p] of pins.entries()) {
    const a=x(p),b=y(p);
    if(a<0||b<0||a>w||b>h) continue;
    let px=a,py=b;
    for(let n=0;n<60;n++) {
      const length=n===0?0:Math.ceil(n/10)*r*2.35,t=n*.628-Math.PI/2;
      px=clamp(a+length*Math.cos(t),r+4,w-r-4);py=clamp(b+length*Math.sin(t),r+4,h-r-4);
      if(px<120*unit&&py>h-46*unit) continue;
      if(focus&&n>0) {
        const distance=Math.hypot(px-x(focus),py-y(focus));
        if(course.zone.some(radius=>radius>0&&Math.abs(distance-radius*plot.scale)<r+2*unit)) continue;
      }
      if(used.every(q=>Math.hypot(px-q.x,py-q.y)>r*2.2)) break;
    }
    if(Math.hypot(px-a,py-b)>r) {
      ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(px,py);
      ctx.lineWidth=3*unit;ctx.strokeStyle=ink;ctx.stroke();
      ctx.lineWidth=1.4*unit;ctx.strokeStyle='#fffbea';ctx.stroke();
    }
    const mark={i,x:px,y:py,name:p.name};
    used.push(mark);badges.push(mark);
  }
  ctx.font=`800 ${12*unit}px system-ui`;ctx.textAlign='center';
  for(const p of badges) {
    circle(ctx,p.x,p.y,r,p.i<=index?'#c3eead':gold,1.8*unit);
    ctx.fillStyle=ink;ctx.fillText(String.fromCharCode(65+p.i),p.x,p.y+4*unit);
  }
  return badges;
}

function chartLabels(ctx,map,plot,badges,unit,player,route,found,course,sites) {
  const {x,y,w,h}=plot;
  const busy=[...badges.map(p=>({...p,rx:13*unit,ry:13*unit})),
    {x:62*unit,y:h-21*unit,rx:62*unit,ry:21*unit}];
  if(player) busy.push({x:x(player),y:y(player),rx:16*unit,ry:16*unit});
  const occupied=(a,b,rx,ry)=>busy.some(p=>Math.abs(p.x-a)<rx+p.rx&&Math.abs(p.y-b)<ry+p.ry);
  // Keep the entire label off both rims of a trial, even where an arc
  // only grazes a corner. The space inside the annulus is still available.
  const zone=course?.focus;
  if(zone) busy.push({x:x(zone),y:y(zone),rx:9*unit,ry:9*unit});
  const rim=(a,b,rx,ry)=>{
    if(!zone) return false;
    const dx=Math.abs(a-x(zone)),dy=Math.abs(b-y(zone));
    const near=Math.hypot(Math.max(0,dx-rx),Math.max(0,dy-ry));
    const far=Math.hypot(dx+rx,dy+ry);
    return course.zone.some(r=>r>0&&near<=r*plot.scale&&far>=r*plot.scale);
  };
  const places=(sites??map.cities).filter(p=>p!==course?.focus)
    .map(p=>({x:x(p),y:y(p),name:p.name,site:sites&&p,selected:p.selected,discovered:found.has(p.id??p.name)}));
  if(course?.focus) {
    const goal=course.focus;
    places.unshift({x:x(goal),y:y(goal),name:goal.name,goal:true});
  }
  if(!sites&&map.style.rivers&&w/plot.scale<32) {
    for(const river of map.rivers) {
      let candidate,nearest=w+h,count=0;
      for(const q of river.points) {
        const px=x(q),py=y(q);
        if(px<0||py<0||px>w||py>h) continue;
        count++;
        const d=Math.abs(px-w/2)+Math.abs(py-h/2);
        if(d<nearest) {nearest=d;candidate={x:px,y:py,name:river.name,river:true};}
      }
      if(count>=4) places.push(candidate);
    }
  }
  ctx.font=`650 ${12*unit}px system-ui`;ctx.textAlign='center';
  // Give a named pin four more diagonal positions beside a sloped track.
  for(const p of [...badges,...places,...plot.heights]) {
    if(!p.name||p.x<6||p.y<6||p.x>w-6||p.y>h-6) continue;
    const pin=p.i!==undefined;
    const gap=p.goal?Math.max(11*unit,course.zone[0]*plot.scale+5*unit):(p.selected?21:pin?17:8)*unit;
    if(!pin&&!p.goal&&!p.selected&&(badges.some(b=>b.name===p.name)||occupied(p.x,p.y,5*unit,5*unit))) continue;
    const rx=ctx.measureText(p.name).width/2+3*unit,ry=9*unit;
    const choices=p.h?[[0,0]]:[[rx+gap,0],[-rx-gap,0],[0,-ry-gap],[0,ry+gap]];
    if(pin||p.goal) for(const sx of [-1,1]) for(const sy of [-1,1]) choices.push([sx*(rx+gap*.83),sy*(ry+gap*.83)]);
    // At phone widths the name can be wider than the whole photo zone.
    // Keep the marker clear and try the outside edge before hiding its name.
    if(p.goal) {
      const outer=course.zone[1]*plot.scale+4*unit;
      choices.push([0,-ry-outer],[0,ry+outer],[rx+outer,0],[-rx-outer,0]);
    }
    for(const [dx,dy] of choices) {
      const a=p.x+dx,b=p.y+dy;
      if(a<rx||a>w-rx||b<ry||b>h-ry||occupied(a,b,rx,ry)) continue;
      if(crosses(route,a,b,rx+3*unit,ry+3*unit)||rim(a,b,rx+2*unit,ry+2*unit)) continue;
      if(!pin&&!p.goal&&!p.river&&!p.h&&!p.selected) circle(ctx,p.x,p.y,3.4*unit,p.discovered?'#adf5c2':'#fffbea',unit);
      ctx.lineWidth=3.4*unit;ctx.strokeStyle='#0a2634de';ctx.strokeText(p.name,a,b+4*unit);
      ctx.fillStyle=pin||p.goal||p.selected?'#ffe8ac':p.river?'#91ebff':p.discovered?'#c4ffd2':'#fffbea';ctx.fillText(p.name,a,b+4*unit);
      const box={x:a,y:b,rx,ry};
      if(p.site) p.site.label=box;
      busy.push(box);
      break;
    }
  }
}

export function plot(ctx,map,view,pins,course,pilot,index,tiles,found,directory,railSeconds) {
  const frame=background(ctx,map,view,tiles),{x,y,w,h,scale}=frame;
  const unit=tiles?w/ctx.canvas.clientWidth:1;
  const sites=tiles?flightBoundary(ctx,map,frame,directory,unit):undefined;
  if(sites?.[0]?.selected) {
    const {px,py}=sites[0];
    const underPilot=pilot&&Math.hypot(px-x(pilot),py-y(pilot))<13*unit;
    circle(ctx,px,py,(underPilot?16:7)*unit,gold,2*unit);
  }
  const line=[];
  ctx.lineJoin='round';ctx.lineCap='round';
  if(course?.focus) {
    const cx=x(course.focus),cy=y(course.focus),[inner,outer]=course.zone;
    ctx.beginPath();
    for(const radius of [inner,outer]) {
      if(!radius) continue;
      ctx.moveTo(cx+radius*scale,cy);ctx.arc(cx,cy,radius*scale,0,Math.PI*2);
    }
    ctx.fillStyle='#ffcb4933';ctx.fill('evenodd');
    ctx.strokeStyle=gold;ctx.lineWidth=2*unit;ctx.stroke();
    circle(ctx,cx,cy,6*unit,gold,2*unit);
  }
  if(course?.path.length) {
    ctx.beginPath();
    let last;
    for(const p of course.path) {
      const a=x(p),b=y(p);
      if(last&&Math.abs(a-last.x)+Math.abs(b-last.y)<1.4*unit&&p!==course.path.at(-1)) continue;
      ctx.lineTo(a,b);
      if(tiles&&last) {
        const s=segment(last.x,last.y,a,b);
        if(s.right>=0&&s.left<=w&&s.bottom>=0&&s.top<=h) line.push(s);
      }
      last={x:a,y:b};
    }
    ctx.lineWidth=tiles?5.5*unit:8;ctx.strokeStyle=ink;ctx.stroke();
    ctx.lineWidth=tiles?3*unit:4;ctx.strokeStyle=gold;ctx.stroke();
  }
  const railTraffic=drawRailwayTraffic(ctx,map,frame,railSeconds,unit);
  const points=pins.map(p=>map.point([p.lng,p.lat,p.name]));
  const badges=tiles?markers(ctx,points,frame,pilot,index,unit,course):[];
  if(tiles) {
    if(sites||document.getElementById('labels').checked) chartLabels(ctx,map,frame,badges,unit,pilot,line,found,course,sites);
    distanceBar(ctx,frame,unit);
  } else {
    points.forEach((p,i)=>circle(ctx,x(p),y(p),8,i<=index?'#c3eead':gold,3));
  }
  if(pilot) {
    ctx.save();ctx.translate(x(pilot),y(pilot));ctx.rotate(pilot.heading);
    if(tiles) ctx.scale(unit*.76,unit*.76);
    ctx.beginPath();ctx.moveTo(0,-18);ctx.lineTo(12,13);ctx.lineTo(0,7);ctx.lineTo(-12,13);ctx.closePath();
    ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle=ink;ctx.lineWidth=3;ctx.stroke();ctx.restore();
  }
  return {scale,badges,railTraffic};
}

export function elevationProfile(canvas,map,course,clearanceM,reliefScale) {
  const {path,length}=course,{width:w,height:h}=canvas;
  const heights=[],floor=[];
  let j=0;
  let prev=path[0];
  for(let i=0;i<=w;i++) {
    const at=i/w*length;
    while(j<path.length-2&&path[j+1].at<at) j++;
    const a=path[j],b=path[j+1],f=(at-a.at)/Math.max(1e-8,b.at-a.at);
    const p={x:a.x+(b.x-a.x)*f,z:a.z+(b.z-a.z)*f};
    const height=map.ground(p.x,p.z)*1000;
    // Plot physical metres above sea level. The same swept test as the
    // integrator accounts for exaggerated differences in foundation height.
    // Don't extrapolate a course from a kilometre-wide regional pixel.
    const from=length/w<.15?prev:p;
    const clearance=safeHeight(from,p,map.ground,map.obstacles,reliefScale,clearanceM/1000);
    heights.push(height);
    floor.push(height+1000*clearance);
    prev=p;
  }
  const max=Math.max(...heights),min=Math.min(...heights);
  const ctx=canvas.getContext('2d');
  const scale=(h-14)/Math.max(45,Math.max(...floor)-min);
  ctx.clearRect(0,0,w,h);ctx.beginPath();
  floor.forEach((z,x)=>ctx.lineTo(x,h-8-(z-min)*scale));
  ctx.strokeStyle='#ad5924';ctx.lineWidth=3;ctx.stroke();
  ctx.beginPath();
  heights.forEach((z,x)=>ctx.lineTo(x,h-8-(z-min)*scale));
  ctx.strokeStyle='#277075';ctx.lineWidth=3;ctx.stroke();
  ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.closePath();
  const fill=ctx.createLinearGradient(0,0,0,h);
  fill.addColorStop(0,'#4e968f');fill.addColorStop(1,'#e1eadc');ctx.fillStyle=fill;ctx.fill();
  return `Рельеф · ${Math.round(min)}–${Math.round(max)} м над морем. Рыжая линия — минимум полёта (+${clearanceM} м или выше)`;
}
