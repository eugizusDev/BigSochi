import { terrain } from './terrain.js';
import { landscape } from './landscape.js';
import { keyboard, stick, tuning, names, sightStep } from './soaring.js';
import { createAir, flightDynamics, integrate, landOrLaunch, onPerch, perform } from './sochiAir.js';
import { expeditions, featured, trials, trialCourse } from './expeditions.js';
import { postcards } from './postcard.js';
import { courseFrom, editor, freeFlight, layers, mini, plannerCourse, plannerLink, presets, share } from './routes.js';
import { SOCHI, solarPosition } from './flight/sun.js';
import { kmFromSochi, unproject, RANGE_KM } from './flight/range.js';
import { gateRadius } from './flight/guidance.js';
import { LOW_PASS, WING_MARGIN, safeHeight } from './flight/clearance.js';
import { gateError, guidance, navigatorAt, travelPace, travelSeconds } from './flight/navigation.js';
import { sochiHour } from './sky.js';
import { solarHour, weatherAt } from './flight/weather.js';
import { catalogue, exploration } from './exploration.js';
import { surveyData } from './survey.js';
import { compass, holdAction } from './instruments.js';
import { photoMode } from './photo.js';

const $ = id => document.getElementById(id);
const clamp = (x,a,b) => Math.min(b,Math.max(a,x));
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const angle = (a,b) => Math.atan2(b.x-a.x,a.z-b.z);
const diff = rad => Math.atan2(Math.sin(rad),Math.cos(rad));
const deg = 180/Math.PI;
const timer = sec => `${String(Math.floor(sec/60)).padStart(2,'0')}:${String(Math.floor(sec%60)).padStart(2,'0')}`;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const recordKey = id => `bigsochi:flight:3:${id}`;
const params=new URLSearchParams(location.search);
const measure=params.get('meter')==='1';
const constrained=matchMedia('(pointer:coarse)').matches||navigator.deviceMemory<=4||navigator.hardwareConcurrency<=2;
const quality=['high','low'].includes(params.get('tier'))?params.get('tier'):'auto';
const tier=quality==='auto'?(constrained?'low':'high'):quality;
const layerControls=[...layers,'route','trees','streams'];
const numberParam=(name,defaultValue)=>{
  const raw=params.get(name);
  return raw?.trim()&&Number.isFinite(Number(raw))?Number(raw):defaultValue;
};

function record(id) {
  try {
    const r=JSON.parse(localStorage.getItem(recordKey(id))||'{}');
    const c=r.checkpoint;
    const checkpoint=Number.isInteger(c?.index)&&c.index>0&&Number.isFinite(c.time)&&c.time>0&&
      Number.isFinite(c.score)&&c.score>=0?c:null;
    return {count:Number(r.count)||0,best:Number(r.best)||0,time:Number(r.time)||0,checkpoint};
  } catch {return {count:0,best:0,time:0};}
}

function updateLink(course) {
  const query=course.id==='plan'||course.id==='free'?share(course):new URLSearchParams({trip:course.id});
  for(const name of ['meter','wire','tier','backend']) if(params.has(name)) query.set(name,params.get(name));
  for(const name of ['camera','weather','surface','scale']) {
    const select=$(name);
    const initial=[...select.options].find(o=>o.defaultSelected)??select.options[0];
    const fallback=name==='weather'&&course.trial?'clear':initial.value;
    if(select.value!==fallback) query.set(name,select.value);
  }
  if(params.has('hour')||!$('cycle').checked||$('hour').value!==$('hour').defaultValue) query.set('hour',$('hour').value);
  if($('cycle').checked&&(query.has('hour')||course.trial)) query.set('cycle','1');
  const hidden=layerControls.filter(id=>!$(id).checked);
  if($('radar').hidden) hidden.push('radar');
  if(hidden.length) query.set('hide',hidden.join(','));
  if(location.search!=='?'+query) history.replaceState(null,'',location.pathname+'?'+query);
}

let noteTimeout;
function notify(text) {
  $('event').textContent=text;
  clearTimeout(noteTimeout);
  noteTimeout=setTimeout(()=>{$('event').textContent='';},2900);
}

