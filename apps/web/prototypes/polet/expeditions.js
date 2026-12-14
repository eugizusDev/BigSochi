import { circuit, dance, dive, goals, lowPass, scorePhoto, soar, trialRules } from './soaring.js';
import { freeFlight } from './routes.js';
import { metres, weatherAt } from './sochiAir.js';
import { awardDay, sochiDay } from './flight/daily.js';

// Keep the rules and feather thresholds from the flight engine, but choose
// terrain that makes each exercise possible in the local projection.
export const trials=[
  {id:'dance',title:'Фигуры над Сириусом',at:[39.946,43.383],heading:287,agl:.76,
    task:'Наберите 90 очков за минуту в радиусе 4 км от старта. Чередуйте фигуры (F).'},
  {id:'low',title:'Вдоль берега Дагомыса',at:[39.64,43.63],heading:307,agl:.21,
    task:'Продержитесь не выше 240 м над землёй 15, 30 или 50 секунд.'},
  {id:'dive',title:'Пике над Чёрным морем',at:[39.718,43.564],heading:218,agl:1.75,
    task:'Сбросьте не менее 600 м (S). Ниже 260 м наберите 60 м (W).'},
  {id:'soar',title:'На склонах Ачишхо',at:[40.127,43.705],heading:355,agl:.22,
    task:'Наберите 150 м на потоках без взмахов, фигур и ускорения. Ищите солнечные склоны.'},
  {id:'round',title:'Круг над «Фиштом»',at:[39.95588,43.3963],heading:90,agl:.235,
    place:'Стадион «Фишт»',task:'Держите Z или слегка сдвиньте палец влево. Облетите стадион за 120 с, в 250–2600 м от центра и не выше 500 м.'},
  {id:'photo',title:'Утро в порту',at:[39.701,43.5684],heading:41,agl:.16,
    place:'Морской вокзал',task:'Снимите Морской вокзал с расстояния до 1,5 км (P). Для трёх перьев: ясно, 08:00–11:00. Время и погода — в «Слоях».'},
];
const key='bigsochi:flight:exploration:1';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const featured=(day=sochiDay())=>trials[day%trials.length];

export function trialCourse(map,trial) {
  const [lng,lat]=trial.at;
  const focus=trial.place&&map.cities.find(p=>p.name===trial.place);
  const zone=trial.id==='round'?[trialRules.roundNearestM,trialRules.roundFarthestM]:[0,1500];
  return {...freeFlight(map,{lng,lat},trial.heading,trial.agl),trial,title:trial.title,focus,
    zone:focus?zone.map(m=>m/1000):null};
}

function progress(state) {
  const {kind,points,deepM,topM,lowestM,lowS,bestM}=state;
  if(kind==='dance') return `${points} очк.`;
  if(kind==='low') return `${Math.floor(lowS)} с`;
  if(kind==='dive') return deepM>0?'Выходите из пике · W':`${Math.round(topM-lowestM)} м`;
  return `Подъём: ${Math.floor(bestM)} м`;
}

function newRun(kind,h) {
  if(kind==='round') return {kind,lastDeg:null,sumDeg:0};
  if(kind==='dance') return {kind,points:0};
  if(kind==='low') return {kind,lowS:0,awayS:0};
  if(kind==='dive') return {kind,topM:h,lowestM:h,deepM:0,restS:0};
  return {kind,liftedM:0,bestM:0};
}

function step(state,map,input,dt) {
  const {course,pilot:p,trick,elapsed}=state;
  const data={here:metres(p),altitudeM:1000*(map.ground(p.x,p.z)+p.agl),
    overGroundM:p.agl*1000,climb:state.aero.climb,boost:input.boost,isInFigure:!!state.figure,
    perchedOn:null,liftMs:state.liftMs,figures:trick?[trick]:[]};
  const run=state.run??newRun(course.trial.id,data.altitudeM);
  if(run.kind==='dance') return dance(run,metres(course.start),data,elapsed);
  if(run.kind==='round') {
    const groundAt=({x,z})=>map.ground(x/1000,z/1000)*1000;
    return circuit(run,metres(course.focus),data,{groundAt},elapsed);
  }
  const rule=run.kind==='low'?lowPass:run.kind==='dive'?dive:soar;
  return rule(run,data,elapsed,dt);
}

function readLog() {
  try {
    const data=JSON.parse(localStorage.getItem(key));
    if(Array.isArray(data?.found)&&Array.isArray(data?.summits)&&Array.isArray(data?.awards)) return data;
  } catch { /* Storage is optional; flight remains available. */ }
  return {found:[],summits:[],awards:[]};
}

