import { observation, overSettlement, spatialIndex, visibleFrom } from './flight/fieldwork.js';
import { project } from './flight/range.js';

const services=[
  ['school','Школа','care'],['kinder','Детский сад','care'],['clinic','Медпункт или больница','care'],
  ['pharmacy','Аптека','care'],['post','Почта','trade'],['shop','Магазин','trade'],
  ['fuel','Заправка','trade'],['bank','Банк или банкомат','trade'],['townhall','Администрация','common'],
  ['culture','Культура','common'],['sport','Спортивный объект','common'],['memorial','Памятник','common'],
  ['temple','Храм','common'],['sawmill','Пилорама','work'],['apiary','Пасека','work'],
  ['building','Стройка','work'],['roadworks','Дорожные работы','work'],
];
const types=new Map(services.map(([kind,title,group])=>[kind,{title,group,
  words:title.toLowerCase().split(' ').filter(w=>w.length>=4)}]));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const element=(tag,text)=>{
  const el=document.createElement(tag);el.textContent=text;return el;
};

export async function surveyData() {
  try {
    const r=await fetch('./survey.bin',{priority:'low',signal:AbortSignal.timeout(20000)});
    if(r.ok) {
      const body=r.body.pipeThrough(new DecompressionStream('deflate'));
      const data=await new Response(body).json();
      if(Array.isArray(data.villages)&&Array.isArray(data.districts)&&Array.isArray(data.rivers)) return data;
    }
  } catch { /* The main atlas works independently of this optional layer. */ }
  return null;
}

function description(site,short=false) {
  const counts=new Map();
  for(const p of site.points) counts.set(p.kind,(counts.get(p.kind)??0)+1);
  const list=[],missing=[];
  for(const [i,[kind,title]] of services.entries()) {
    const n=counts.get(kind);
    if(n) list.push(`${title.toLowerCase()}${n>1?` (${n})`:''}`);
    else if(i<6) missing.push(title.toLowerCase());
  }
  if(!list.length) return 'На карте нет отметок об услугах. Возможно, их ещё не нанесли.';
  if(short) return `На карте: ${list.slice(0,3).join(', ')}${list.length>3?' и др.':'.'} Подробнее в журнале.`;
  return `На карте: ${list.join(', ')}.`+(missing.length?` Не отмечены: ${missing.join(', ')}.`:'');
}

function prepare(places,data) {
  const byId=new Map(places.map(p=>[p.id,p]));
  const districts=data.districts.map(name=>({name,sites:[],size:0}));
  const sites=[],points=[];
  for(const [id,index,radius,rows] of data.villages) {
    const place=byId.get(id),district=districts[index];
    if(!district||!place) continue;
    const site={...place,district,radius:radius/1000,points:[]};
    for(const [key,kind,dx,dy,name] of rows) {
      const type=types.get(kind);
      if(!type) continue;
      const position=project(place.lng+dx/1e5,place.lat+dy/1e5);
      const label=name&&!type.words.some(w=>name.toLowerCase().includes(w))?`${type.title} · ${name}`:name||type.title;
      const p={...position,id:key,kind,group:type.group,label:label.length>48?label.slice(0,47)+'…':label};
      site.points.push(p);points.push(p);
    }
    district.size+=site.points.length;
    district.sites.push(site);sites.push(site);
  }
  return {sites,districts,neighbours:spatialIndex(sites),infrastructure:spatialIndex(points)};
}

