import { airPath, flightSeconds, insideRegion } from './airway.js';

const $ = id => document.getElementById(id);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const letter = index => String.fromCharCode(65+index);
export const layers=['buildings','roads','rivers','labels','relief'];
export const presets = [
  ['shore','От моря к горам',[
    [39.696,43.561,'Чёрное море'],[39.7232,43.5804,'Морской вокзал'],
    [39.84354,43.55028,'Большой Ахун'],[40.2065,43.6797,'Красная Поляна']]],
  ['gardens','Зелёный берег',[
    [39.717,43.541,'Бухта Сочи'],[39.744,43.5726,'Дендрарий'],
    [39.78891,43.54419,'Мацеста'],[39.82275,43.55972,'Орлиные скалы']]],
  ['ridge','Выше облаков',[
    [40.096,43.649,'У подножия'],[40.1244,43.72744,'Ачишхо'],
    [40.17268,43.72786,'Старая метеостанция'],[40.2065,43.6797,'Красная Поляна'],
    [40.33121,43.6133,'Каменный Столб']]],
  ['south','Южная дуга',[
    [39.948,43.364,'Имеретинская бухта'],[39.956,43.4058,'Олимпийский парк'],
    [39.84354,43.55028,'Башня на Ахуне'],[39.744,43.5726,'Дендрарий'],[39.7232,43.5804,'Морской вокзал']]],
  ['north','Северный берег',[
    [39.297,43.891,'Лазаревское'],[39.3956,43.8732,'Волконский дольмен'],
    [39.5583,43.8415,'33 водопада'],[39.6484,43.6523,'Набережная Дагомыса']]],
];

export function courseFrom(map, pins, id='plan', title='Мой полёт', road=null, mode='foot') {
  const {coordinates,stopIndices,distanceM} = road
    ? {coordinates:road.geometry.coordinates,stopIndices:road.stopIndices,distanceM:road.distanceM}
    : airPath(pins);
  const path=coordinates.map(map.point);
  if(!(distanceM>=1) || !path.every(map.inside) || path.length<2) return null;
  // The shared host includes exact stop indices. The local GraphHopper
  // endpoint can omit them, in which case snap in route order.
  let cursor=0;
  const stops=pins.slice(1).map((p,i)=>{
    const target=map.point([p.lng,p.lat]);
    let idx=stopIndices?.[i+1];
    if(!Number.isInteger(idx)||!path[idx]||idx<cursor) {
      idx=cursor;
      for(let j=cursor+1;j<path.length;j++) if(distance(path[j],target)<distance(path[idx],target)) idx=j;
    }
    if(i===pins.length-2) idx=path.length-1;
    cursor=idx;
    return {...path[idx],pathIndex:idx,name:p.name||`Точка ${letter(i+1)}`};
  });
  let length=0;
  path.forEach((p,i)=>{
    if(i) length+=distance(p,path[i-1]);
    p.at=length;
  });
  // Use projected length for movement, and the router's distance (including
  // grades) for every value the player compares with the planner.
  return {id,title,pins,mode,air:!road,path,start:path[0],stops,length,distanceM,
    height:clamp(.24+length*.017,.25,.96), seconds:flightSeconds(distanceM)};
}