function setupInput(game) {
  const held=new Set(),pad=$('view');
  const shortcuts=new Map([['KeyJ','journal'],['KeyM','editor'],['KeyP','photo'],['KeyR','roll'],['KeyF','figure'],
    ['KeyE','land'],['KeyV','changeView'],['Space','play'],['KeyT','follow'],['KeyN','toggleRadar'],['KeyG','warp']]);
  let origin=null,offset=stick(0,0,1);
  const joystick=$('stick'),control=$('flightStick'),thumb=control.querySelector('i');
  const release=()=>{
    origin=null;offset=stick(0,0,1);joystick.hidden=true;
    control.classList.remove('active');thumb.style.transform='';
  };
  // iOS WebViews may still scroll the document on a drag even when its
  // canvas uses touch-action. Dialogs retain their own scrolling and inputs.
  document.addEventListener('touchmove',e=>{
    if(!$('panel').open&&e.cancelable) e.preventDefault();
  },{passive:false});
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||$('panel').open||$('photoMode').open) return;
    if(e.code==='BracketLeft'||e.code==='BracketRight') {
      e.preventDefault();
      $('hour').value=(Number($('hour').value)+(e.code==='BracketRight'?.5:23.5))%24;
      $('hour').dispatchEvent(new Event('input'));
      $('hour').dispatchEvent(new Event('change'));
      return;
    }
    if(shortcuts.has(e.code)) {
      if(e.code==='Space' && e.target.matches('button:focus-visible')) return;
      e.preventDefault();
      if(!e.repeat) $(shortcuts.get(e.code)).click();
    } else if(['KeyW','KeyS','KeyA','KeyD','KeyZ','KeyX','KeyQ','ShiftLeft','ShiftRight'].includes(e.code)||e.code.startsWith('Arrow')) {
      e.preventDefault();held.add(e.code);
    }
  });
  window.addEventListener('keyup',e=>held.delete(e.code));
  pad.onpointerdown=e=>{
    if(origin||e.button!==0) return;
    pad.setPointerCapture(e.pointerId);
    origin={x:e.clientX,y:e.clientY,id:e.pointerId,pad};
    joystick.hidden=e.pointerType==='mouse'||game.mode!=='flying';
    joystick.style.transform=`translate(${origin.x}px,${origin.y}px)`;
    joystick.firstChild.style.transform='';
  };
  pad.onpointermove=e=>{
    if(origin?.id!==e.pointerId) return;
    const x=e.clientX-origin.x,y=e.clientY-origin.y;
    offset=stick(x,y,72);
    const radius=Math.max(1,Math.hypot(x,y)/72);
    joystick.firstChild.style.transform=`translate(${x/radius}px,${y/radius}px)`;
  };
  pad.onlostpointercapture=e=>{if(e.pointerId===origin?.id) release();};
  function steer(e) {
    if(origin?.id!==e.pointerId||origin.pad!==control) return;
    const x=e.clientX-origin.x,y=e.clientY-origin.y;
    offset=stick(x,y,origin.radius);
    const radius=Math.max(1,Math.hypot(x,y)/origin.radius);
    thumb.style.transform=`translate(${x/radius}px,${y/radius}px)`;
  }
  control.onpointerdown=e=>{
    if(origin||e.button!==0||game.mode!=='flying') return;
    const box=control.getBoundingClientRect();
    origin={x:box.left+box.width/2,y:box.top+box.height/2,id:e.pointerId,pad:control,radius:(box.width-40)/2};
    control.setPointerCapture(e.pointerId);
    control.classList.add('active');
    steer(e);
    e.preventDefault();
  };
  control.onpointermove=steer;
  control.onpointerup=control.onpointercancel=control.onlostpointercapture=e=>{
    if(e.pointerId===origin?.id) release();
  };
  control.oncontextmenu=e=>e.preventDefault();
  // The four directions are real buttons for keyboard and switch/screen-reader
  // users, not only a canvas gesture. Hold Enter or Space; a synthetic click
  // performs a short movement. Touch dragging keeps the analogue Yaraltay input.
  let pulse;
  for(const arrow of control.querySelectorAll('[data-steer]')) {
    const vector={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]}[arrow.dataset.steer];
    const press=()=>{
      if(game.mode!=='flying'||origin) return;
      clearTimeout(pulse);
      offset=stick(...vector,1);
      thumb.style.transform=`translate(${vector[0]*22}px,${vector[1]*22}px)`;
      control.classList.add('active');
    };
    arrow.addEventListener('keydown',e=>{
      if(!['Enter',' '].includes(e.key)) return;
      e.preventDefault();e.stopPropagation();
      if(!e.repeat) press();
    });
    arrow.addEventListener('keyup',e=>{
      if(!['Enter',' '].includes(e.key)) return;
      e.preventDefault();e.stopPropagation();release();
    });
    arrow.addEventListener('blur',()=>{if(!origin) release();});
    arrow.addEventListener('click',e=>{
      if(e.detail||game.mode!=='flying') return;
      press();pulse=setTimeout(release,400);
    });
  }
  const button=id=>holdAction($(id),()=>held.add(id),()=>held.delete(id));
  let figureTimer;
  const figure=$('figure');
  const trigger=holdAction(figure,()=>{
    figure.classList.add('held');
    figureTimer=setTimeout(()=>{
      figureTimer=null;
      perform(game,false,notify,true);
    },320);
  },tap=>{
    figure.classList.remove('held');
    if(tap&&figureTimer) perform(game,false,notify);
    clearTimeout(figureTimer);figureTimer=null;
  });
  const resets=[button('boost'),button('sight'),trigger];
  const clear=()=>{clearTimeout(pulse);held.clear();release();resets.forEach(reset=>reset());};
  $('toggleRadar').onclick=()=>{
    $('radar').hidden=!$('radar').hidden;
    $('toggleRadar').setAttribute('aria-pressed',String(!$('radar').hidden));
    updateLink(game.course);
    game.dirty=true;
  };
  window.addEventListener('blur',()=>{clear();if(game.mode==='flying') game.setMode('paused');});
  const boost=()=>held.has('boost')||keyboard(held).boost;
  return {
    clear,boost,sight:()=>held.has('KeyQ')||held.has('sight'),
    input:()=>{
      const keys=keyboard(held);
      const trim=(+held.has('KeyX')-held.has('KeyZ'))*.255;
      return {turn:clamp((keys.turn||trim)+offset.turn,-1,1),climb:clamp(keys.climb+offset.climb,-1,1),boost:boost()};
    },
  };
}

