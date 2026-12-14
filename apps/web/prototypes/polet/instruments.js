const directions=['С','СВ','В','ЮВ','Ю','ЮЗ','З','СЗ'];
const degrees=180/Math.PI;
const wrap=value=>((value%360)+540)%360-180;

export function compass(canvas,state) {
  const width=canvas.clientWidth;
  if(!width) return;
  if(canvas.width!==width*2) canvas.width=width*2;
  const ctx=canvas.getContext('2d'),mid=width/2;
  const pilot=state.pilot,heading=pilot.heading*degrees;
  const gap=Math.min(5,width/135);
  ctx.setTransform(2,0,0,2,0,0);
  ctx.clearRect(0,0,width,84);
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.lineWidth=3;ctx.lineJoin='round';ctx.strokeStyle='#071a298c';
  function write(text,x,y,size,colour) {
    ctx.font=`600 ${size}px system-ui`;
    ctx.fillStyle=colour;ctx.strokeText(text,x,y);ctx.fillText(text,x,y);
  }
  directions.forEach((name,i)=>{
    const delta=wrap(i*45-heading);
    if(Math.abs(delta)>66) return;
    write(name,mid+delta*gap,13,Math.abs(delta)<15?17:13,Math.abs(delta)<15?'#fff':'#ffe6b7');
  });
  ctx.fillStyle='#ffda91';ctx.fillRect(mid-1,24,2,7);
  const goal=state.goal()??state.course.focus;
  if(!goal||!document.getElementById('route').checked||state.perch) return;
  const dx=goal.x-pilot.x,dz=goal.z-pilot.z;
  const angle=wrap(Math.atan2(dx,-dz)*degrees-heading),distance=Math.hypot(dx,dz);
  const short=width<410;
  const label=distance<1?`${Math.round(distance*1000)} м`:`${distance.toFixed(1)} км`;
  const arrow=angle<-64?'← ':angle>64?'→ ':'';
  const x=mid+Math.min(mid-8,Math.max(8-mid,angle*gap));
  if(!short) {
    ctx.beginPath();ctx.arc(x,39,6,0,2*Math.PI);ctx.stroke();ctx.fill();
  }
  const text=short?arrow+label:`${arrow}${goal.name} · ${label}`;
  ctx.font='600 13px system-ui';
  const half=Math.min(mid-3,ctx.measureText(text).width/2+3);
  write(text,Math.max(half,Math.min(width-half,x)),short?40:59,13,'#fff4d6');
}

export function holdAction(button,down,up) {
  let pointer;
  function release(e) {
    if(e.pointerId!==pointer) return;
    pointer=undefined;
    up(e.type==='pointerup');
  }
  button.onpointerdown=e=>{
    if(pointer!==undefined||e.button!==0) return;
    pointer=e.pointerId;button.setPointerCapture(pointer);
    down();
  };
  button.onpointerup=button.onpointercancel=button.onlostpointercapture=release;
  button.oncontextmenu=e=>e.preventDefault();
  return ()=>{pointer=undefined;up(false);};
}
