import { spatialIndex, surveyed, surveySide } from './flight/fieldwork.js';
import { unproject } from './flight/range.js';
import { districtSurvey } from './survey.js';

const storageKey='bigsochi:flight:caucasus:1';
export const groups=['Населённые пункты','Достопримечательности','Инфраструктура'];
const categories=[
  {city:'город',town:'город или посёлок',village:'село',place:'населённый пункт'},
  {peak:'вершина',cave_entrance:'пещера',arch:'скальная арка',waterfall:'водопад',viewpoint:'смотровая',
    museum:'музей',attraction:'достопримечательность',castle:'замок',fort:'крепость',ruins:'руины',
    archaeological_site:'археология',monument:'памятник'},
  {station:'железнодорожная станция',halt:'платформа',lift:'канатная дорога',bus_station:'автостанция',
    ferry_terminal:'паромная переправа',hospital:'больница',terminal:'аэровокзал',marina:'яхтенный порт',
    shopping:'торговый центр',housing:'жилой комплекс'},
];
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const normalName=name=>name.trim().toLocaleLowerCase('ru').replaceAll('ё','е')
  .replace(/раз[.\s-]*два[.\s-]*три!?/g,'раздватри');
const sights=new Set(['Большой Ахун','Ачишхо','Каменный Столб','Фишт','Ахштырское ущелье','Орлиные скалы',
  'Озеро Рица','Эльбрус','Шхара','Ушба','Стадион «Фишт»','Ледовый дворец «Большой»',
  'Чаша Олимпийского огня','Башня на Ахуне','Роза Хутор']);
const services={'Морской вокзал':'ferry_terminal','Железнодорожный вокзал Сочи':'station','МореМолл':'shopping'};

export async function catalogue() {
  try {
    const r=await fetch('./atlas.json',{signal:AbortSignal.timeout(14000)});
    if(r.ok) {
      const rows=await r.json();
      if(Array.isArray(rows)) return rows;
    }
  } catch { /* The bundled flight landmarks also work without the regional index. */ }
  return [];
}

function index(map,rows) {
  const places=[];
  function add(id,kind,lng,lat,name) {
    const group=categories.findIndex(types=>Object.hasOwn(types,kind));
    if(group<0||typeof name!=='string'||!Number.isFinite(lng)||!Number.isFinite(lat)) return;
    const point=map.point([lng,lat,name]);
    if(map.inside(point)) places.push({...point,id,kind,group,lng,lat,caption:categories[group][kind],key:normalName(name)});
  }
  for(const row of rows) if(Array.isArray(row)) add(...row);
  const close=spatialIndex(places);
  for(const p of map.cities) {
    const kind=p.name.startsWith('ЖК «')?'housing':sights.has(p.name)?'attraction':services[p.name]??'place';
    const match=close(p,2).find(q=>q.key===normalName(p.name)&&q.group===(kind==='place'?0:kind==='attraction'?1:2));
    if(match) match.landmark=p.name;
    else {
      const {lng,lat}=unproject(p);
      add('site:'+p.name,kind,lng,lat,p.name);
      places.at(-1).landmark=p.name;
    }
  }
  return places;
}

function restore() {
  try {
    const data=JSON.parse(localStorage.getItem(storageKey));
    if(Array.isArray(data?.visits)&&typeof data.area==='string') return data;
  } catch { /* A missing record starts a new survey, not a new flight log. */ }
  return {visits:[],area:''};
}

export function exploration(map,rows,book,notify) {
  const places=index(map,rows),nearby=spatialIndex(places);
  const history=restore(),area=surveyed(history.area);
  const visited=new Set(history.visits);
  const found=new Set(places.filter(p=>visited.has(p.id)||book.found.has(p.landmark)).map(p=>p.id));
  let saved=area.count,previous=null,mask,revision=-1,changed=false,last=0;
  function save() {
    atlas.districts?.save();
    if(!changed&&area.count===saved) return;
    if(saved!==area.count) history.area=area.encode();
    if(changed) history.visits=[...visited];
    saved=area.count;changed=false;
    try {localStorage.setItem(storageKey,JSON.stringify(history));}
    catch {notify('Атлас доступен только до закрытия страницы');}
  }
  window.addEventListener('pagehide',save);
  document.addEventListener('visibilitychange',()=>{if(document.hidden) save();});
  function visit(site) {
    if(found.has(site.id)) return false;
    found.add(site.id);visited.add(site.id);changed=true;
    if(site.landmark) book.discover(site.landmark);
    return true;
  }
  function sample(state) {
    if(state.skyClock-last>=4) {save();last=state.skyClock;}
    const p=state.pilot,look=state.sight>.6;
    const summit=state.perch?.phase==='sitting'&&state.survey.size===12;
    const radius=summit?12:look?6:3;
    if(previous&&previous.radius===radius&&distance(p,previous)<.16) return;
    previous={x:p.x,z:p.z,radius};
    area.reveal(p,radius);
    if(summit) book.panorama(state.perch.top.name);
    for(const site of nearby(p,summit?3:look?1.8:.82)) {
      if(!visit(site)) continue;
      // Cluster nearby discoveries in busy towns. Keep the main landmark
      // readable even if several more places are crossed in the same frame.
      const recent=state.discovery;
      if(recent&&state.skyClock-recent.time<1.6) {
        recent.count++;
        if(site.landmark&&!recent.site.landmark) recent.site=site;
      } else state.discovery={site,count:1,time:state.skyClock};
    }
  }
  function shade(ctx,{x,y,scale}) {
    if(!mask) {
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=surveySide;
      mask=canvas.getContext('2d');
    }
    if(area.count!==revision) {
      const image=mask.createImageData(surveySide,surveySide);
      for(let i=0;i<image.data.length;i+=4) {
        image.data[i]=5;image.data[i+1]=24;image.data[i+2]=36;
      }
      area.paint(image.data);mask.putImageData(image,0,0);
      revision=area.count;
    }
    const edge={x:-surveySide/2,z:-surveySide/2};
    ctx.drawImage(mask.canvas,x(edge),y(edge),scale*surveySide,scale*surveySide);
  }
  function attach(data) {
    if(!data) return;
    atlas.districts=districtSurvey(atlas,data,history,()=>{changed=true;});
    const rivers=[];
    for(const [name,points] of data.rivers) for(const [lng,lat] of points) rivers.push(map.point([lng,lat,name]));
    atlas.channels=spatialIndex(rivers);
  }
  const atlas={places,found,area,sample,save,shade,nearby,visit,attach,offline:!rows.length};
  return atlas;
}
