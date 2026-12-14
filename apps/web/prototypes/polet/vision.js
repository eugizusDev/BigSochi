import * as T from './three.webgpu.min.js';
import { sightMarks } from './soaring.js';
import { metres } from './sochiAir.js';
import { crosses } from './flight/guidance.js';

function distance(m) {
  const rounded=Math.round(m/10)*10;
  if(rounded<1000) return `${rounded} м`;
  const km=rounded<10000?Math.round(rounded/100)/10:Math.round(rounded/1000);
  return `${String(km).replace('.',',')} км`;
}

function markers(state,settings,local) {
  const {atlas,pilot}=state;
  const columns=settings.streams?state.columns.slice(0,5).map(c=>c.thermal):[];
  const places=atlas.nearby(pilot,15).map(p=>({id:p.id,name:p.name,...metres(p)}));
  const channels=new Map();
  if(settings.rivers) {
    for(const river of local) {
      if(river.points.some(p=>Math.abs(p.x/1000-pilot.x)<=5&&Math.abs(p.z/1000-pilot.z)<=5)) channels.set(river.name,river);
    }
    for(const p of atlas.channels?.(pilot,5)??[]) {
      if(channels.get(p.name)?.local) continue;
      if(!channels.has(p.name)) channels.set(p.name,{name:p.name,points:[]});
      channels.get(p.name).points.push(metres(p));
    }
  }
  const list=sightMarks(atlas,places,[...channels.values()],metres(pilot),pilot.heading*180/Math.PI,columns);
  return list.map(p=>({...p,x:p.x/1000,z:p.z/1000,label:p.name??distance(p.distanceM)}));
}

// Project every frame, but only re-query the geographical indices at 4 Hz.
// As the valley gets crowded keep the lights, suppress just their captions.
export function vision(host,map) {
  const overlay=document.createElement('div');
  overlay.id='vision';overlay.hidden=true;host.append(overlay);
  const local=map.rivers.map(r=>({local:true,name:r.name,points:r.points.map(metres)}));
  const measure=document.createElement('canvas').getContext('2d');
  const pool=[],pos=new T.Vector3();
  let last=-1,marks=[],infra=[],held=false;
  function node(index,kind,group,text) {
    if(index>=pool.length) {
      const el=document.createElement('div');
      el.append(document.createElement('span'));
      overlay.append(el);pool.push(el);
    }
    const el=pool[index],style=`landmark ${kind}`;
    if(el.className!==style) el.className=style;
    if(group&&el.dataset.group!==group) el.dataset.group=group;
    if(el.firstChild.textContent!==text) el.firstChild.textContent=text;
    el.hidden=false;
    return el;
  }
  return (camera,state,settings,w,h,line,boxes)=>{
    const {sight,atlas}=state;
    overlay.hidden=sight<=.01;
    if(overlay.hidden) {last=-1;return;}
    overlay.style.opacity=sight.toFixed(2);
    const ground=(x,z)=>map.ground(x,z)*settings.scale;
    const project=p=>pos.set(p.x,ground(p.x,p.z)+.035,p.z).project(camera);
    const onScreen=p=>{
      project(p);
      return pos.z>=0&&pos.z<=1&&Math.max(Math.abs(pos.x),Math.abs(pos.y))<1;
    };
    const inspect=state.controls.sight();
    if(state.skyClock-last>=.25||held!==inspect||last<0) {
      last=state.skyClock;held=inspect;
      marks=markers(state,settings,local);
      infra=inspect&&atlas.districts?atlas.districts.candidates(state,ground,onScreen):[];
    }
    const overlaps=(left,top,right,bottom)=>boxes.some(b=>left<b.right&&right>b.left&&top<b.bottom&&bottom>b.top);
    const blocked=(x,y,rx,ry)=>overlaps(x-rx,y-ry,x+rx,y+ry)||crosses(line,x,y,rx,ry);
    if(settings.bird) boxes.push({left:w*.36,right:w*.64,top:h*(state.perch?.4:.52),bottom:h*.8});
    const dots=new Set();
    let count=0;
    function place(p,service) {
      if(!onScreen(p)) return;
      const x=(pos.x*.5+.5)*w;
      let y=(.5-pos.y*.5)*h;
      const {label}=p,kind=service?'service':p.kind,river=kind==='river';
      if(service) {
        const depth=Math.hypot(p.x-state.pilot.x,p.z-state.pilot.z)+.45;
        y-=.017*h*camera.projectionMatrix.elements[5]/depth+26;
      }
      if(y<16||y>h-12||x<8||x>w-8) return;
      const cell=Math.floor(x/13)+2048*Math.floor(y/13);
      if(!service&&!river&&(dots.has(cell)||blocked(x,y,6,6))) return;
      measure.font=service||kind==='unfound'?'600 13px system-ui':'16px Georgia';
      const width=Math.min(w*.48,measure.measureText(label).width+ (service?34:6));
      const cy=service||river?y:y-1;
      const cx=service||river?x:x+14+width/2;
      const show=!!label&&cx>width/2+3&&cx<w-width/2-3&&!blocked(cx,cy,width/2+4,service?14:11);
      if(!show&&(river||service)) return;
      if(show) boxes.push({left:cx-width/2-3,right:cx+width/2+3,top:cy-12,bottom:cy+12});
      if(service) atlas.districts.notice(p);
      else if(!river) dots.add(cell);
      const el=node(count++,kind,p.group,label);
      el.firstChild.hidden=!show;
      el.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    }
    for(const p of infra) {
      place(p,true);
      if(count===8) break;
    }
    for(const p of marks) place(p,false);
    for(let i=count;i<pool.length;i++) pool[i].hidden=true;
  };
}
