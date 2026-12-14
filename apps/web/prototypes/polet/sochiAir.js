import {
  aeroStep, applyAero, applyLift, atmosphere, fly, glide, smoothGround, tuning,
  chooseFigure, combo, detectWave, figureStep, figures, finished, flyFigure, names,
  refusal, scoreFigure, tickCombo, wave, approach, approachPose, depart, landingSite,
  ledge, perchStep, settle, summits, turnOnPerch,
} from './soaring.js';
import { solarPosition } from './flight/sun.js';
import { kmFromSochi, localWeight, RANGE_KM, unproject } from './flight/range.js';
import { freeFloor } from './flight/clearance.js';

const deg=180/Math.PI;
export const metres=p=>({x:p.x*1000,z:p.z*1000});
const km=p=>({x:p.x/1000,z:p.z/1000});
const altitude=(map,p)=>1000*(map.ground(p.x,p.z)+p.agl);
const peaks=new Set(['Большой Ахун','Ачишхо','Каменный Столб','Фишт','Орлиные скалы','Эльбрус','Шхара','Ушба']);

// Sample bare convex ground on a world-locked lattice. In particular a city
// label, lake or moving tile edge should never be the source of a thermal.
function thermalsAround(p,heightAt,map) {
  const found=[];
  const cx=Math.round(p.x/760),cz=Math.round(p.z/760);
  for(let i=cx-5;i<=cx+5;i++) for(let j=cz-5;j<=cz+5;j++) {
    const x=i*760,z=j*760,site={x,z},groundM=heightAt(site);
    if(groundM<12||groundM>3150) continue;
    const cover=map.cover(x/1000,z/1000);
    if(!cover) continue;
    const h=(dx,dz)=>heightAt({x:x+dx,z:z+dz});
    const w=h(-145,0),e=h(145,0),n=h(0,-145),s=h(0,145);
    if(groundM<(w+e+n+s)/4+4) continue;
    const norm=Math.hypot(w-e,290,n-s);
    const normal={x:(w-e)/norm,y:290/norm,z:(n-s)/norm};
    found.push({x,z,groundM,normal,bareness:.98-cover.trees*.55});
  }
  return found;
}

export function createAir(map) {
  const heightAt=({x,z})=>map.ground(x/1000,z/1000)*1000;
  const isFineAt=({x,z})=>map.detailedAt(x/1000,z/1000);
  const sites=map.cities.filter(p=>peaks.has(p.name)).map(p=>({...metres(p),id:p.name,name:p.name}));
  let thermals=[],origin=null,fine=false,sun,weather;
  const air=atmosphere({heightAt,thermals:()=>thermals});
  function set({hour,weather:sky}) {
    sun=solarPosition(new Date(),hour).direction;
    weather=sky;
    air.update(sun,0,weather);
  }
  function sample(state) {
    const p=metres(state.pilot);
    if(!origin||Math.hypot(p.x-origin.x,p.z-origin.z)>630||fine!==isFineAt(p)) {
      origin=p;fine=isFineAt(p);
      thermals=thermalsAround(p,heightAt,map);
      air.update(sun,0,weather);
    }
    state.columns=air.nearest(p,6,4000);
    state.wind=air.wind();
    if(state.perch||state.figure||state.course.trial||!fine||state.pilot.agl>.8) {state.site=null;return;}
    const nearby=sites.filter(s=>Math.hypot(s.x-p.x,s.z-p.z)<950);
    const targets=summits(nearby,heightAt);
    const rock=ledge(p,{heightAt,isFineAt});
    // The coastal DSM includes small bumps on flat urban roofs and stadiums.
    if(rock&&rock.groundM>=65) targets.push(rock);
    const site=landingSite(p,altitude(map,state.pilot),targets);
    const spot=site&&km(site);
    state.site=spot&&map.inside(spot)&&map.obstacles.top(spot,spot,1,.018)===-Infinity?site:null;
  }
  return {set,sample,heightAt,liftAt:air.liftAt,obstacles:map.obstacles};
}

export function flightFloor(course,p) {
  return course.id==='free'&&!course.trial?freeFloor(localWeight(p.x,p.z)):tuning.clearanceM/1000;
}

export function flightDynamics() {
  return {aero:glide,liftMs:0,figure:null,side:1,combo,wave,perch:null,site:null,columns:[],
    trick:null,pace:1,survey:new Set(),smoothM:null};
}

export function perform(state,quickRoll,notify,strong=false) {
  if(state.mode!=='flying'||state.figure||state.perch) return;
  const p=state.pilot,input=state.controls.input();
  const {kind,side}=quickRoll?{kind:'roll',side:Math.sign(input.turn)||state.side}
    :chooseFigure(input,strong||input.boost,state.side,state.liftMs);
  const reason=refusal(kind,p.speed,p.agl*1000);
  if(reason) {
    const {leastMs,roomM}=figures[kind];
    notify(`${names[kind]} · нужно ${reason==='speed'?`${leastMs} м/с`:`${roomM} м над землёй`}`);
    return;
  }
  if(kmFromSochi(unproject(p))>RANGE_KM-1.5) {notify('Сначала развернитесь к Сочи');return;}
  if(state.auto&&figures[kind].turnDeg) state.autopilot(false);
  state.pace=1;
  state.figure={kind,side,t:0};
  notify(names[kind]);
}