function capture(state,precise) {
  const {course}=state;
  state.score+=precise?150:100;
  state.index++;state.rolled=false;
  const complete=state.index===course.stops.length;
  if(course.id!=='plan') {
    const r=record(course.id);
    r.count=Math.max(r.count,state.index);
    r.checkpoint=complete?null:{index:state.index,score:state.score,time:state.elapsed};
    if(complete) {
      r.best=Math.max(state.score,r.best);
      r.time=r.time?Math.min(r.time,state.elapsed):state.elapsed;
    }
    try {localStorage.setItem(recordKey(course.id),JSON.stringify(r));}
    catch {notify('Журнал недоступен в этом браузере');}
  }
  if(complete) {
    state.setMode('done');state.autopilot(false);notify(`Финиш · ${state.score} очков`);
  } else {
    if(state.auto) state.autopilot(true);
    notify(precise?'Точный проход · +150':'Маяк пройден · +100');
  }
  state.dirty=true;
}

function steer(state,map,{next}) {
  const {pilot:p,course,scale}=state;
  const pos=map.point(next.lngLat);
  if(!map.inside(pos)) {
    p.heading=angle(p,state.home);p.bank=0;
    state.figure=null;state.pace=1;
    notify(`Предел ${RANGE_KM} км · курс на Сочи`);
    return;
  }
  const ground=map.ground(pos.x,pos.z);
  const requested=next.altitudeM/1000-ground;
  const agl=Math.max(requested,safeHeight(p,pos,map.ground,map.obstacles,scale,state.floor));
  const goal=state.goal();
  let error=null;
  if(goal) {
    const center=map.ground(goal.x,goal.z)*scale+course.height;
    error=gateError(p,pos,map.ground(p.x,p.z)*scale+p.agl-center,ground*scale+agl-center,goal);
  }
  p.x=pos.x;p.z=pos.z;p.heading=next.headingDeg/deg;p.bank=next.bankDeg/tuning.maxBankDeg;
  p.agl=agl;
  if(error===null) return;
  const radius=gateRadius(course.height);
  if(error<=radius) capture(state,error<=radius*.5);
  else if(distance(p,goal)<1) {
    state.misses++;
    notify(state.auto?'Повторный заход':'Мимо кольца · T — повторный заход');
  }
}

function advance(state,map,air,dt,manual) {
  const {pilot:p,course}=state;
  state.motionTime+=dt;
  if(state.perch&&onPerch(state,air,manual,dt,reduced,notify)) {
    if(state.perch.phase==='sitting') state.atlas.sample(state);
    return;
  }
  state.elapsed+=dt;
  state.atlas.sample(state);
  const input=state.auto&&!state.figure
    ?guidance(p,course.path,state.goal(),state.nav,map.ground,course.height,state.liftMs,manual.boost):manual;
  steer(state,map,integrate(state,map,air,input,dt,notify));
  state.book.advance(state,input,dt);
}

