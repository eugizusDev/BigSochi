import { unproject } from './flight/range.js';

const $=id=>document.getElementById(id);
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));

// Like Yaraltay, pause the flight, let the player frame the scene, then
// capture a JPEG locally. The on-screen controls never enter the picture.
export function photoMode(state,world,reduced) {
  const dialog=$('photoMode'),surface=$('photoSurface'),status=$('photoStatus');
  const shutter=$('photoShutter'),save=$('photoSave'),share=$('photoShare'),bird=$('photoBird');
  const pointers=new Map();
  let resume=false,url=null,file=null,busy=false,ticket=0;
  const dirty=()=>{state.dirty=true;};
  function change(dx=0,dy=0,zoom=1) {
    $('photoZoom').textContent=`${world.framePhoto(dx,dy,zoom).toFixed(1).replace('.',',')}×`;
    dirty();
  }
  function resetImage() {
    // Let slow embedded browsers finish consuming an initiated download even
    // if the viewfinder closes immediately after the shutter.
    if(url) {
      const previous=url;
      setTimeout(()=>URL.revokeObjectURL(previous),20000);
    }
    url=null;file=null;save.hidden=share.hidden=true;save.removeAttribute('href');
  }
  function close() {if(dialog.open) dialog.close();}
  $('photo').onclick=()=>{
    if(dialog.open) return;
    resume=state.mode==='flying';
    if(resume) state.setMode('paused');
    // Let the usual camera settle before copying its pose into a separate lens.
    world.draw(state,reduced,false);
    const hasBird=world.beginPhoto();
    bird.hidden=!hasBird;bird.setAttribute('aria-pressed',String(hasBird));
    $('photoZoom').textContent='1,0×';
    status.textContent='';resetImage();
    document.body.dataset.photo='1';
    dialog.showModal();
    shutter.focus();
    dirty();
  };
  $('photoClose').onclick=close;
  dialog.addEventListener('close',()=>{
    ticket++;busy=false;shutter.disabled=false;pointers.clear();
    resetImage();world.endPhoto();delete document.body.dataset.photo;
    if(resume&&state.mode==='paused') state.setMode('flying');
    else dirty();
    $('photo').focus();
  });
  $('photoIn').onclick=()=>change(0,0,1.2);
  $('photoOut').onclick=()=>change(0,0,1/1.2);
  bird.onclick=()=>{
    const show=bird.getAttribute('aria-pressed')!=='true';
    bird.setAttribute('aria-pressed',String(show));world.photoBird(show);dirty();
  };
  surface.onpointerdown=e=>{
    if(e.button!==0) return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    surface.setPointerCapture(e.pointerId);
  };
  surface.onpointermove=e=>{
    const previous=pointers.get(e.pointerId);
    if(!previous) return;
    const other=[...pointers.entries()].find(([id])=>id!==e.pointerId)?.[1];
    if(other) {
      const before=Math.hypot(previous.x-other.x,previous.y-other.y);
      const after=Math.hypot(e.clientX-other.x,e.clientY-other.y);
      if(before>4) change(0,0,clamp(after/before,.5,2));
    } else change(e.clientX-previous.x,e.clientY-previous.y);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  };
  const remove=e=>pointers.delete(e.pointerId);
  surface.onpointerup=surface.onpointercancel=surface.onlostpointercapture=remove;
  surface.addEventListener('wheel',e=>{e.preventDefault();change(0,0,Math.exp(-e.deltaY*.001));},{passive:false});
  surface.oncontextmenu=e=>e.preventDefault();
  dialog.addEventListener('keydown',e=>{
    if(e.key==='ArrowLeft') change(-18,0);
    else if(e.key==='ArrowRight') change(18,0);
    else if(e.key==='ArrowUp') change(0,-18);
    else if(e.key==='ArrowDown') change(0,18);
    else if(e.key==='+'||e.key==='=') change(0,0,1.2);
    else if(e.key==='-') change(0,0,1/1.2);
    else if(e.key.toLowerCase()==='p') shutter.click();
    else return;
    e.preventDefault();
  });
  shutter.onclick=()=>{
    if(busy) return;
    busy=true;shutter.disabled=true;
    status.textContent='Готовим снимок…';
    const request=++ticket;
    try {
      // Copy immediately after drawing: the WebGPU canvas is transient.
      const frame=state.frame(),canvas=document.createElement('canvas');
      canvas.width=frame.width;canvas.height=frame.height;
      const ctx=canvas.getContext('2d');
      if(!ctx) throw Error('Canvas unavailable');
      ctx.drawImage(frame,0,0);
      const {lat,lng}=unproject(state.pilot);
      const caption=`Крылья Сочи · ${lat.toFixed(3)}° с. ш. · ${lng.toFixed(3)}° в. д.`;
      const size=Math.max(12,Math.round(Math.min(canvas.width,canvas.height)*.018));
      ctx.font=`600 ${size}px system-ui, sans-serif`;ctx.lineJoin='round';
      ctx.lineWidth=Math.max(2,size/4);ctx.strokeStyle='#071a29b3';ctx.fillStyle='#fffaf0eb';
      ctx.strokeText(caption,size,canvas.height-size);ctx.fillText(caption,size,canvas.height-size);
      const shot=world.shot(state.pilot);
      canvas.toBlob(blob=>{
        if(request!==ticket||!dialog.open) return;
        busy=false;shutter.disabled=false;
        if(!blob) {status.textContent='Не удалось создать снимок. Попробуйте ещё раз.';return;}
        resetImage();
        file=new File([blob],'krylya-sochi.jpg',{type:'image/jpeg'});
        url=URL.createObjectURL(file);save.href=url;save.hidden=false;
        try {share.hidden=!(navigator.share&&navigator.canShare?.({files:[file]}));}
        catch {share.hidden=true;}
        if(state.course.trial?.id==='photo') {
          $('event').textContent='';
          state.book.photograph(state,shot);
        }
        status.textContent=state.course.trial?.id==='photo'
          ?state.result||$('event').textContent||'Снимок готов'
          :'Снимок готов · сохраните или отправьте его';
        // A visible link remains available when an embedded browser blocks
        // automatic downloads after asynchronous JPEG encoding.
        save.click();
        dirty();
      },'image/jpeg',.92);
    } catch {
      busy=false;shutter.disabled=false;
      status.textContent='Не удалось создать снимок. Попробуйте ещё раз.';
    }
  };
  share.onclick=async()=>{
    if(!file) return;
    try {await navigator.share({title:'Крылья Сочи',files:[file]});}
    catch(error) {if(error.name!=='AbortError') status.textContent='Сохраните снимок по ссылке.';}
  };
}
