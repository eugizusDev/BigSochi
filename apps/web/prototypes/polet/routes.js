import { flightSeconds, insideRegion } from './airway.js';
import { inbound } from './flight/navigation.js';
import { tuning } from './soaring.js';
import { flightFloor } from './sochiAir.js';
import { safeHeight } from './flight/clearance.js';
import { insideFlight, kmFromSochi, regionalPath, RANGE_KM } from './flight/range.js';
import { SOCHI } from './flight/sun.js';
import { plot, elevationProfile } from './chart.js';
import { chartTiles } from './chartTiles.js';
import { directory } from './directory.js';
import { normalName } from './exploration.js';

const $ = id => document.getElementById(id);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const letter = index => String.fromCharCode(65+index);
export const layers=['buildings','roads','railways','rivers','labels','relief'];
export const presets = [
  ['shore','От моря к горам',[
    [39.696,43.561,'Чёрное море'],[39.718525,43.580799,'Морской вокзал'],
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
    [39.843337,43.550524,'Башня на Ахуне'],[39.744,43.5726,'Дендрарий'],[39.718525,43.580799,'Морской вокзал']]],
  ['north','Северный берег',[
    [39.297,43.891,'Лазаревское'],[39.3956,43.8732,'Волконский дольмен'],
    [39.5583,43.8415,'33 водопада'],[39.6484,43.6523,'Набережная Дагомыса']]],
  ['caucasus','К вершинам Кавказа',[
    [40.2065,43.6797,'Красная Поляна'],[40.54,43.48,'Озеро Рица'],[41.624,43.291,'Домбай'],
    [42.4392,43.355,'Эльбрус'],[43.113,43.0,'Шхара'],[43.59666,43.47696,'Нальчик'],[44.65361,43.73558,'Моздок']]],
  ['strait','Вдоль моря к проливу',[
    [39.722,43.589,'Сочи'],[39.074,44.105,'Туапсе'],[38.078,44.562,'Геленджик'],
    [37.316,44.895,'Анапа'],[36.471,45.356,'Керчь']]],
  ['pontus','Южное Черноморье',[
    [39.9559,43.4058,'Сириус'],[40.25823,43.29645,'Гагра'],[41.016,43.002,'Сухум'],
    [41.636,41.65,'Батуми'],[40.52,41.026,'Ризе'],[39.721,41.002,'Трабзон']]],
];

export function freeFlight(map,pin,heading=0,agl=.65) {
  const start=map.point([pin.lng,pin.lat,pin.name]);
  return {id:'free',title:'Свободный полёт',pins:[pin],air:true,regional:true,
    start,path:[],stops:[],length:0,height:agl,heading};
}

export function courseFrom(map, pins, id='plan', title='Мой полёт', road=null, mode='foot') {
  const {coordinates,stopIndices,distanceM} = road
    ? {coordinates:road.geometry.coordinates,stopIndices:road.stopIndices,distanceM:road.distanceM}
    : regionalPath(pins);
  const path=coordinates.map(map.point);
  if(!(distanceM>=1) || !path.every(map.inside) || path.length<2) return null;
  let length=0;
  path.forEach((p,i)=>{
    if(i) length+=distance(p,path[i-1]);
    p.at=length;
  });
  if(length<.001) return null;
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
    const normal=inbound(path,cursor,idx);
    cursor=idx;
    return normal&&{...path[idx],...normal,pathIndex:idx,name:p.name||`Точка ${letter(i+1)}`};
  });
  if(stops.some(s=>!s)) return null;
  // Use projected length for movement, and the router's distance (including
  // grades) for every value the player compares with the planner.
  const regional=!pins.every(insideRegion);
  return {id,title,pins,mode,air:!road,regional,path,start:path[0],stops,length,distanceM,
    // Leave room for the Elbrus gate under the 6500 m flight ceiling.
    height:clamp(.24+length*.017,.25,regional?.8:.96),
    seconds:flightSeconds(distanceM,tuning.cruiseMs)};
}

export function plannerLink(link,course) {
  link.href=(course.regional?location.pathname+'?':'/plan?')+share(course);
  link.textContent=course.id==='free'?'Ссылка на старт →':course.regional?'Ссылка на полёт →':'В планировщик →';
}