// Time compression runs the same physics and swept gate tests, even on a
// slow frame. Ease in and out on both sides of each ring: snapping straight
// to x32 on a hit can advance the camera by a whole turn in one frame.
function simulate(state,dt) {
  const manual=state.controls.input();
  state.sight=sightStep(state.sight,state.controls.sight(),dt,reduced);
  state.atlas.districts?.step(state,dt);
  if(manual.turn||manual.climb) {
    if(state.auto&&!state.figure) {
      state.autopilot(false);
      notify('Свободный полёт · T — вернуться на маршрут');
    } else if(state.pace!==1) {
      state.pace=1;
      state.dirty=true;
      notify('Обычный темп · ×1');
    }
  }
  while(dt>0&&state.mode==='flying') {
    const goal=state.goal(),last=state.course.stops[state.index-1];
    const near=last?distance(state.pilot,last):Infinity;
    const pace=goal?travelPace(state.pace,Math.min(near,distance(state.pilot,goal))):state.pace;
    const step=Math.min(.025,dt*pace);
    state.advance(step,manual);
    dt-=step/pace;
    if(dt<1e-8) break;
  }
}

function createFlight(map,air,rows) {
  const state={mode:'ready',dirty:true,auto:true,skyClock:0,home:map.point([SOCHI.lonDeg,SOCHI.latDeg]),book:expeditions(map,notify)};
  state.atlas=exploration(map,rows,state.book,notify);
  const controls=setupInput(state);
  const goal=()=>state.course.stops[state.index];
  function autopilot(enabled) {
    if(enabled&&(!goal()||state.perch||state.figure&&!state.auto)) return;
    if(enabled) {
      const start=state.course.stops[state.index-1]?.pathIndex??0;
      state.nav=navigatorAt(state.course.path,start,goal(),state.pilot);
    } else state.pace=1;
    state.auto=enabled;state.dirty=true;
    $('follow').setAttribute('aria-pressed',String(enabled));
  }
  function setMode(mode) {
    // Flush the fraction of a lighting tick before freezing the sky. Otherwise
    // changing a layer on pause applies a different time from the visible one.
    if(state.mode==='flying'&&mode!=='flying') state.tickSky(0);
    state.mode=mode;document.body.dataset.state=mode;
    state.dirty=true;controls.clear();
    $('play').textContent={ready:'Начать полёт',flying:'Пауза',paused:'Продолжить',done:'Ещё раз'}[mode];
    $('play').title=$('play').textContent+' · Пробел';
    $('share').textContent=state.feathers?'Бросить вызов':'Поделиться';
    $('aim').disabled=mode==='done';
    $('warp').disabled=mode==='done'||!!state.course.trial;
    $('follow').disabled=mode==='done'||state.course.id==='free';
    $('sight').disabled=$('roll').disabled=$('boost').disabled=$('figure').disabled=$('land').disabled=mode!=='flying';
    if(mode!=='flying') {state.sight=0;state.atlas.save();}
  }
  function reset(course,checkpoint=null) {
    const free=course.id==='free';
    const index=checkpoint?.index??0,previous=course.stops[index-1];
    const start=previous??course.start;
    const look=course.path.find(p=>p.at>start.at+Math.min(course.length*.04,.32))??course.path.at(-1);
    const heading=free?course.heading/deg:angle(start,look);
    const pilot={...start,agl:course.height,speed:tuning.cruiseMs,heading,bank:0};
    Object.assign(state,flightDynamics(),{course,pilot,index,elapsed:checkpoint?.time??0,motionTime:0,score:checkpoint?.score??0,rolled:false,
      misses:0,auto:true,run:null,result:null,feathers:0,discovery:null});
    setMode('ready');autopilot(!free);
    document.body.classList.toggle('trial',!!course.trial);
    document.body.classList.toggle('free',free&&!course.trial);
    $('aim').textContent=course.focus?'К цели':free?'К Сочи':'К маяку';
    $('follow').hidden=$('track').hidden=free;
    $('warp').hidden=!!course.trial;
    plannerLink($('planner'),course);
    updateLink(course);
  }
  $('play').onclick=()=>{
    if(state.mode==='done') reset(state.course);
    setMode(state.mode==='flying'?'paused':'flying');
  };
  $('reset').onclick=()=>reset(state.course);
  $('aim').onclick=()=>{
    if(state.perch||state.figure) return;
    autopilot(false);state.pilot.heading=angle(state.pilot,goal()??state.course.focus??state.home);state.pilot.bank=0;
  };
  $('follow').onclick=()=>autopilot(!state.auto);
  $('warp').onclick=()=>{
    if(state.perch||state.figure||state.course.trial) return;
    state.pace=state.pace===1?8:state.pace===8?32:1;
    state.dirty=true;
    notify(state.pace===1?'Обычный темп · ×1':`Перемотка ×${state.pace} · манёвр вернёт ×1`);
  };
  $('roll').onclick=()=>perform(state,true,notify);
  $('figure').onclick=e=>{if(!e.detail) perform(state,false,notify);};
  $('land').onclick=()=>landOrLaunch(state,air,notify);
  $('changeView').onclick=()=>{
    const view=$('camera');
    view.selectedIndex=(view.selectedIndex+1)%view.options.length;
    view.dispatchEvent(new Event('change'));
    notify(view.selectedOptions[0].textContent);
  };
  function updateHUD() {
    air.sample(state);
    display(state,map);
  }
  Object.assign(state,{reset,setMode,goal,autopilot,controls,updateHUD,advance:(dt,input)=>advance(state,map,air,dt,input)});
  return state;
}

