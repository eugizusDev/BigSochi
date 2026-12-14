import * as T from './three.webgpu.min.js';
import {
  airPose, blendView, chase, ease, fieldOfView, figurePose, landingPose, lookout, orbit,
  perchMix, pullback, rig, seatedPose, still, takeoffPose, tuning, wideView, wingStep,
} from './soaring.js';
import { metres } from './sochiAir.js';
import { perchRig } from './perch.js';
import { gateRadius, skylinePitch } from './flight/guidance.js';

const rad=Math.PI/180;
const {lerp,clamp,smoothstep}=T.MathUtils;
// Keep the initial push-off on the same stone until the takeoff pose lifts.
const contactMix=seat=>!seat?0:seat.phase==='leaving'?1-smoothstep(seat.t,.53,1.9):perchMix(seat);

// On the northern slopes the next beacon can be kilometres above the valley
// floor. Sample a widening corridor, allowing progressively more skyline at
// distance. Only the chase boom moves: the eagle's physics stay in metres.
function corridor(map,eye,heading,scale,auto) {
  const sx=Math.sin(heading),sz=-Math.cos(heading);
  let crest=eye.y;
  for(let i=1;i<=38;i++) {
    const d=.105*i+.004*i*i;
    const x=eye.x/1000+sx*d,z=eye.z/1000+sz*d;
    const flank=Math.min(.38,d*.12);
    const h=Math.max(map.ground(x,z),map.ground(x+sz*flank,z-sx*flank),map.ground(x-sz*flank,z+sx*flank));
    crest=Math.max(crest,h*scale*1000+180-d*(auto?76:155));
  }
  return crest;
}

function approachGate(state,map,eye,heading,scale) {
  const goal=state.goal();
  if(!goal||state.perch||state.figure) return null;
  const dx=goal.x-eye.x/1000,dz=goal.z-eye.z/1000;
  const ahead=dx*Math.sin(heading)-dz*Math.cos(heading);
  if(ahead<=.03) return null;
  const h=state.course.height;
  const center=map.ground(goal.x,goal.z)*scale+h;
  const facing=clamp(4*ahead/Math.hypot(dx,dz)-2.8,0,1);
  const weight=state.auto?clamp((ahead-.42)/.73,0,1)*facing:0;
  const focus=facing*smoothstep(ahead,.03,.16)*(1-smoothstep(ahead,2.8,6));
  return {center,top:center+gateRadius(h)*1.13,ahead,weight,focus};
}