// Keep a distinct ledger: passing within 820 m of a village is a visit.
// Inspecting its services requires spending actual, uncompressed time there.
export function districtSurvey(atlas,data,history,changed) {
  const {sites,districts,neighbours,infrastructure}=prepare(atlas.places,data);
  const byId=new Map(sites.map(s=>[s.id,s]));
  const completed=new Set(Array.isArray(history.surveyed)?history.surveyed:[]);
  const noticed=new Set(Array.isArray(history.noticed)?history.noticed:[]);
  const observe=observation();
  let pilot,site,progress=0,card,expires=0,hint=0,hinted=false,dirty=false;
  function notice(point) {
    if(noticed.has(point.id)) return;
    noticed.add(point.id);dirty=true;
  }
  function save() {
    if(!dirty) return;
    history.surveyed=[...completed];history.noticed=[...noticed];
    dirty=false;changed();
  }
  function step(state,dt) {
    const p=state.pilot,held=state.controls.sight();
    if(pilot!==p) {
      pilot=p;card=null;hint=0;observe(undefined,false,0);
    }
    const next=overSettlement(p,neighbours(p,4.6));
    if(next!==site) hint=0;
    site=next;
    const result=observe(site?.id,held,dt);
    progress=result.progress;
    hint=site&&!held?hint+dt:0;
    if(site&&result.completed&&!completed.has(site.id)) {
      completed.add(site.id);dirty=true;
      for(const point of site.points) notice(point);
      atlas.visit(site);
      card={name:`Обследовано · ${site.name}`,text:description(site,true)};
      expires=state.skyClock+5;
      atlas.save();
    } else if(!hinted&&!completed.size&&!state.course.trial&&hint>=2.5) {
      hinted=true;
      card={name:site.name,text:'Удерживайте Q или «Зрение» 1,2 с, чтобы обследовать поселение.'};
      expires=state.skyClock+4;
    }
  }
  function readout(state,host) {
    const looking=state.controls.sight()&&site&&!completed.has(site.id);
    const report=state.skyClock<expires&&card;
    host.hidden=state.mode!=='flying'||!!state.course.trial||!looking&&!report;
    if(host.hidden) return;
    if(looking) {
      const bar=host.querySelector('progress')??document.createElement('progress');
      bar.value=progress;
      bar.setAttribute('aria-label','Осмотр поселения');
      if(!bar.parentNode||host.firstChild.textContent!==site.name) host.replaceChildren(element('strong',site.name),bar);
    } else if(host.firstChild?.textContent!==report.name||host.lastChild?.textContent!==report.text) {
      host.replaceChildren(element('strong',report.name),element('span',report.text));
    }
  }
  function candidates(state,ground,onScreen) {
    const p=state.pilot,eye={...p,y:ground(p.x,p.z)+p.agl+.15};
    // At city density all 60 nearest objects can be directly below or behind
    // the camera. Spend the terrain ray budget only on things in the frame.
    return infrastructure(p,3.5).filter(onScreen).sort((a,b)=>distance(a,p)-distance(b,p)).slice(0,60)
      .filter(q=>visibleFrom(eye,{...q,y:ground(q.x,q.z)+.028},ground));
  }
  function report(id) {
    const town=byId.get(id);
    if(!town) return;
    return `${town.district.name} · `+(completed.has(id)?`Обследовано. ${description(town)}`:'Для осмотра удерживайте «Зрение» над поселением.');
  }
  function journal(host,show) {
    const group=element('details','');
    group.id='districts';
    const results=districts.map(d=>{
      const done=d.sites.filter(s=>completed.has(s.id));
      const seen=d.sites.reduce((n,s)=>n+s.points.filter(p=>noticed.has(p.id)).length,0);
      return {...d,done,seen};
    }).sort((a,b)=>b.done.length-a.done.length||b.seen-a.seen||a.name.localeCompare(b.name,'ru'));
    const count=results.reduce((n,r)=>n+r.done.length,0);
    group.append(element('summary',`Атлас районов · ${count} из ${sites.length} поселений`),
      element('p','Удерживайте Q или «Зрение» над поселением 1,2 с. Указаны объекты поблизости по данным OpenStreetMap. Карта может быть неполной.'));
    for(const {name,sites,done,seen,size} of results) {
      const row=element('details',''),title=element('summary',name);
      title.append(element('small',`Обследовано ${done.length} из ${sites.length} · замечено ${seen} из ${size}`));
      row.append(title);
      for(const site of done) {
        const button=element('button',`${site.name} · на карте`);
        button.onclick=()=>show(site,true);
        row.append(button,element('p',description(site)));
      }
      if(!done.length) row.append(element('p',sites.slice(0,8).map(s=>s.name).join(', ')+(sites.length>8?'…':'')));
      group.append(row);
    }
    host.append(group);
  }
  return {step,save,readout,candidates,notice,journal,report,completed,
    stats:()=>({settlement:site?.name,progress,surveyed:completed.size,noticed:noticed.size,settlements:sites.length})};
}