function mission(state) {
  const {course,index,pilot,mode}=state;
  const goal=state.goal(),ready=mode==='ready';
  const intro=ready&&course.id!=='free';
  $('title').hidden=!intro;
  $('destination').hidden=intro;
  if(state.perch) {
    const {phase,top}=state.perch;
    $('chapter').textContent=phase==='sitting'?`Осмотр · ${state.survey.size}/12`:phase==='settling'?'Посадка':'Взлёт';
    $('destination').textContent=top.name;
    $('readout').textContent=`${Math.round(top.groundM)} м над морем · смотрите по сторонам`;
    return;
  }
  if(course.trial) {
    const challenge=course.beat?`Вызов друга · перья: ${course.beat}/3`
      :course.trial===featured()?'Вылет дня · ручной полёт':'Испытание · ручной полёт';
    $('chapter').textContent=mode==='done'?'Результат':mode==='paused'?'Пауза':challenge;
    $('destination').textContent=course.title;
    $('readout').textContent=state.book.describe(state);
    return;
  }
  if(course.id==='free') {
    const {lat,lng}=unproject(pilot);
    $('chapter').textContent=ready?'Крылья Сочи':mode==='paused'?'Пауза':state.figure?names[state.figure.kind]
      :state.aero.stoop>.1?'Пике':state.controls.boost()?'Ускорение':state.liftMs>3?'Парение':'Кавказ и Чёрное море';
    $('destination').textContent=course.title;
    $('readout').textContent=`${lat.toFixed(4)}° с. ш. · ${lng.toFixed(4)}° в. д.`;
    return;
  }
  const delta=goal ? diff(angle(pilot,goal)-pilot.heading)*deg : 0;
  const turn=Math.abs(delta)<5?'прямо':`${Math.round(Math.abs(delta))}° ${delta>0?'вправо':'влево'}`;
  const detail=mode==='paused'?'Пауза':!state.auto?turn:state.nav.returning?'Повторный заход':'';
  const progressText=`${index}/${course.stops.length} · ${state.score} очков`;
  $('chapter').textContent=ready?`${course.regional?'Кавказ и Чёрное море':'Большой Сочи'}  /  ${course.title}`
    :mode==='flying'?progressText:`${course.title} · ${progressText}`;
  if(!intro) $('destination').textContent=mode==='done'?'Маршрут пройден':goal.name;
  $('readout').textContent=ready?`${(course.distanceM/1000).toFixed(1)} км · ${course.stops.length} маяк${['','а','а','а'][course.stops.length-1]??'ов'} · ≈ ${timer(Math.round(travelSeconds(course,state.pace)))} при ×${state.pace}`
    : goal?`${distance(pilot,goal).toFixed(2)} км${detail?' · '+detail:''}`:`Ваш результат: ${state.score} очков за ${timer(state.elapsed)}`;
  const progress=mode==='done'?1:state.auto?course.path[state.nav.cursor].at/course.length:index/course.stops.length;
  $('travelled').style.width=`${100*progress}%`;
}

function display(state,map) {
  const {pilot,mode}=state;
  document.body.classList.toggle('perched',!!state.perch);
  mission(state);
  compass($('compass'),state);
  state.atlas.districts?.readout(state,$('scan'));
  const radius=kmFromSochi(unproject(pilot));
  $('radius').hidden=!!state.course.trial||radius<40&&state.auto;
  $('radius').textContent=`${radius.toFixed(1)} км от Сочи · радиус ${RANGE_KM} км`;
  const find=state.discovery;
  $('discovery').textContent=find&&!state.course.trial&&state.skyClock-find.time<3
    ?`В атласе · ${find.count>1?`+${find.count} · `:''}${find.site.name}`:'';
  $('height').textContent=`${Math.round(pilot.agl*1000)} м`;
  $('speed').textContent=`${Math.round(pilot.speed*3.6)} км/ч`;
  $('lift').textContent=state.liftMs>1?`Поток +${state.liftMs.toFixed(1)} м/с`:`${Math.round(pilot.speed)} м/с`;
  $('warp').textContent=`≫ ×${state.pace}`;
  $('warp').setAttribute('aria-pressed',String(state.pace!==1));
  $('warp').disabled=mode==='done'||!!state.perch||!!state.figure||!!state.course.trial;
  const sitting=state.perch?.phase==='sitting';
  $('land').hidden=mode!=='flying'||!(state.perch||state.site)||!!state.course.trial;
  $('land').textContent=sitting?'Взлететь':state.perch?'…':'Сесть';
  $('land').disabled=mode!=='flying'||!!state.perch&&!sitting;
  $('roll').disabled=$('figure').disabled=$('boost').disabled=mode!=='flying'||!!state.perch;
  $('aim').disabled=mode==='done'||!!state.perch||!!state.figure;
  $('follow').disabled=mode==='done'||!!state.perch||state.course.id==='free';
  $('heading').textContent=`${(Math.round(pilot.heading*deg)%360+360)%360}°`;
  $('clock').textContent=timer(state.elapsed);
  $('boost').setAttribute('aria-pressed',String(state.controls.boost()&&mode==='flying'));
  $('sight').setAttribute('aria-pressed',String(state.controls.sight()));
  if(!$('radar').hidden) mini(map,state);
}