export function expeditions(map,notify) {
  const log=readLog();
  const found=new Set(log.found);
  const best=id=>log.awards.find(row=>row?.id===id)?.feathers??0;
  function save() {
    try {localStorage.setItem(key,JSON.stringify(log));}
    catch {notify('Журнал доступен только до закрытия страницы');}
  }
  function record(state) {
    const seat=state.perch;
    if(seat?.phase==='sitting'&&state.survey.size===12&&!log.summits.includes(seat.top.name)) {
      log.summits.push(seat.top.name);save();
    }
    if(state.mode!=='flying'||seat) return;
    const city=map.cities.find(p=>distance(p,state.pilot)<.82&&!found.has(p.name));
    if(!city) return;
    found.add(city.name);log.found.push(city.name);save();
    if(!state.course.trial&&!state.figure&&!state.auto) notify(`Новое место · ${city.name}`);
  }
  function finish(state,{feathers,words}) {
    const {id}=state.course.trial;
    state.feathers=feathers;
    state.result=`${words||'Попробуйте ещё раз'} · перья: ${feathers}/3`;
    const day=sochiDay(),daily=featured(day).id===id&&feathers>0;
    if(daily) {
      log.daily=awardDay(log.daily,day,feathers);
      state.result+=` · серия дней: ${log.daily.streak}`;
    }
    if(feathers>best(id)) {
      log.awards=log.awards.filter(row=>row?.id!==id);
      log.awards.push({id,feathers});
      save();
    } else if(daily) {
      save();
    }
    state.setMode('done');
  }
  function advance(state,input,dt) {
    if(!state.course.trial||state.course.trial.id==='photo'||state.perch) return;
    const result=step(state,map,input,dt);
    state.run=result.state;
    if(result.outcome) finish(state,result.outcome);
  }
  function photograph(state,{hour,weather,buildings,seesM}) {
    const {trial,focus,zone}=state.course;
    if(trial?.id!=='photo'||!['flying','paused'].includes(state.mode)) return;
    if(!buildings) {notify('Включите «Здания» в «Слоях», чтобы увидеть Морской вокзал.');return;}
    const rule={kind:'photo',placeId:trial.place,nearM:zone[1]*1000,weather:'clear',
      hours:{from:8,to:11,words:'утро'}};
    const result=scorePhoto({mission:{rule}},{hour,weather:weatherAt(weather),seesM},
      {places:new Map([[trial.place,focus]])});
    if(result) finish(state,result);
    else notify('Вокзал вне кадра или далеко. Подлетите ближе и нажмите «Фото».');
  }
  function describe(state) {
    if(state.result) return state.result;
    const {trial}=state.course;
    if(trial.id==='photo'&&state.mode!=='ready') {
      const gap=distance(state.pilot,state.course.focus);
      const hint=gap<=state.course.zone[1]?'Фото · P':'Подлетите на 1,5 км';
      return `До вокзала ${gap.toFixed(2)} км · ${hint} · ясно, 08:00–11:00`;
    }
    if(!state.run||state.elapsed<4) return trial.task;
    if(trial.id==='round') {
      const gap=distance(state.pilot,state.course.focus);
      const left=Math.max(0,Math.ceil(goals.round[0]-state.elapsed));
      const turn=Math.min(100,Math.round(Math.abs(state.run.sumDeg)/3.6));
      const hint=state.run.lastDeg!==null?`Круг: ${turn}%`:gap<.25?'Отлетите от стадиона':gap>2.6?'Вернитесь к стадиону':'Снизьтесь';
      return `${hint} · ${Math.round(gap*1000)} м до центра · осталось ${left} с`;
    }
    const target=goals[trial.id].join(' / ');
    const clock=trial.id==='dance'?` · ${Math.ceil(60-state.elapsed)} с`:'';
    return `${progress(state.run)}${clock} · цели: ${target}`;
  }
  function journal(host,show) {
    const append=(tag,text)=>{
      const el=document.createElement(tag);el.textContent=text;host.append(el);
    };
    append('h3',`Вылет дня · ${featured().title}`);
    append('p',dailyProgress());
    const feathers=trials.reduce((n,t)=>n+best(t.id),0);
    append('h3',`Испытания · перья: ${feathers}/${trials.length*3}`);
    for(const trial of trials) append('p',`${trial.title} · ${best(trial.id)}/3`);
    append('h3',`Открытые места · ${log.found.length}/${map.cities.length}`);
    if(!found.size) append('p','Пролетите в пределах 820 м от места на карте.');
    for(const place of map.cities.filter(p=>found.has(p.name))) {
      const b=document.createElement('button');
      b.textContent=`${place.name} · на карте`;
      b.onclick=()=>show(place);host.append(b);
    }
    append('h3','Панорамы с вершин');
    append('p',log.summits.join(' · ')||'Сядьте на вершину и осмотрите все 12 секторов.');
  }
  function dailyProgress() {
    const day=sochiDay(),today=log.daily?.day===day;
    const streak=log.daily?.day>=day-1?log.daily.streak:0;
    return `Сегодня: ${today?log.daily.feathers:0}/3 · серия дней: ${streak} · новое задание в 00:00 по Сочи`;
  }
  return {record,advance,photograph,journal,describe,best,found,dailyProgress};
}