// Keep Yaraltay's 450 m boom, 900 m aim point, and banking. Scale only the
// mountain, not the bird's clearance, the landing or the camera offsets.
export function followCamera(camera,map) {
  const project=ll=>metres(map.point(ll));
  let lastPilot,previous,mode,scale,y,roll,pitch,yaw,lastHeading,lastAltitude;
  return (state,settings,reduced,figure,anchor,stripBottom)=>{
    const {pilot:p,perch, motionTime:time}=state;
    const reset=lastPilot!==p||scale!==settings.scale||mode!==settings.camera;
    const dt=reset?0:time-previous;
    const ground=({x,z})=>map.ground(x/1000,z/1000)*settings.scale*1000;
    const point=metres(p),altitudeM=ground(point)+p.agl*1000;
    if(!reset&&!dt&&p.heading===lastHeading&&altitudeM===lastAltitude&&(state.mode==='paused'||state.mode==='flying')) return;
    lastHeading=p.heading;lastAltitude=altitudeM;
    lastPilot=p;previous=time;scale=settings.scale;mode=settings.camera;
    const eagle={lngLat:map.ll(p),altitudeM,headingDeg:p.heading/rad,bankDeg:p.bank*tuning.maxBankDeg};
    let view=chase(project,eagle,1,ground,reduced?null:figure);
    if(mode==='eye') {
      view.camera={...point,y:altitudeM};
      view.target.y=altitudeM-72+state.aero.climb*145;
    } else if(mode==='wide') {
      view=wideView(view);
    } else if(!reduced&&!perch&&time<2.5&&state.course.id!=='free') {
      view=blendView(view,wideView(view),.38*(1-ease(time/2.5)),ground);
    }
    let lock=0;
    if(perch) {
      const {yawDeg,pitchDeg}=perch;
      const {x,y,z}=anchor.clone().multiplyScalar(1000);
      const seat=mode==='eye'?lookout({...perch,top:{x,z,groundM:y/scale}},scale):orbit({x,y,z},yawDeg,pitchDeg,ground);
      // Leave space for the talons at the lower edge when looking upwards.
      if(mode==='bird') seat.target.y=Math.min(seat.target.y,y+65);
      if(mode==='wide') {
        const c=seat.camera;
        c.x=x+(c.x-x)*1.45;c.z=z+(c.z-z)*1.45;
        c.y=Math.max(y+(c.y-y)*1.45,ground(c)+24);
      }
      lock=contactMix(perch);
      view=blendView(view,seat,lock,ground);
    }
    const {camera:eye,target}=view;
    const reach=Math.max(1,Math.hypot(target.x-eye.x,target.z-eye.z));
    const heading=Math.atan2(target.x-eye.x,eye.z-target.z);
    const clearance=perch?24:Math.min(135,p.agl*900);
    const at={x:eye.x/1000,z:eye.z/1000};
    const floor=Math.max(ground(eye)+clearance,map.obstacles.top(at,at,scale,.012)*1000+18);
    let aim=Math.atan2(target.y-eye.y,reach),desired=eye.y;
    const gate=settings.route?approachGate(state,map,eye,heading,scale):null;
    if(!perch&&mode!=='eye') {
      desired=corridor(map,eye,heading,scale,state.auto);
      // Lift the boom into the approach, rather than pitching up until the
      // valley disappears below the frame. Never displace the first person eye.
      if(gate) {
        desired=lerp(desired,Math.max(desired,1000*(gate.top-.23*gate.ahead)),gate.weight);
        // A ridge beyond a valley gate must not lift the boom several kilometres
        // above it. Keep the actual chase rig and terrain clearance as the floor.
        const ceiling=Math.max(eye.y,1000*(gate.center+.2*gate.ahead));
        desired=lerp(desired,Math.min(desired,ceiling),gate.focus);
      }
      const last=state.course.stops[state.index-1];
      if(last&&state.auto&&settings.route) {
        const beyond=Math.hypot(p.x-last.x,p.z-last.z);
        desired=lerp(eye.y,desired,smoothstep(beyond,0,.32));
      }
      const rise=desired-eye.y;
      aim=lerp(aim,-.072,clamp(rise/1050,0,1));
    }
    const smooth=k=>dt>0?1-(1-lock)*Math.exp(-dt*k):1;
    // Let the view open with airspeed in a dive, then settle more slowly
    // when flaring. World scale, the HUD and the foreground rig stay fixed.
    const rush=reduced||perch?0:clamp((p.speed-tuning.cruiseMs)/155,0,1);
    // At eye level the gate and the approach slope need more vertical
    // coverage than the chase boom. Widen smoothly on steep climbs only.
    const ascent=gate&&!reduced&&mode==='eye'?Math.atan2(gate.top-altitudeM/1000,gate.ahead):0;
    const open=ascent>0&&state.auto?clamp((ascent-.22)/.48,0,1)*Math.max(gate.weight,gate.focus):0;
    const wide=Math.tan(camera.fov*rad*.5)/Math.tan(30*rad);
    const zoom=Math.min(1-rush*(mode==='eye'?.16:.105),lerp(1,Math.min(wide,1),open));
    if(camera.zoom!==zoom) {
      camera.zoom=lerp(camera.zoom,zoom,smooth(zoom<camera.zoom?3.5:2.2));
      if(Math.abs(camera.zoom-zoom)<.0001) camera.zoom=zoom;
      camera.updateProjectionMatrix();
    }
    // Hold the view above a closing ridge and damp downward acceleration as
    // the valley opens. Yaw always takes the short way across magnetic north.
    y=!perch&&mode==='eye'?eye.y:Math.max(floor,lerp(y??desired,desired,smooth(desired>y?5:1.75)));
    const fov=camera.getEffectiveFOV()*rad;
    if(!perch&&mode==='eye') {
      const guide=gate?{angle:Math.atan2(gate.top-y/1000,gate.ahead),weight:gate.weight}:undefined;
      aim=skylinePitch(map.ground,p.x,p.z,y/1000,heading,scale,fov,aim,guide);
    } else if(gate) {
      // Frame the upper rim from the damped boom, not its future height.
      // Release gently as we pass through the ring and bank into the next leg.
      const angle=Math.atan2(gate.top-y/1000,gate.ahead)-fov*.31;
      aim=lerp(aim,Math.max(aim,angle),gate.weight);
    }
    if(gate?.focus&&state.auto) {
      // When the rim grows larger than the frame, follow the opening instead.
      // Manual flight still uses the pilot's own pitch.
      const center=Math.atan2(gate.center-y/1000,gate.ahead);
      const lower=mode==='eye'?.06:-.04;
      aim=lerp(aim,clamp(aim,center-fov*.18,center+fov*lower),gate.focus);
    }
    if(gate?.weight&&state.mode==='flying') {
      // The control strip sits lower on short screens. Frame a distant ring
      // just below it, yielding to the centre of the opening on final approach.
      const top=clamp(stripBottom+.025,.22,.425);
      const margin=Math.atan((1-2*top)*Math.tan(fov*.5));
      const rim=Math.atan2(gate.top-y/1000,gate.ahead);
      const center=Math.atan2(gate.center-y/1000,gate.ahead);
      const limit=Math.min(rim-margin,center-fov*.045);
      aim=lerp(aim,Math.max(aim,limit),gate.weight);
    }
    if(lock===1) aim=Math.atan2(target.y-y,reach);
    pitch=lerp(pitch??aim,clamp(aim,perch?-1.55:-.95,mode==='eye'?1.1:.52),smooth(aim>pitch?7:5));
    yaw=(yaw??heading)+Math.atan2(Math.sin(heading-(yaw??heading)),Math.cos(heading-(yaw??heading)))*smooth(9);
    roll=lerp(roll??0,reduced?0:-view.rollDeg*rad,smooth(6));
    camera.position.set(eye.x/1000,y/1000,eye.z/1000);
    camera.rotation.set(pitch,-yaw,roll,'YXZ');
    camera.updateMatrixWorld();
  };
}