function panels(state,map,all) {
  const panel=$('panel');
  let resume=false;
  function open(id,title) {
    if(!panel.open) resume=state.mode==='flying';
    if(state.mode==='flying') state.setMode('paused');
    $('dialog-title').textContent=title;
    for(const key of ['routes','log','atlas','sky','guide','postcard']) $(key).hidden=key!==id;
    if(!panel.open) panel.showModal();
    panel.scrollTop=0;
  }
  panel.onclose=()=>{if(resume&&state.mode==='paused')state.setMode('flying');};
  $('close').onclick=()=>panel.close();
  postcards(state,open);
  $('help').onclick=()=>open('guide','Как летать');
  $('settings').onclick=()=>{
    $('quality').value=quality;
    $('saveSky').textContent='Вернуться в полёт';
    open('sky','Небо, камера и слои');
  };
  $('quality').onchange=()=>{
    $('saveSky').textContent=$('quality').value===quality?'Вернуться в полёт':'Сменить качество и начать заново';
  };
  $('saveSky').onclick=()=>{
    const next=$('quality').value;
    if(next===quality) {panel.close();return;}
    // The texture rings, forest strategy and render attachments are sized at
    // startup. Reopen this same course and restore the chosen presentation.
    const url=new URL(location.href);
    if(next==='auto') url.searchParams.delete('tier');
    else url.searchParams.set('tier',next);
    url.searchParams.set('hour',$('hour').value);
    if($('cycle').checked) url.searchParams.set('cycle','1');
    location.replace(url);
  };
  function continueButton(course) {
    const c=record(course.id).checkpoint;
    if(!c||!course.stops[c.index]) return [];
    const b=document.createElement('button');
    b.className='resume';
    b.textContent=`Продолжить · ${course.stops[c.index-1].name} → ${course.stops[c.index].name}`;
    b.onclick=()=>{state.reset(course,c);state.setMode('flying');panel.close();};
    return [b];
  }
  $('missions').onclick=()=>{
    const free=document.createElement('button');
    free.textContent='Свободный полёт';
    const hint=document.createElement('small');
    hint.textContent='Без маяков с текущей позиции · до 400 км от Сочи';
    free.append(hint);
    free.classList.toggle('active',state.course.id==='free'&&!state.course.trial);
    free.onclick=()=>{
      const {pilot}=state;
      state.reset(freeFlight(map,unproject(pilot),pilot.heading*deg,Math.max(LOW_PASS,pilot.agl)));
      panel.close();
    };
    const today=featured();
    const trialButton=(trial,daily=false)=>{
      const b=document.createElement('button'),note=document.createElement('small');
      b.textContent=daily?`Вылет дня · ${trial.title}`:`${trial.title} · ${state.book.best(trial.id)}/3`;
      b.classList.toggle('daily',daily);
      b.classList.toggle('active',state.course.trial===trial);
      note.textContent=daily?state.book.dailyProgress():trial.task;b.append(note);
      b.onclick=()=>{
        state.reset(trialCourse(map,trial));
        $('hour').value=trial.id==='photo'?9:13;
        $('weather').value='clear';
        if(trial.id==='photo') $('buildings').checked=true;
        $('hour').dispatchEvent(new Event('input'));
        updateLink(state.course);
        panel.close();
      };
      return b;
    };
    const heading=document.createElement('h3');
    heading.textContent='Испытания · ручной полёт';
    $('routes').replaceChildren(trialButton(today,true),free,...all.flatMap(course=>{
      const b=document.createElement('button');
      b.classList.toggle('active',state.course===course);
      b.textContent=course.title;
      const hint=document.createElement('small');
      hint.textContent=`${(course.distanceM/1000).toFixed(1)} км · ${course.stops.map(s=>s.name).join(' → ')}`;
      b.append(hint);
      b.onclick=()=>{state.reset(course);panel.close();};
      return [b,...continueButton(course)];
    }),heading,...trials.filter(t=>t!==today).map(t=>trialButton(t)));
    open('routes','Выберите вылет');
  };
  const show=editor(map,state,all,panel,open);
  $('journal').onclick=()=>{
    $('log').replaceChildren();
    const atlas=document.createElement('button');
    atlas.className='directory';
    atlas.textContent=`Атлас Кавказа · ${state.atlas.found.size} из ${state.atlas.places.length} · ≈ ${state.atlas.area.count} км²`;
    atlas.onclick=()=>show(null,true);
    $('log').append(atlas);
    state.atlas.districts?.journal($('log'),show);
    state.book.journal($('log'),show);
    for(const course of all.filter(c=>c.id!=='plan')) {
      const r=record(course.id);
      const title=document.createElement('h3');
      title.textContent=`${course.title} · ${r.count}/${course.stops.length}`;
      const p=document.createElement('p');
      p.textContent=course.stops.slice(0,r.count).map(s=>s.name).join(' · ')||'Нет открытых маяков';
      const info=document.createElement('small');
      info.textContent=r.best?`Рекорд: ${r.best} очков. Лучшее время: ${timer(r.time)}`:'';
      $('log').append(title,p,info,...continueButton(course));
    }
    open('log','Журнал полётов');
  };
}