export function share(course) {
  const query=new URLSearchParams({
    wp:course.pins.map(p=>`${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join('_'),
    mode:course.mode, surface:$('surface').value,
  });
  if(course.air) query.set('air','1');
  for(const p of course.pins) query.append('label',p.name??'');
  const off=layers.filter(id=>!$(id).checked);
  if(off.length) query.set('hide',off.join(','));
  return query;
}

export async function plannerCourse(map,notify) {
  const params=new URLSearchParams(location.search);
  const surface=params.get('surface');
  if(['satellite','schematic','terrain'].includes(surface)) $('surface').value=surface;
  const off=params.get('hide')?.split(',')??[];
  for(const id of layers) $(id).checked=!off.includes(id);
  if(!params.has('wp')) return null;
  const labels=params.getAll('label');
  const pins=params.get('wp').split('_').map((pair,i)=>{
    const [lat,lng,...extra]=pair.split(',').map(Number);
    return {lat,lng:extra.length?NaN:lng,name:labels[i]?.slice(0,70)??''};
  });
  const mode=['foot','bike','car'].includes(params.get('mode'))?params.get('mode'):'foot';
  if(pins.length<2 || pins.length>10 || !pins.every(insideRegion)) {
    notify('Проверьте точки маршрута. Открыт прибрежный вылет.');
    return null;
  }
  try {
    let road=null;
    if(params.get('air')!=='1') {
      const response=await fetch('/api/routing',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({points:pins.map(({lat,lng})=>({lat,lng})),mode}),
        signal:AbortSignal.timeout(20000),
      });
      if(!response.ok) throw Error('Route unavailable');
      road=(await response.json()).route;
      if(!road) throw Error('Missing road geometry');
    }
    const course=courseFrom(map,pins,'plan',road?'Над дорогой':'Мой полёт',road,mode);
    if(course) return course;
  } catch { /* Report the failed route without substituting a direct line. */ }
  notify('Не удалось построить ваш маршрут. Выбран прибрежный вылет.');
  return null;
}

function stroke(ctx,small) {
  ctx.lineWidth=small?8:9;ctx.strokeStyle='#0b2a34';ctx.stroke();
  ctx.lineWidth=small?4:5;ctx.strokeStyle='#ffda91';ctx.stroke();
}

function background(ctx,map,view,small) {
  const {width:w,height:h}=ctx.canvas;
  const scale=w*view.zoom/map.width;
  const x=p=>w/2+(p.x-view.x)*scale, y=p=>h/2+(p.z-view.z)*scale;
  const corner={x:-map.width/2,z:-map.depth/2};
  ctx.fillStyle='#153645';ctx.fillRect(0,0,w,h);
  ctx.drawImage(map.raster,x(corner),y(corner),map.width*scale,map.depth*scale);
  if(!small && $('labels').checked) {
    ctx.font='600 18px Inter, sans-serif';ctx.textAlign='left';ctx.lineWidth=4;
    ctx.strokeStyle='#123a40';ctx.fillStyle='#fffaec';
    const placed=[];
    for(const p of map.cities) {
      const px=x(p),py=y(p);
      if(placed.some(q=>Math.abs(q.x-px)<155&&Math.abs(q.y-py)<24)) continue;
      ctx.beginPath();ctx.arc(px,py,4,0,Math.PI*2);ctx.fill();
      ctx.strokeText(p.name,px+8,py+5);ctx.fillText(p.name,px+8,py+5);
      placed.push({x:px,y:py});
    }
  }
  return {x,y,scale};
}

function plot(ctx,map,view,pins,course,pilot,index,small) {
  const {x,y,scale}=background(ctx,map,view,small);
  if(course) {
    ctx.lineJoin='round';ctx.lineCap='round';
    ctx.beginPath();
    for(const p of course.path) ctx.lineTo(x(p),y(p));
    stroke(ctx,small);
  }
  for(const [i,pin] of pins.entries()) {
    const p=map.point([pin.lng,pin.lat]);
    ctx.fillStyle=i<=index?'#c3eead':'#ffda91';
    ctx.strokeStyle='#143540';ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(x(p),y(p),small?8:16,0,Math.PI*2);ctx.fill();ctx.stroke();
    if(!small) {
      ctx.font='650 19px Inter, sans-serif';ctx.textAlign='center';ctx.fillStyle='#09222c';
      ctx.fillText(letter(i),x(p),y(p)+7);
    }
  }
  if(pilot) {
    ctx.save();ctx.translate(x(pilot),y(pilot));ctx.rotate(pilot.heading);
    ctx.beginPath();ctx.moveTo(0,-18);ctx.lineTo(12,13);ctx.lineTo(0,7);ctx.lineTo(-12,13);ctx.closePath();
    ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#16313f';ctx.lineWidth=3;ctx.stroke();ctx.restore();
  }
  return scale;
}

export function mini(map,state) {
  const {course,pilot,index}=state;
  const zoom=map.width/clamp(course.length*.72,3,36);
  plot($('mini').getContext('2d'),map,{...pilot,zoom},course.pins,course,pilot,index,true);
}

export function editor(map,state,all,panel,open) {
  const canvas=$('chart'),ctx=canvas.getContext('2d');
  let pins=[],draft=null,view,scale,drag=null,changed=false;
  function draw() {
    if(changed) draft=pins.length<2?null:courseFrom(map,pins);
    scale=plot(ctx,map,view,pins,draft,changed?null:state.pilot,changed?-1:state.index,false);
    $('pinCount').textContent=draft
      ? `${draft.air?'По воздуху':'По дороге'} · ${(draft.distanceM/1000).toFixed(2).replace('.',',')} км · ${Math.round(draft.seconds)} с`
      : pins.length<2?'Выберите старт и хотя бы один маяк':'Точки совпадают';
    $('launch').disabled=!draft;
    $('reverse').disabled=pins.length<2;
    $('launch').textContent=changed?'Начать полёт':'Лететь с начала';
    $('routeLink').hidden=!draft;
    if(draft) $('routeLink').href='/plan?'+share(draft);
    $('pinList').replaceChildren(...pins.map((p,i)=>{
      const li=document.createElement('li');
      const focus=document.createElement('button'),remove=document.createElement('button');
      focus.textContent=`${letter(i)} · ${p.name||`${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`}`;
      focus.onclick=()=>{view={...map.point([p.lng,p.lat]),zoom:8};draw();};
      remove.textContent='×';remove.ariaLabel=`Удалить ${letter(i)}`;
      remove.onclick=()=>{pins.splice(i,1);change();};
      li.append(focus,remove);return li;
    }));
  }
  function change(){changed=true;draw();}
  function fit() {
    if(pins.length<2) {view={x:0,z:0,zoom:1};draw();return;}
    const nodes=pins.map(p=>map.point([p.lng,p.lat]));
    const xs=nodes.map(p=>p.x),zs=nodes.map(p=>p.z);
    const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...zs),bottom=Math.max(...zs);
    view={x:(left+right)/2,z:(top+bottom)/2,zoom:clamp(.70*Math.min(map.width/(right-left),map.depth/(bottom-top)),1,45)};
    draw();
  }
  function add(p) {
    if(pins.length>=10) {$('pinCount').textContent='До 10 точек. Удалите лишнюю.';return;}
    if(!insideRegion(p)) {$('pinCount').textContent='Эта точка вне карты.';return;}
    pins.push(p);change();
  }
  const pixel=e=>{
    const b=canvas.getBoundingClientRect();
    return [(e.clientX-b.left)/b.width*canvas.width,(e.clientY-b.top)/b.height*canvas.height];
  };
  const position=(x,y)=>({x:view.x+(x-canvas.width/2)/scale,z:view.z+(y-canvas.height/2)/scale});
  function zoom(factor,x=canvas.width/2,y=canvas.height/2) {
    const p=position(x,y);
    const previous=view.zoom;
    view.zoom=clamp(previous*factor,1,80);
    view.x=p.x+(view.x-p.x)*previous/view.zoom;
    view.z=p.z+(view.z-p.z)*previous/view.zoom;
    if(view.zoom===1) view.x=view.z=0;
    draw();
  }
  canvas.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?1.32:1/1.32,...pixel(e));};
  canvas.onpointerdown=e=>{
    if(drag) return;
    const [x,y]=pixel(e),pos=position(x,y);
    const hit=pins.findIndex(p=>distance(pos,map.point([p.lng,p.lat]))*scale<24);
    drag={id:e.pointerId,x,y,hit,origin:{...view},moved:false};
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if(e.pointerId!==drag?.id) return;
    const [x,y]=pixel(e),dx=x-drag.x,dy=y-drag.y;
    if(!drag.moved && Math.hypot(dx,dy)<8) return;
    drag.moved=true;
    if(drag.hit>=0) {
      const [lng,lat]=map.ll(position(x,y));
      if(insideRegion({lng,lat})) {pins[drag.hit]={lng,lat};change();}
    } else {
      view.x=clamp(drag.origin.x-dx/scale,-map.width/2,map.width/2);
      view.z=clamp(drag.origin.z-dy/scale,-map.depth/2,map.depth/2);
      draw();
    }
  };
  canvas.onpointerup=e=>{
    if(e.pointerId!==drag?.id) return;
    if(!drag.moved && drag.hit<0) {
      const [lng,lat]=map.ll(position(...pixel(e)));add({lng,lat});
    }
    drag=null;
  };
  canvas.onlostpointercapture=()=>{drag=null;};
  $('zoomIn').onclick=()=>zoom(1.7);
  $('zoomOut').onclick=()=>zoom(1/1.7);
  $('fit').onclick=fit;
  $('clear').onclick=()=>{pins=[];change();};
  $('reverse').onclick=()=>{pins.reverse();change();};
  $('launch').onclick=()=>{
    if(!draft) return;
    if(changed) {
      const idx=all.findIndex(c=>c.id==='plan');
      if(idx>=0) all.splice(idx,1);
      all.unshift(draft);
    }
    state.reset(draft);state.setMode('flying');panel.close();
  };
  let request=0;
  $('placeForm').onsubmit=async e=>{
    e.preventDefault();
    const number=++request;
    const result=$('matches'),q=$('placeQuery').value.trim();
    result.textContent='Ищем…';
    try {
      const response=await fetch('/api/search?'+new URLSearchParams({q,limit:'6'}));
      const {results}=await response.json();
      if(request!==number) return;
      result.replaceChildren();
      for(const p of results.filter(insideRegion)) {
        const button=document.createElement('button');
        button.textContent=`+ ${p.name} · ${p.lat.toFixed(3)}, ${p.lng.toFixed(3)}`;
        button.onclick=()=>{add(p);result.replaceChildren();$('placeQuery').value='';fit();};
        result.append(button);
      }
      if(!result.children.length) result.textContent='Совпадений нет. Попробуйте другое название.';
    } catch {if(request===number) result.textContent='Поиск временно недоступен.';}
  };
  $('radar').onclick=$('editor').onclick=()=>{
    open('atlas','Карта полёта');
    request++;$('matches').replaceChildren();$('placeQuery').value='';
    draft=state.course;pins=[...draft.pins];changed=false;
    fit();
  };
}