export function share(course) {
  if(course.trial) {
    const query=new URLSearchParams({trial:course.trial.id});
    if(course.beat) query.set('beat',course.beat);
    return query;
  }
  if(course.id==='free') {
    const [{lng,lat}]=course.pins;
    return new URLSearchParams({trip:'free',at:`${lng},${lat}`,heading:course.heading,agl:course.height});
  }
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
  for(const id of [...layers,'route','trees','streams']) $(id).checked=!off.includes(id);
  if(!params.has('wp')) return null;
  const labels=params.getAll('label');
  const pins=params.get('wp').split('_').map((pair,i)=>{
    const [lat,lng,...extra]=pair.split(',').map(Number);
    return {lat,lng:extra.length?NaN:lng,name:labels[i]?.slice(0,70)??''};
  });
  const mode=['foot','bike','car'].includes(params.get('mode'))?params.get('mode'):'foot';
  const allowed=params.get('air')==='1'?insideFlight:insideRegion;
  if(pins.length<2 || pins.length>10 || !pins.every(allowed)) {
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

export function mini(map,state) {
  const {course,pilot,index}=state;
  const width=course.focus?clamp((distance(pilot,course.focus)+course.zone[1])*2.3,5,68)
    :course.id==='free'?clamp(pilot.agl*24,9,68):clamp(course.length*.72,3,course.regional||!state.auto?68:36);
  const zoom=map.width/width;
  const route=(course.path.length||course.focus)&&$('route').checked;
  plot($('mini').getContext('2d'),map,{...pilot,zoom},route&&!course.focus?course.pins:[],route?course:null,pilot,index,
    undefined,undefined,undefined,state.railSeconds);
}

export function editor(map,state,all,panel,open) {
  const canvas=$('chart'),ctx=canvas.getContext('2d');
  let pins=[],draft=null,view,scale,badges,drag=null,changed=false,pinch;
  let railTime=0,railPlaying=!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let railFrame=0,railLast=0,railDraw=0;
  const tiles=chartTiles(map,canvas,render);
  const styleButtons=document.querySelectorAll('[data-map]');
  const home=map.point([SOCHI.lonDeg,SOCHI.latDeg]);
  let browsing=false;
  const sites=directory(state,p=>{
    const zoom=clamp(.1*map.width/distance(state.pilot,p),8,72);
    view={...p,zoom};draw();
  },draw,p=>{
    const [lng,lat]=map.ll(state.pilot);
    const target={lng:p.lng,lat:p.lat,name:p.name};
    pins=distance(state.pilot,p)<.12?[target]:[{lng,lat,name:'Положение беркута'},target];
    browse(false);change();fit();
  });
  function browse(active) {
    browsing=active;
    $('survey').setAttribute('aria-pressed',String(active));
    $('survey').textContent=active?'Карта':'Атлас';
    $('dialog-title').textContent=active?'Атлас Кавказа':'Карта полёта';
    $('draft').hidden=$('mapHelp').hidden=$('fit').hidden=active;
    $('directory').hidden=!active;
    if(active) sites.open();
    else render();
  }
  $('survey').onclick=()=>{
    if(!browsing) view={...state.pilot,zoom:3};
    browse(!browsing);
  };
  const minZoom=map.width/1135;
  const lat=SOCHI.latDeg*Math.PI/180,r=RANGE_KM/6371;
  map.boundary=Array.from({length:360},(_,i)=>{
    const theta=i*Math.PI/180;
    const phi=Math.asin(Math.sin(lat)*Math.cos(r)+Math.cos(lat)*Math.sin(r)*Math.cos(theta));
    const delta=Math.atan2(Math.sin(theta)*Math.sin(r)*Math.cos(lat),Math.cos(r)-Math.sin(lat)*Math.sin(phi));
    return map.point([SOCHI.lonDeg+delta*180/Math.PI,phi*180/Math.PI]);
  });
  function render() {
    const result=browsing?plot(ctx,map,view,[],null,state.pilot,-1,tiles,sites.found,sites,railTime)
      :plot(ctx,map,view,pins,draft,changed?null:state.pilot,changed?-1:state.index,tiles,state.book.found,undefined,railTime);
    ({scale,badges}=result);
    canvas.dataset.railTrains=String(result.railTraffic.trains);
    canvas.dataset.railStations=String(result.railTraffic.stations);
  }
  function draw() {
    tiles.update(view);
    render();
  }
  function railControls() {
    const available=!!map.railways,enabled=available&&$('railways').checked;
    $('railMapLayer').disabled=!available;
    $('railMapLayer').setAttribute('aria-pressed',String(enabled));
    $('railMapPlay').disabled=!enabled;
    $('railMapPlay').setAttribute('aria-pressed',String(enabled&&railPlaying));
    $('railMapPlay').textContent=railPlaying?'Пауза поездов':'Движение ×20';
    $('railMapHint').textContent=!available?'Железнодорожный слой временно недоступен.':!enabled
      ?'Железнодорожный слой выключен.'
      :`Поезд — красный · станция — круг · тоннель — пунктир. ${
        railPlaying?'Просмотр ×20':'Просмотр на паузе'} без перемотки полёта.`;
    const total=Math.floor(((railTime%86400)+86400)%86400);
    $('railMapClock').textContent=enabled?`${String(Math.floor(total/3600)).padStart(2,'0')}:${
      String(Math.floor(total%3600/60)).padStart(2,'0')}:${String(total%60).padStart(2,'0')}`:'';
  }
  function railTick(now) {
    if(!panel.open||$('atlas').hidden||!map.railways||!$('railways').checked||!railPlaying) {
      railFrame=0;railLast=0;return;
    }
    if(railLast&&!document.hidden) railTime+=Math.min(.25,(now-railLast)/1000)*20;
    railLast=now;
    if(now-railDraw>=160) {railDraw=now;railControls();render();}
    railFrame=requestAnimationFrame(railTick);
  }
  function startRailPreview() {
    railControls();
    if(!railFrame&&railPlaying&&map.railways&&$('railways').checked)
      railFrame=requestAnimationFrame(railTick);
  }
  $('railMapLayer').onclick=()=>{
    $('railways').checked=!$('railways').checked;
    $('railways').dispatchEvent(new Event('change'));
    railLast=0;startRailPreview();render();
  };
  $('railMapPlay').onclick=()=>{
    railPlaying=!railPlaying;railLast=0;
    startRailPreview();render();
  };
  function details() {
    for(const b of styleButtons) b.setAttribute('aria-pressed',String(b.dataset.map===$('surface').value));
    const free=draft?.id==='free';
    $('pinCount').textContent=draft?.trial?draft.trial.title:free?'Свободный полёт · добавьте маяк для маршрута':draft
      ? `${draft.air?'По воздуху':'По дороге'} · ${(draft.distanceM/1000).toFixed(2)} км · ≈ ${Math.floor(Math.round(draft.seconds)/60)}:${String(Math.round(draft.seconds)%60).padStart(2,'0')} при ×1`
      : !pins.length?'Выберите место старта':'Проверьте положение точек';
    $('launch').disabled=!draft;
    $('reverse').disabled=pins.length<2;
    $('launch').textContent=draft?.trial?'Начать испытание':free?'Взлететь здесь':changed?'Начать полёт':'Лететь с начала';
    $('routeLink').hidden=!draft;
    if(draft) plannerLink($('routeLink'),draft);
    $('profile').hidden=!draft;
    $('section').hidden=free;
    if(free) {
      const p=draft.start;
      const floor=safeHeight(p,p,map.ground,map.obstacles,state.scale,flightFloor(draft,p));
      $('range').textContent=`Рельеф · ${Math.round(map.ground(p.x,p.z)*1000)} м над морем. Минимум здесь · ${Math.ceil(floor*1000)} м над землёй`;
    } else if(draft) $('range').textContent=elevationProfile($('section'),map,draft,tuning.clearanceM,state.scale);
    $('pinList').replaceChildren(...pins.map((p,i)=>{
      const li=document.createElement('li');
      const focus=document.createElement('button'),remove=document.createElement('button');
      const badge=document.createElement('b');
      badge.textContent=letter(i);badge.classList.toggle('reached',!changed&&i<=state.index);
      focus.append(badge,p.name||`${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`);
      focus.onclick=()=>{view={...map.point([p.lng,p.lat]),zoom:8};draw();};
      remove.textContent='×';remove.ariaLabel=`Удалить ${letter(i)}`;
      remove.onclick=()=>{pins.splice(i,1);change();};
      li.append(focus,remove);return li;
    }));
  }
  function change(){
    changed=true;
    draft=pins.length===1?freeFlight(map,pins[0]):pins.length?courseFrom(map,pins):null;
    details();draw();
  }
  function fit() {
    if(!pins.length) {view={...home,zoom:minZoom};draw();return;}
    if(draft?.focus) {
      const radius=Math.max(draft.zone[1],distance(draft.start,draft.focus),distance(state.pilot,draft.focus));
      view={...draft.focus,zoom:clamp(.42*map.width*canvas.height/(radius*canvas.width),minZoom,45)};
      draw();return;
    }
    if(pins.length===1) {view={...map.point([pins[0].lng,pins[0].lat]),zoom:6};draw();return;}
    const nodes=draft?.path??pins.map(p=>map.point([p.lng,p.lat]));
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(const p of nodes) {
      left=Math.min(left,p.x);right=Math.max(right,p.x);
      top=Math.min(top,p.z);bottom=Math.max(bottom,p.z);
    }
    const span=Math.max(right-left,(bottom-top)*canvas.width/canvas.height);
    view={x:(left+right)/2,z:(top+bottom)/2,zoom:clamp(.76*map.width/span,minZoom,45)};
    draw();
  }
  function add(p) {
    if(pins.length>=10) {$('pinCount').textContent='До 10 точек. Удалите лишнюю.';return;}
    if(!insideFlight(p)) {$('pinCount').textContent='Выберите точку в пределах 400 км от Сочи.';return;}
    pins.push(p);change();
  }
  const pixel=e=>{
    const b=canvas.getBoundingClientRect();
    return [(e.clientX-b.left)/b.width*canvas.width,(e.clientY-b.top)/b.height*canvas.height];
  };
  const position=(x,y)=>({x:view.x+(x-canvas.width/2)/scale,z:view.z+(y-canvas.height/2)/scale});
  function zoom(factor,x=canvas.width/2,y=canvas.height/2,p=position(x,y)) {
    view.zoom=clamp(view.zoom*factor,minZoom,80);
    const pixelKm=map.width/(canvas.width*view.zoom);
    view.x=clamp(p.x-(x-canvas.width/2)*pixelKm,-420,420);
    view.z=clamp(p.z-(y-canvas.height/2)*pixelKm,-420,425);
    if(view.zoom===minZoom) Object.assign(view,home);
    draw();
  }
  canvas.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?1.32:1/1.32,...pixel(e));};
  const fingers=new Map();
  function touchPair() {
    const [[a,b],[c,d]]=fingers.values();
    return {x:(a+c)/2,y:(b+d)/2,d:Math.max(1,Math.hypot(a-c,b-d))};
  }
  canvas.onpointerdown=e=>{
    if(fingers.size>=2||e.button!==0) return;
    const [x,y]=pixel(e);
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId,[x,y]);
    if(fingers.size===2) {pinch=touchPair();drag=null;return;}
    const hit=badges.find(b=>Math.hypot(b.x-x,b.y-y)<17*canvas.width/canvas.clientWidth)?.i??-1;
    const anchor=hit>=0?map.point([pins[hit].lng,pins[hit].lat]):null;
    drag={id:e.pointerId,x,y,hit,anchor,origin:{...view},moved:false};
  };
  canvas.onpointermove=e=>{
    if(!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId,pixel(e));
    if(pinch) {
      const pair=touchPair();
      zoom(pair.d/pinch.d,pair.x,pair.y,position(pinch.x,pinch.y));
      pinch=pair;return;
    }
    if(e.pointerId!==drag?.id) return;
    const [x,y]=pixel(e),dx=x-drag.x,dy=y-drag.y;
    if(!drag.moved && Math.hypot(dx,dy)<8) return;
    drag.moved=true;
    if(drag.hit>=0) {
      const [lng,lat]=map.ll({x:drag.anchor.x+dx/scale,z:drag.anchor.z+dy/scale});
      if(insideFlight({lng,lat})) {pins[drag.hit]={lng,lat};change();}
    } else {
      view.x=clamp(drag.origin.x-dx/scale,-420,420);
      view.z=clamp(drag.origin.z-dy/scale,-420,425);
      draw();
    }
  };
  canvas.onpointerup=e=>{
    if(e.pointerId!==drag?.id) return;
    if(!drag.moved&&browsing) sites.pick(...pixel(e),canvas.width/canvas.clientWidth);
    else if(!drag.moved && drag.hit<0) {
      const [lng,lat]=map.ll(position(...pixel(e)));add({lng,lat});
    }
    drag=null;
  };
  canvas.onlostpointercapture=e=>{fingers.delete(e.pointerId);pinch=drag=null;};
  panel.addEventListener('close',()=>{
    tiles.clear();fingers.clear();pinch=drag=null;request++;
    cancelAnimationFrame(railFrame);railFrame=0;railLast=0;
  });
  for(const b of styleButtons) b.onclick=()=>{
    $('surface').value=b.dataset.map;
    $('surface').dispatchEvent(new Event('change'));
    details();draw();
  };
  new ResizeObserver(()=>{if(view&&panel.open&&!$('atlas').hidden) render();}).observe(canvas);
  $('zoomIn').onclick=()=>zoom(1.7);
  $('zoomOut').onclick=()=>zoom(1/1.7);
  $('fit').onclick=fit;
  $('region').onclick=()=>{view={...home,zoom:minZoom};draw();};
  $('locate').onclick=()=>{view={...state.pilot,zoom:2};draw();};
  $('clear').onclick=()=>{pins=[];change();};
  $('reverse').onclick=()=>{pins.reverse();change();};
  $('launch').onclick=()=>{
    if(!draft) return;
    if(changed&&draft.id==='plan') {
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
    const term=normalName(q);
    const places=map.cities.filter(p=>normalName(p.name).includes(term)).map(p=>{
      const [lng,lat]=map.ll(p);
      return {lng,lat,name:p.name};
    });
    const extra=state.atlas.places.filter(p=>!p.landmark&&p.key.includes(term))
      .sort((a,b)=>Number(b.key===term)-Number(a.key===term)||distance(a,state.pilot)-distance(b,state.pilot));
    places.push(...extra.slice(0,6));
    const show=items=>{
      result.replaceChildren();
      for(const p of items.filter(insideFlight).slice(0,6)) {
        const button=document.createElement('button');
        button.textContent=`+ ${p.name} · ${Math.round(kmFromSochi(p))} км от Сочи`;
        button.onclick=()=>{add(p);result.replaceChildren();$('placeQuery').value='';fit();};
        result.append(button);
      }
      if(!result.children.length) result.textContent='Совпадений нет. Попробуйте другое название.';
    };
    if(places.length) {show(places);return;}
    try {
      const response=await fetch('/api/search?'+new URLSearchParams({q,limit:'6'}));
      const {results}=await response.json();
      if(request!==number) return;
      show(results);
    } catch {if(request===number) result.textContent='Поиск временно недоступен.';}
  };
  function show(place,atlas=false) {
    open('atlas','Карта полёта');
    railTime=state.railSeconds;railLast=railDraw=0;startRailPreview();
    request++;$('matches').replaceChildren();$('placeQuery').value='';
    draft=state.course;pins=[...draft.pins];changed=false;
    view={...state.pilot,zoom:3};
    browse(atlas);
    details();
    if(atlas) {
      if(place) sites.choose(place);
      return;
    }
    if(place) {view={...place,zoom:8};draw();}
    else if(state.auto||draft.focus) fit();
    else $('locate').click();
  }
  $('radar').onclick=$('editor').onclick=()=>show();
  return show;
}
