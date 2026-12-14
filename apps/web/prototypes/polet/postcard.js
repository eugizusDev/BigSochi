import { invitation } from './flight/daily.js';
import { unproject } from './flight/range.js';
import { LOW_PASS } from './flight/clearance.js';

const $=id=>document.getElementById(id);

function invite(state) {
  const {course,pilot,feathers}=state;
  const url=invitation(new URL(location.href),Number($('hour').value),feathers);
  url.searchParams.delete('cycle');
  if(!course.trial||state.weather.preset!=='clear') url.searchParams.set('weather',state.weather.preset);
  if(course.id==='free'&&!course.trial) {
    // Share this viewpoint rather than the location where the free flight began.
    const {lng,lat}=unproject(pilot);
    url.searchParams.set('at',`${lng},${lat}`);
    url.searchParams.set('heading',String(pilot.heading*180/Math.PI));
    url.searchParams.set('agl',String(Math.max(LOW_PASS,pilot.agl)));
  }
  const title='Крылья Сочи · '+course.title;
  const result=state.result||`${state.index} из ${course.stops.length} маяков · ${state.score} очков`;
  const text=state.mode==='done'?`${title}. ${result}. Повторишь мой полёт?`
    :course.trial?`${title}. Попробуй заработать три пера!`:`${title}. Посмотри на Кавказ с высоты полёта беркута.`;
  return {title,text,url:url.href};
}

// Keep the JPEG local. A separate button in the preview gives the native
// share sheet a fresh user gesture after the GPU and JPEG encoder finish.
export function postcards(state,open) {
  const panel=$('panel'),preview=$('preview'),download=$('download'),send=$('send');
  const status=$('sent'),address=$('address');
  let objectURL,request=0;
  panel.addEventListener('close',()=>{
    request++;
    if(objectURL) URL.revokeObjectURL(objectURL);
    objectURL=null;preview.removeAttribute('src');download.removeAttribute('href');
  });
  $('share').onclick=()=>{
    const ticket=++request;
    const card=invite(state);
    open('postcard',state.feathers?'Вызов другу':'Поделиться полётом');
    status.textContent='Готовим снимок…';
    $('caption').textContent=card.text;
    address.hidden=send.hidden=download.hidden=preview.hidden=true;
    address.value=card.url;
    $('copy').onclick=async()=>{
      try {
        await navigator.clipboard.writeText(card.url);
        status.textContent='Ссылка скопирована';
      } catch {
        address.hidden=false;address.select();
        status.textContent='Скопируйте выделенную ссылку';
      }
    };
    state.frame().toBlob(blob=>{
      if(ticket!==request||!panel.open) return;
      status.textContent=blob?'':'Снимок недоступен. Можно отправить ссылку.';
      const file=blob&&new File([blob],'krylya-sochi.jpg',{type:blob.type});
      if(file) {
        objectURL=URL.createObjectURL(file);
        preview.src=download.href=objectURL;
        preview.hidden=download.hidden=false;
      }
      if(!navigator.share) return;
      const files=file&&navigator.canShare?.({...card,files:[file]})?[file]:null;
      send.hidden=false;
      send.textContent=files?'Отправить с фото':'Отправить ссылку';
      send.onclick=async()=>{
        try {await navigator.share(files?{...card,files}:card);}
        catch(error) {
          if(error.name!=='AbortError') status.textContent='Скопируйте ссылку или сохраните снимок ниже.';
        }
      };
    },'image/jpeg',.94);
  };
}