function animate(world,state,map) {
  state.frame=()=>{
    world.draw(state,reduced,true);
    state.dirty=true;
    return world.renderer.domElement;
  };
  photoMode(state,world,reduced);
  let last=0,hud=0,since=0,frames=0,fps=0;
  window.addEventListener('resize',()=>{state.dirty=true;});
  world.renderer.onDeviceLost=()=>{
    world.renderer.setAnimationLoop(null);
    $('readout').textContent='Связь с GPU потеряна. Обновите страницу для нового полёта.';
    for(const b of document.querySelectorAll('button')) b.disabled=true;
  };
  world.renderer.setAnimationLoop(time=>{
    const dt=Math.max(0,Math.min(.25,(time-last)/1000));
    last=time;
    if(state.mode!=='flying'&&!state.dirty&&!world.dirty) return;
    if(state.mode==='flying') {
      world.adaptResolution(dt);
      state.tickSky(dt);
      simulate(state,dt);
    }
    if(state.dirty||time-hud>120) {state.updateHUD();hud=time;}
    world.draw(state,reduced,$('photoMode').open,dt,false);state.dirty=false;
    if(measure) {
      frames++;
      if(time-since>1000) {fps=Math.round(frames*1000/(time-since));since=time;frames=0;}
      const {pilot}=state;
      const stats=world.stats();
      const top=map.obstacles.top(pilot,pilot,state.scale,WING_MARGIN),ground=map.ground(pilot.x,pilot.z);
      window.flightLab={...stats,fps,...unproject(pilot),ground,agl:pilot.agl,scale:state.scale,
        roofMarginM:Number.isFinite(top)?1000*(ground*state.scale+pilot.agl-top):null,
        heading:pilot.heading*deg,speed:pilot.speed,stoop:state.aero.stoop,bank:pilot.bank,lift:state.liftMs,
        perch:state.perch?.phase,site:state.site?.name,figure:state.figure?.kind,score:state.score,auto:state.auto,
        trial:state.course.trial?.id,run:state.run,view:$('camera').value,columns:state.columns.length,
        survey:state.survey.size,elapsed:state.elapsed,sight:state.sight,found:state.book.found.size,
        ...state.atlas.districts?.stats(),
        pace:state.pace,misses:state.misses,returning:state.auto&&state.nav.returning,
        hour:state.hour,weather:state.weather,
        area:state.atlas.area.count,visited:state.atlas.found.size,sites:state.atlas.places.length,
        radius:kmFromSochi(unproject(pilot)),mode:state.mode,beacons:state.index,trip:state.course.id,
        control:state.controls.input()};
      $('meter').textContent=`${stats.backend} · ${fps} fps · ${stats.resident} тайлов · ${stats.patches} участков`;
    }
  });
}