function completeFigure(state,kind,notify) {
  state.combo=scoreFigure(state.combo,kind,state.pilot.agl<.25);
  const {lastPoints,points,figures:chain}=state.combo;
  state.trick={kind,points:lastPoints};
  if(state.course.id==='free'||!state.rolled) {
    state.score+=lastPoints;state.rolled=true;
  }
  notify(`${names[kind]} · +${lastPoints}${chain.length>1?` · серия ×${chain.length}: ${points}`:''}`);
}

// The imported integrator works in absolute metres. Rebase against the *same*
// DEM at each substep, so a newly faded-in tile cannot create a fake dive.
export function integrate(state,map,air,input,dt,notify) {
  const p=state.pilot,ground=1000*map.ground(p.x,p.z);
  const before={lngLat:map.ll(p),altitudeM:ground+p.agl*1000,headingDeg:p.heading*deg,
    speedMs:p.speed,bankDeg:p.bank*tuning.maxBankDeg};
  state.smoothM=smoothGround(state.smoothM??ground,ground,dt);
  state.floor=flightFloor(state.course,p);
  // The pinned integrator adds its fixed clearance to its floor input.
  // Offset just that input, never the DEM used by thermals, AGL or scoring.
  const deck=state.smoothM+state.floor*1000-tuning.clearanceM;
  const lift=air.liftAt(metres(p),before.altitudeM,ground);
  state.liftMs+=(lift-state.liftMs)*Math.min(1,dt*2);
  state.trick=null;
  state.combo=tickCombo(state.combo,dt,!!state.figure).dance;
  let next;
  if(state.figure) {
    const move=figureStep(state.figure,dt);
    next=flyFigure(before,move,dt,deck);
    state.figure=finished(move.figure)?null:move.figure;
    if(!state.figure) completeFigure(state,move.figure.kind,notify);
    state.aero=glide;state.wave=wave;
  } else {
    if(Math.abs(input.turn)>.2) state.side=Math.sign(input.turn);
    const stop=p.agl<=state.floor+.004&&input.climb<0;
    const aero=aeroStep(state.aero,stop?{...input,climb:0}:input,p.speed,dt);
    state.aero=aero.aero;
    next=applyAero(fly(before,aero.input,dt,deck),aero,dt,deck);
  }
  next=applyLift(next,state.liftMs,dt,deck);
  p.speed=next.speedMs;
  if(!state.auto&&!state.figure&&!state.trick) {
    const result=detectWave(state.wave,next.altitudeM,dt);
    state.wave=result.wave;
    if(result.isDone) completeFigure(state,'wave',notify);
  }
  return {next,before};
}

export function landOrLaunch(state,air,notify) {
  if(state.mode!=='flying'||state.figure||state.course.trial) return;
  const p=state.pilot;
  if(state.perch?.phase==='sitting') {
    state.perch=depart(state.perch);
    p.speed=tuning.cruiseMs;p.agl=.15;
    state.smoothM=null;
    notify('Взлёт');
    return;
  }
  if(state.perch) return;
  air.sample(state);
  if(!state.site) {notify('Подлетите ближе к вершине, на высоту до 500 м над ней');return;}
  state.autopilot(false);
  const top=state.site,here=metres(p);
  state.spline=approach({...here,y:air.heightAt(here)+p.agl*1000},p.heading*deg,{...top,y:top.groundM});
  state.perch=settle(top,p.heading*deg);
  state.survey.clear();state.aero=glide;state.liftMs=0;state.wave=wave;state.combo=combo;
  state.bodyDeg=state.perch.yawDeg;state.turning=false;
  p.bank=0;
  notify(`Посадка · ${top.name}`);
}

export function onPerch(state,air,input,dt,reduced,notify) {
  const p=state.pilot,prev=state.perch;
  const seat=perchStep(prev,dt,{x:-input.turn*480*dt,y:input.climb*480*dt});
  state.perch=seat;
  if(!seat||seat.phase==='leaving') return false;
  if(seat.phase==='settling') {
    const {at,headingDeg}=approachPose(state.spline,seat.t);
    const pos=km(at),ground=air.heightAt(at)/1000;
    const clearance=air.obstacles.top(p,pos,state.scale)+.009-ground*state.scale;
    Object.assign(p,pos,{heading:headingDeg/deg,agl:Math.max(0,at.y/1000-ground,clearance),
      speed:tuning.cruiseMs*Math.max(0,1-seat.t/3.2)});
    state.bodyDeg=headingDeg;
    seat.yawDeg=headingDeg;
    return true;
  }
  if(reduced&&!input.turn) seat.yawDeg=prev.yawDeg;
  Object.assign(p,km(seat.top),{heading:seat.yawDeg/deg,agl:0,speed:0});
  const body=turnOnPerch(state.bodyDeg,seat.yawDeg,state.turning,dt);
  state.bodyDeg=body.bodyDeg;state.turning=body.isTurning;
  if(state.survey.size<12) {
    state.survey.add(Math.floor(((seat.yawDeg%360+360)%360)/30));
    if(state.survey.size===12) notify(`Панорама открыта · ${seat.top.name}`);
  }
  return true;
}
