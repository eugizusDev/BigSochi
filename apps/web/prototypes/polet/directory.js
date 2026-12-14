import { groups, normalName } from './exploration.js';

const $=id=>document.getElementById(id);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const format=n=>n.toLocaleString('ru');

// Keep the full planner available behind the survey. Browsing a village
// must not silently add a waypoint or change a draft from an article.
export function directory(state,focus,draw,route) {
  const {places,found,area,shade,offline}=state.atlas;
  const group=$('siteGroup'),status=$('siteStatus'),query=$('siteQuery'),list=$('siteList');
  const names=['Все категории',...groups];
  const totals=names.map((_,i)=>i?places.filter(p=>p.group===i-1).length:places.length);
  let matches=[],chosen,shown=0,markers=[];
  const known=p=>found.has(p.id);
  const inspected=p=>state.atlas.districts?.completed.has(p.id);
  function choose(p) {
    chosen=p;
    $('selectedSite').hidden=false;
    $('siteTitle').textContent=p.name;
    $('siteMeta').textContent=`${p.caption} · ${p.lat.toFixed(4)}° с. ш. · ${p.lng.toFixed(4)}° в. д.`;
    const report=state.atlas.districts?.report(p.id);
    $('siteReport').hidden=!report;
    $('siteReport').textContent=report??'';
    $('siteReport').scrollTop=0;
    $('siteRoute').textContent=distance(p,state.pilot)<.12?'Взлететь здесь':'Маршрут сюда';
    for(const b of list.querySelectorAll('button')) b.setAttribute('aria-pressed',String(b.dataset.site===p.id));
    focus(p);
  }
  function more() {
    const fragment=document.createDocumentFragment();
    for(const p of matches.slice(shown,shown+36)) {
      const b=document.createElement('button'),meta=document.createElement('small');
      b.dataset.site=p.id;b.classList.toggle('seen',known(p));
      b.setAttribute('aria-pressed',String(p===chosen));
      b.textContent=p.name;
      meta.textContent=`${p.caption} · ${distance(state.pilot,p).toFixed(1)} км · ${inspected(p)?'обследовано':known(p)?'открыто':'найти'}`;
      b.append(meta);b.onclick=()=>choose(p);
      fragment.append(b);shown++;
    }
    list.append(fragment);
    $('moreSites').hidden=shown>=matches.length;
  }
  function filter() {
    const search=normalName(query.value);
    const kind=Number(group.value);
    const rank=p=>p.key===search?0:p.key.startsWith(search)?1:2;
    matches=places.filter(p=>(!kind||p.group===kind-1)&&(!search||p.key.includes(search))&&
      (status.value==='surveyed'?inspected(p):status.value==='all'||known(p)===(status.value==='found')));
    const distances=new Map(matches.map(p=>[p,distance(p,state.pilot)]));
    matches.sort((a,b)=>rank(a)-rank(b)||distances.get(a)-distances.get(b));
    $('siteCount').textContent=matches.length?`${format(matches.length)} · по расстоянию от беркута`:'Мест не найдено. Измените поиск или фильтр.';
    chosen=null;shown=0;$('selectedSite').hidden=true;
    list.replaceChildren();list.scrollTop=0;more();draw();
  }
  function open() {
    const totalsFound=names.map((_,i)=>i?places.filter(p=>p.group===i-1&&known(p)).length:found.size);
    group.replaceChildren(...names.map((name,i)=>new Option(`${name} · ${format(totalsFound[i])}/${format(totals[i])}`,String(i))));
    status.value='all';query.value='';
    status.querySelector('option[value=surveyed]').hidden=!state.atlas.districts;
    $('surveyArea').textContent=`Исследовано ≈ ${format(area.count)} км²`;
    $('surveyTip').textContent=offline?'Региональный список недоступен. Показаны основные ориентиры.':
      'Светлые участки уже исследованы. Подлетите на 820 м, со зрением — на 1,8 км. Обследованные поселения — в журнале по районам.';
    filter();
  }
  function layer(ctx,frame,unit) {
    shade(ctx,frame);
    const {x,y,w,h}=frame;
    const cells=new Set();
    markers=[];
    function mark(p) {
      const px=x(p),py=y(p);
      if(px<0||py<0||px>w||py>h) return;
      const cell=Math.floor(px/(72*unit))+1024*Math.floor(py/(42*unit));
      if(cells.has(cell)) return;
      cells.add(cell);
      markers.push({place:p,id:p.id,name:p.name,x:p.x,z:p.z,px,py,selected:p===chosen});
    }
    if(chosen) mark(chosen);
    for(const p of matches) mark(p);
    return markers;
  }
  function pick(x,y,unit) {
    // The label pass suppresses crowded markers. Only painted symbols and
    // their visible captions are interactive, with priority for the caption.
    const hit=markers.find(m=>m.label&&Math.abs(m.label.x-x)<m.label.rx&&Math.abs(m.label.y-y)<m.label.ry)
      ??markers.find(m=>(m.selected||m.label)&&Math.hypot(m.px-x,m.py-y)<18*unit);
    if(hit) choose(hit.place);
  }
  query.oninput=group.onchange=status.onchange=filter;
  query.onkeydown=e=>{if(e.key==='Enter'&&matches.length) choose(matches[0]);};
  $('moreSites').onclick=more;
  $('siteRoute').onclick=()=>route(chosen);
  return {open,choose,layer,pick,found};
}
