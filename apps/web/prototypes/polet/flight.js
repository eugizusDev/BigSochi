import { terrain } from './terrain.js';
import { landscape } from './landscape.js';
import { atmosphere, fly, keyboard, stick, tuning } from './soaring.js';
import { courseFrom, editor, layers, mini, plannerCourse, presets, share } from './routes.js';

const $ = id => document.getElementById(id);
const clamp = (x,a,b) => Math.min(b,Math.max(a,x));
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const angle = (a,b) => Math.atan2(b.x-a.x,a.z-b.z);
const diff = rad => Math.atan2(Math.sin(rad),Math.cos(rad));
const deg = 180/Math.PI;
const timer = sec => `${String(Math.floor(sec/60)).padStart(2,'0')}:${String(Math.floor(sec%60)).padStart(2,'0')}`;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const recordKey = id => `bigsochi:flight:3:${id}`;

function record(id) {
  try {
    const r=JSON.parse(localStorage.getItem(recordKey(id))||'{}');
    return {count:Number(r.count)||0,best:Number(r.best)||0,time:Number(r.time)||0};
  } catch {return {count:0,best:0,time:0};}
}

let noteTimeout;
function notify(text) {
  $('event').textContent=text;
  clearTimeout(noteTimeout);
  noteTimeout=setTimeout(()=>{$('event').textContent='';},2900);
}

function setupInput(game) {
  const held=new Set(),pad=$('view');
  const shortcuts=new Map([['KeyJ','journal'],['KeyM','editor'],['KeyP','photo'],['KeyR','roll'],['Space','play'],['KeyT','follow']]);
  let origin=null,offset=stick(0,0,1);
  const release=()=>{origin=null;offset=stick(0,0,1);};
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||$('panel').open) return;
    if(shortcuts.has(e.code)) {
      if(e.code==='Space' && e.target.matches('button:focus-visible')) return;
      e.preventDefault();
      if(!e.repeat) $(shortcuts.get(e.code)).click();
    } else if(['KeyW','KeyS','KeyA','KeyD','ShiftLeft','ShiftRight'].includes(e.code)||e.code.startsWith('Arrow')) {
      e.preventDefault();held.add(e.code);
    }
  });
  window.addEventListener('keyup',e=>held.delete(e.code));
  pad.onpointerdown=e=>{
    if(origin) return;
    pad.setPointerCapture(e.pointerId);
    origin={x:e.clientX,y:e.clientY,id:e.pointerId};
  };
  pad.onpointermove=e=>{
    if(origin?.id===e.pointerId) offset=stick(e.clientX-origin.x,e.clientY-origin.y,79);
  };
  pad.onlostpointercapture=release;
  $('boost').onpointerdown=e=>{e.currentTarget.setPointerCapture(e.pointerId);held.add('boost');};
  $('boost').onlostpointercapture=()=>held.delete('boost');
  window.addEventListener('blur',()=>{if(game.mode==='flying') game.setMode('paused');});
  const boost=()=>held.has('boost')||keyboard(held).boost;
  return {
    clear:()=>{held.clear();release();},boost,
    input:()=>{
      const keys=keyboard(held);
      return {turn:clamp(keys.turn+offset.turn,-1,1),climb:clamp(keys.climb+offset.climb,-1,1),boost:boost()};
    },
  };
}

function createAir(map) {
  const metres=p=>({x:p.x*1000,z:p.z*1000});
  const heightAt=({x,z})=>map.ground(x/1000,z/1000)*1000;
  const thermals=map.cities.map(metres).map(p=>({...p,groundM:heightAt(p),normal:{x:0,y:1,z:0},bareness:.9}));
  const air=atmosphere({heightAt,thermals:()=>thermals});
  return {
    set({hour,weather}) {
      const high=hour==='day';
      const cover={clear:.08,mist:.65,fog:1}[weather];
      air.update({x:-.4,y:high?.86:hour==='night'?-.6:.34,z:.32},0,
        {cover,rain:weather==='fog'?.85:0,windX:4,windZ:-7});
    },
    lift(pilot) {
      const at=metres(pilot),base=heightAt(at);
      return air.liftAt(at,base+pilot.agl*1000,base);
    },
  };
}