function frameBird(lens,settings,drawBack,aspect) {
  const distance=1+drawBack*.25+(settings.camera==='wide'?.45:0);
  lens.position.set(0,2.1,-2.15).multiplyScalar(distance);
  lens.lookAt(0,0,.3);
  const w=Math.min(aspect*.85,Math.max(.68,aspect*.43),1.16),h=w/1.6;
  lens.setViewOffset(w,h,(w-aspect)/2,(h-1)/2-.095,aspect,1);
}

export async function eagleStage(scene,lens,lights,u,terrain,camera,map) {
  let bird,fallback;
  try {
    bird=rig(T,.85);
    scene.add(bird.root);
  } catch(error) {
    console.warn('Eagle rig unavailable:',error.message);
    const {loadEagle,makeEagle}=await import('./eagle.js');
    fallback=await loadEagle().catch(()=>makeEagle());
    scene.add(fallback.body);
  }
  const rim=new T.DirectionalLight('#ffe3b9',1.45);
  rim.position.set(-1,1,2);scene.add(rim);
  const anchor=perchRig(terrain,scene,camera,lens,map,u,bird?.root??fallback.body);
  let previous,actor,wing=still,aspect=1;
  const {sun,ambient}=lights;
  function resize(w,h,camera) {
    aspect=w/h;camera.aspect=aspect;
    camera.fov=fieldOfView(w,h);
    camera.updateProjectionMatrix();
    fallback?.body.scale.setScalar(Math.min(.238,.308*aspect));
    if(fallback) {lens.aspect=aspect;lens.fov=50;lens.updateProjectionMatrix();}
  }
  function draw(state,settings,reduced,figure) {
    const {pilot:p,perch,motionTime:time}=state;
    if(!bird) {
      if(perch) fallback.body.position.set(0,.25,0);
      else fallback.body.position.set(0,-.238,-1.58);
      fallback.soar(reduced?0:time,p.bank,figure?figure.rollDeg/360:0,state.controls.boost());
      anchor.place(state,settings,contactMix(perch));
      return;
    }
    const dt=actor===p?time-previous:0;
    if(actor!==p) wing=still;
    actor=p;previous=time;
    const {x,y,z}=u.keyLight.value,c=Math.cos(p.heading),s=Math.sin(p.heading);
    sun.position.set(-x*c-z*s,y,x*s-z*c);
    ambient.intensity=5+u.stars.value*2;
    rim.intensity=1.6-u.lamps.value*1.1;
    const flight={bankDeg:p.bank*tuning.maxBankDeg,climb:state.aero.climb,speedMs:p.speed,
      boost:state.controls.boost(),stoop:state.aero.stoop,figure:figure?.wings,brake:figure?.brake??0};
    if(perch?.phase==='leaving') flight.climb=1;
    if(perch?.phase==='settling') flight.brake=Math.min(1,perch.t/.7);
    if(perch?.phase==='sitting'||reduced) wing=still;
    else if(dt>0) wing=wingStep(wing,flight,dt);
    const pose=airPose(wing);
    const root=bird.root;
    root.rotation.set(0,0,0);root.position.set(0,0,0);
    if(perch) {
      const seat={...perch,bodyDeg:state.bodyDeg,lookDeg:perch.yawDeg,isTurning:state.turning};
      if(seat.phase==='sitting') bird.show(seatedPose(reduced?{...seat,t:0}:seat));
      else if(seat.phase==='settling') bird.show(landingPose(seat.t,pose));
      else bird.show(takeoffPose(seat,pose));
    } else {
      if(figure) {
        const {yawDeg,pitchDeg,rollDeg,offset}=figure;
        root.rotation.set(-pitchDeg*rad,yawDeg*rad,rollDeg*rad);
        root.position.set(-offset.right,offset.up,offset.ahead).divideScalar(235);
      }
      bird.show(pose);
    }
    frameBird(lens,settings,reduced?0:pullback(flight,figure),aspect);
    anchor.place(state,settings,contactMix(perch));
  }
  return {resize,draw,locate:anchor.locate,anchor:anchor.measure,model:bird?'Yaraltay':'fallback'};
}

export const poseFor=(state,reduced)=>!reduced&&state.figure?figurePose(state.figure):null;