async function boot() {
  const directory=catalogue(),survey=surveyData();
  const map=await terrain(tier),air=createAir(map);
  const config={tier,wire:params.get('wire')==='1',forceWebGL:params.get('backend')==='webgl'};
  const [world,custom]=await Promise.all([landscape($('view'),map,config),plannerCourse(map,notify)]);
  const all=presets.map(([id,title,points])=>courseFrom(map,points.map(([lng,lat,name])=>({lng,lat,name})),id,title));
  if(custom) all.unshift(custom);
  const state=createFlight(map,air,await directory);
  survey.then(data=>{state.atlas.attach(data);state.dirty=true;});
  const trip=params.get('trip');
  let initial=custom??all.find(c=>c.id===trip)??all[0];
  const trial=trials.find(t=>t.id===params.get('trial'));
  if(!custom&&trial) {
    initial=trialCourse(map,trial);
    const beat=numberParam('beat',0);
    if([1,2,3].includes(beat)) initial.beat=beat;
  }
  else if(!custom&&(trip==='free'||params.has('at'))) {
    const pair=params.get('at')?.split(',').map(Number)??[];
    const point=pair.length===2?map.point(pair):state.home;
    if(map.inside(point)) initial=freeFlight(map,unproject(point),numberParam('heading',0)%360,clamp(numberParam('agl',.65),LOW_PASS,6.5));
    else notify('Выберите старт в пределах 400 км от Сочи.');
  }
  // Like Yaraltay, open in daylight on a night visit. "Now" always restores
  // actual Sochi time; explicit hours, including midnight, take precedence.
  const now=sochiHour();
  $('hour').defaultValue=solarPosition(new Date(),now).elevationDeg<0?13:now;
  $('hour').value=numberParam('hour',initial.trial?.id==='photo'?9:$('hour').defaultValue);
  $('cycle').checked=params.has('cycle')?params.get('cycle')==='1':!params.has('hour')&&!initial.trial;
  if(initial.trial) $('weather').value='clear';
  for(const id of ['scale','weather','camera']) {
    if([...$(id).options].some(o=>o.value===params.get(id))) $(id).value=params.get(id);
  }
  $('radar').hidden=params.get('hide')?.split(',').includes('radar')??false;
  $('toggleRadar').setAttribute('aria-pressed',String(!$('radar').hidden));
  state.reset(initial);
  panels(state,map,all);
  $('play').disabled=$('reset').disabled=false;
  $('backend').textContent=`${world.backend} · ${tier==='high'?'Высокое качество':'Экономный режим'}`;
  let skyTime=0,frontTime=0,lastSky=0,startHour=Number($('hour').value);
  state.railSeconds=startHour*3600;
  let trainMinute=-1;
  function trainClock() {
    const minute=Math.floor(((state.railSeconds/60)%1440+1440)%1440);
    if(minute!==trainMinute) {
      trainMinute=minute;
      $('railClock').textContent=timer(minute);
    }
  }
  const labels=new Map([...$('weather').options].map(o=>[o.value,o.textContent]));
  function sky() {
    state.hour=solarHour(startHour,skyTime);
    state.weather=weatherAt($('weather').value,frontTime);
    const clock=timer(Math.floor(state.hour*60));
    $('time').textContent=$('localTime').textContent=clock;
    $('settings').title=`${labels.get(state.weather.preset)} · Время, погода и слои`;
    $('conditions').textContent=`${clock} · ${labels.get(state.weather.preset)}`;
    if($('cycle').checked) $('hour').value=state.hour;
    const sample={hour:state.hour,weather:state.weather};
    air.set(sample);
    return sample;
  }
  state.tickSky=dt=>{
    state.skyClock+=dt;
    state.railSeconds+=dt;
    trainClock();
    if(!$('cycle').checked&&$('weather').value!=='auto') return;
    if($('cycle').checked) skyTime+=dt;
    if($('weather').value==='auto') frontTime+=dt;
    lastSky+=dt;
    if(dt&&lastSky<.25) return;
    lastSky=0;
    world.relight(sky());
  };
  function configure(event) {
    if(event?.target===$('hour')) {
      $('cycle').checked=false;
      skyTime=0;startHour=Number($('hour').value);
      state.railSeconds=startHour*3600;
      trainClock();
    }
    if(event?.target===$('weather')) frontTime=0;
    const options={...sky(),scale:Number($('scale').value),
      camera:$('camera').value,bird:$('camera').value!=='eye',surface:$('surface').value};
    state.scale=options.scale;
    for(const name of layerControls) options[name]=$(name).checked;
    world.configure(options);
    plannerLink($('planner'),state.course);
    if(event?.type!=='input') updateLink(state.course);
    state.dirty=true;
  }
  $('hour').oninput=configure;
  $('hour').onchange=()=>updateLink(state.course);
  $('now').onclick=()=>{$('hour').value=sochiHour();configure({target:$('hour')});};
  for(const name of ['weather','cycle','scale','camera','surface',...layerControls]) $(name).onchange=configure;
  trainClock();configure();animate(world,state,map);
}
boot().catch(error=>{
  $('readout').textContent='Не удалось загрузить рельеф. Проверьте подключение и поддержку WebGPU или WebGL 2.';
  console.error(error);
});