function capture(state) {
  const {course,pilot}=state;
  const precise=Math.abs(pilot.agl-course.height)<course.height*.34;
  state.score+=precise?150:100;
  state.index++;state.rolled=false;
  const complete=state.index===course.stops.length;
  if(course.id!=='plan') {
    const r=record(course.id);
    r.count=Math.max(r.count,state.index);
    if(complete) {
      r.best=Math.max(state.score,r.best);
      r.time=r.time?Math.min(r.time,state.elapsed):state.elapsed;
    }
    try {localStorage.setItem(recordKey(course.id),JSON.stringify(r));}
    catch {notify('Журнал недоступен в этом браузере');}
  }
  if(complete) {
    state.setMode('done');state.autopilot(false);notify(`Финиш · ${state.score} очков`);
  } else notify(precise?'Точный проход · +150':'Маяк пройден · +100');
  state.dirty=true;
}

// Consume every crossed vertex, including several stops within a single frame.
function track(state,step,dt) {
  const {pilot,course}=state;
  while(step>0 && state.track<course.path.length && state.mode==='flying') {
    const target=course.path[state.track], d=distance(pilot,target);
    const ratio=d>0?Math.min(1,step/d):1;
    pilot.x+=(target.x-pilot.x)*ratio;pilot.z+=(target.z-pilot.z)*ratio;
    if(step<d) break;
    step-=d;
    while(state.goal() && state.goal().pathIndex<=state.track) capture(state);
    state.track++;
  }
  const path=course.path;
  let j=Math.min(path.length-1,state.track);
  const look=clamp(course.length*.018,.032,1.3);
  while(j<path.length-1 && path[j].at<path[state.track].at+look) j++;
  const aim=distance(pilot,path[j])<.001?0:diff(angle(pilot,path[j])-pilot.heading);
  const smooth=1-Math.exp(-dt*(course.air?4.7:3.3));
  pilot.heading+=clamp(aim*smooth,-dt*2,dt*2);
  pilot.bank+=(clamp(aim*1.7,-.72,.72)-pilot.bank)*smooth;
}

function advance(state,map,air,dt) {
  const {pilot:p,course}=state;
  const input=state.controls.input();
  state.elapsed+=dt;
  if(p.roll) {p.roll+=dt*1.1;if(p.roll>=1)p.roll=0;}
  if(input.turn && state.auto) {state.autopilot(false);notify('Свободный полёт · T — вернуться на маршрут');}
  const lift=air.lift(p);
  state.lift=lift>3;
  const ground=map.ground(p.x,p.z)*1000;
  const old=map.ll(p);
  const next=fly({lngLat:old,altitudeM:ground+p.agl*1000,headingDeg:p.heading*deg,
    speedMs:p.speed,bankDeg:p.bank*tuning.maxBankDeg},input,dt,ground);
  p.speed=next.speedMs;
  p.agl=clamp((next.altitudeM-ground+lift*dt)*.001,.18,4.2);
  if(state.auto) {
    if(!input.climb) p.agl+=(course.height-p.agl)*(1-Math.exp(-dt*1.5));
    track(state,dt*course.length/course.seconds*(p.speed/tuning.cruiseMs),dt);
    return;
  }
  // Keep the original turn radius at low speeds. Compress longer transfers
  // across the 112 km region in proportion to the size of the selected course.
  const pace=clamp(course.length/11,1,4.5);
  const pos=map.point(next.lngLat.map((v,i)=>old[i]+(v-old[i])*pace));
  if(!map.inside(pos)) {
    p.heading=angle(p,state.goal());p.bank=0;
    state.setMode('paused');notify('Граница карты · курс на маяк');
    return;
  }
  p.x=pos.x;p.z=pos.z;p.heading=next.headingDeg/deg;p.bank=next.bankDeg/tuning.maxBankDeg;
  if(distance(p,state.goal())<clamp(course.length*.012,.025,.42)) capture(state);
}

function createFlight(map,air) {
  const state={mode:'ready',dirty:true,auto:true};
  const controls=setupInput(state);
  const goal=()=>state.course.stops[state.index];
  function autopilot(enabled) {
    if(enabled && !state.auto && goal()) {
      const limit=goal().pathIndex;
      let candidate=limit;
      const start=state.course.stops[state.index-1]?.pathIndex??0;
      for(let j=start;j<limit;j++) {
        const path=state.course.path;
        if(distance(path[j],state.pilot)<distance(path[candidate],state.pilot)) candidate=j;
      }
      state.track=candidate;
    }
    state.auto=enabled;state.dirty=true;
    $('follow').setAttribute('aria-pressed',String(enabled));
  }
  function setMode(mode) {
    state.mode=mode;document.body.dataset.state=mode;
    state.dirty=true;controls.clear();
    $('play').textContent={ready:'Начать полёт',flying:'Пауза',paused:'Продолжить',done:'Ещё раз'}[mode];
    $('aim').disabled=$('follow').disabled=mode==='done';
    $('roll').disabled=$('boost').disabled=mode!=='flying';
  }
  function reset(course) {
    const look=course.path.find(p=>p.at>Math.min(course.length*.04,.32))??course.path.at(-1);
    const pilot={...course.start,agl:course.height,speed:tuning.cruiseMs,heading:angle(course.start,look),bank:0,roll:0};
    Object.assign(state,{course,pilot,index:0,elapsed:0,score:0,rolled:false,track:1,lift:false,auto:true});
    setMode('ready');autopilot(true);
    $('planner').href='/plan?'+share(course);
    history.replaceState(null,'',course.id==='plan'?'?'+share(course):`?trip=${course.id}`);
  }
  $('play').onclick=()=>{
    if(state.mode==='done') reset(state.course);
    setMode(state.mode==='flying'?'paused':'flying');
  };
  $('reset').onclick=()=>reset(state.course);
  $('aim').onclick=()=>{autopilot(false);state.pilot.heading=angle(state.pilot,goal());state.pilot.bank=0;};
  $('follow').onclick=()=>autopilot(!state.auto);
  $('roll').onclick=()=>{
    if(state.mode!=='flying'||state.pilot.roll) return;
    state.pilot.roll=.001;
    if(!state.rolled){state.score+=10;state.rolled=true;notify('Бочка · +10');}
  };
  Object.assign(state,{reset,setMode,goal,autopilot,controls,advance:dt=>advance(state,map,air,dt)});
  return state;
}

function display(state,map) {
  const {course,index,pilot,mode}=state;
  const goal=state.goal(),ready=mode==='ready';
  const delta=goal ? diff(angle(pilot,goal)-pilot.heading)*deg : 0;
  const turn=Math.abs(delta)<5?'прямо':`${Math.round(Math.abs(delta))}° ${delta>0?'вправо':'влево'}`;
  const detail=state.controls.boost()?'Ускорение':state.lift?'Восходящий поток':state.auto?'Автопилот':turn;
  $('chapter').textContent=ready?`Большой Сочи  /  ${course.title}`:`${course.title} · ${index}/${course.stops.length} · ${state.score} очков`;
  $('destination').textContent=ready?'':mode==='done'?'Маршрут пройден':goal.name;
  $('readout').textContent=ready?`${(course.distanceM/1000).toFixed(1).replace('.',',')} км · ${course.stops.length} маяк${['','а','а','а'][course.stops.length-1]??'ов'} · ${timer(Math.round(course.seconds))}`
    : goal?`${distance(pilot,goal).toFixed(2).replace('.',',')} км · ${mode==='paused'?'Пауза':detail}`:`Ваш результат: ${state.score} очков за ${timer(state.elapsed)}`;
  $('height').textContent=`${Math.round(pilot.agl*1000)} м`;
  $('heading').textContent=`${(Math.round(pilot.heading*deg)%360+360)%360}°`;
  $('clock').textContent=timer(state.elapsed);
  $('boost').setAttribute('aria-pressed',String(state.controls.boost()&&mode==='flying'));
  const progress=mode==='done'?1:state.auto?(course.path[state.track-1]?.at??0)/course.length:index/course.stops.length;
  $('travelled').style.width=`${100*progress}%`;
  mini(map,state);
}

function panels(state,map,all) {
  const panel=$('panel');
  let resume=false;
  function open(id,title) {
    resume=state.mode==='flying';
    if(resume) state.setMode('paused');
    $('dialog-title').textContent=title;
    for(const key of ['routes','log','atlas','sky','guide']) $(key).hidden=key!==id;
    panel.showModal();panel.scrollTop=0;
  }
  panel.onclose=()=>{if(resume&&state.mode==='paused')state.setMode('flying');};
  $('close').onclick=$('saveSky').onclick=()=>panel.close();
  $('help').onclick=()=>open('guide','Как летать');
  $('settings').onclick=()=>open('sky','Небо, камера и слои');
  $('missions').onclick=()=>{
    $('routes').replaceChildren(...all.map(course=>{
      const b=document.createElement('button');
      b.classList.toggle('active',state.course===course);
      b.textContent=course.title;
      const hint=document.createElement('small');
      hint.textContent=`${(course.distanceM/1000).toFixed(1).replace('.',',')} км · ${course.stops.map(s=>s.name).join(' → ')}`;
      b.append(hint);
      b.onclick=()=>{state.reset(course);panel.close();};
      return b;
    }));
    open('routes','Выберите вылет');
  };
  $('journal').onclick=()=>{
    $('log').replaceChildren();
    for(const course of all.filter(c=>c.id!=='plan')) {
      const r=record(course.id);
      const title=document.createElement('h3');
      title.textContent=`${course.title} · ${r.count}/${course.stops.length}`;
      const p=document.createElement('p');
      p.textContent=course.stops.slice(0,r.count).map(s=>s.name).join(' · ')||'Нет открытых маяков';
      const info=document.createElement('small');
      info.textContent=r.best?`Рекорд: ${r.best} очков. Лучшее время: ${timer(r.time)}`:'';
      $('log').append(title,p,info);
    }
    open('log','Журнал полётов');
  };
  editor(map,state,all,panel,open);
}

function animate(world,state,map) {
  $('photo').onclick=()=>{
    world.draw(state,reduced,true);
    const link=document.createElement('a');
    link.download=`sochi-${Date.now()}.jpg`;
    link.href=world.renderer.domElement.toDataURL('image/jpeg',.94);
    link.click();state.dirty=true;
  };
  let last=0,hud=0;
  window.addEventListener('resize',()=>{state.dirty=true;});
  world.renderer.domElement.addEventListener('webglcontextlost',()=>{
    world.renderer.setAnimationLoop(null);
    $('readout').textContent='Связь с GPU потеряна. Обновите страницу для нового полёта.';
    for(const b of document.querySelectorAll('button')) b.disabled=true;
  });
  world.renderer.setAnimationLoop(time=>{
    const dt=Math.max(0,Math.min(.25,(time-last)/1000));
    last=time;
    if(state.mode!=='flying'&&!state.dirty) return;
    if(state.mode==='flying') {
      world.adaptResolution(dt);
      const steps=Math.ceil(dt/.025);
      for(let i=0;i<steps&&state.mode==='flying';i++) state.advance(dt/steps);
    }
    if(state.dirty||time-hud>120) {display(state,map);hud=time;}
    world.draw(state,reduced);state.dirty=false;
  });
}

async function boot() {
  const map=await terrain(),air=createAir(map);
  const [world,custom]=await Promise.all([landscape($('view'),map),plannerCourse(map,notify)]);
  const all=presets.map(([id,title,points])=>courseFrom(map,points.map(([lng,lat,name])=>({lng,lat,name})),id,title));
  if(custom) all.unshift(custom);
  const state=createFlight(map,air);
  const trip=new URLSearchParams(location.search).get('trip');
  state.reset(custom??all.find(c=>c.id===trip)??all[0]);
  panels(state,map,all);
  $('play').disabled=$('reset').disabled=false;
  function configure() {
    const options={hour:$('hour').value,weather:$('weather').value,scale:Number($('scale').value),
      bird:$('camera').value==='bird',surface:$('surface').value};
    for(const name of [...layers,'route']) options[name]=$(name).checked;
    world.configure(options);air.set(options);
    $('planner').href='/plan?'+share(state.course);
    if(state.course.id==='plan') history.replaceState(null,'','?'+share(state.course));
    state.dirty=true;
  }
  for(const name of ['hour','weather','scale','camera','surface',...layers,'route']) $(name).onchange=configure;
  configure();animate(world,state,map);
}
boot().catch(error=>{
  $('readout').textContent='Не удалось загрузить рельеф. Проверьте подключение и поддержку WebGL 2.';
  console.error(error);
});
