import * as T from './three.webgpu.min.js';
import { flightFloor } from './sochiAir.js';
import { safeHeight } from './flight/clearance.js';
import { Line2 } from './Line2.js';
import { LineGeometry } from './LineGeometry.js';
import { cityBlocks, cityShadows } from './buildings.js';
import { forest } from './forest.js';
import { roadWindow } from './streets.js';
import { bridgeDecks } from './bridges.js';
import { parcelWindow } from './district.js';
import { landscapeMaterials } from './materials.js';
import { streams } from './streams.js';
import { eagleStage, followCamera, poseFor } from './chase.js';
import { createRelief } from './relief.js';
import { elevationNode, createLightPasses } from './reliefPasses.js';
import { createTerrainMesh } from './cdlodMesh.js';
import { createSurface } from './surface.js';
import { applySky, createSky, rainfall, sharedUniforms } from './sky.js';
import { visibleLabels } from './soaring.js';
import { vision } from './vision.js';
import { railwayTraffic } from './railways.js';
import { sightColour, temporal } from './temporal.js';
import { crosses, gateRadius, legRibbon, segment } from './flight/guidance.js';

function guidance(scene,map,hud) {
  const {viewportUV:uv}=T.TSL;
  // Clip the route ribbon only where an instrument is drawn.
  const outside=box=>uv.x.lessThan(box.x).or(uv.y.lessThan(box.y))
    .or(uv.x.greaterThan(box.z)).or(uv.y.greaterThan(box.w));
  const clear=hud.map(outside).reduce((a,b)=>a.and(b));
  // Keep the rim visible through the translucent instruments on high climbs.
  const paint=color=>new T.MeshBasicNodeMaterial({color,toneMapped:false});
  const beacon=new T.Group();
  const ring=new T.Mesh(new T.TorusGeometry(1.038,.038,10,64),paint('#ffad33'));
  const rim=new T.Mesh(new T.TorusGeometry(1.09,.014,6,64),paint('#fff9e4'));
  const stem=new T.Mesh(new T.CylinderGeometry(.006,.012,1,8),paint('#ffdb87'));
  beacon.add(ring,rim,stem);
  const line=new T.Group();
  scene.add(beacon,line);
  let geometry=new LineGeometry();
  for(const [color,linewidth,depthWrite] of [['#443524',5.7,false],['#ffd361',3.2,true]]) {
    // Both passes test against the landscape. Only the gold centre writes
    // depth: otherwise the nearer outline caps punch holes in the next span.
    // Render after the sky, without Line2's transparent framebuffer copy.
    const material=new T.Line2NodeMaterial({color,linewidth,depthWrite,toneMapped:false,maskNode:clear});
    const mesh=new Line2(geometry,material);
    mesh.renderOrder=line.children.length+11;
    line.add(mesh);
  }
  let target,scale,version,path;
  return (state,settings,photo,revision)=>{
    const {course}=state;
    const goal=state.goal();
    line.visible=beacon.visible=!photo&&!!goal&&settings.route;
    if(!beacon.visible) return;
    if(goal!==target||settings.scale!==scale||revision!==version) {
      target=goal;scale=settings.scale;version=revision;
      const start=course.stops[state.index-1]?.pathIndex??0;
      path=legRibbon(course.path.slice(start,goal.pathIndex+1),map.ground,scale,course.height);
      geometry.dispose();
      geometry=new LineGeometry();
      if(path.length>3) geometry.setPositions(path);
      for(const mesh of line.children) mesh.geometry=geometry;
    }
    line.visible=path.length>3;
    beacon.position.set(goal.x,map.ground(goal.x,goal.z)*scale,goal.z);
    beacon.rotation.y=Math.atan2(goal.nx,goal.nz);
    const span=gateRadius(course.height);
    ring.scale.setScalar(span);rim.scale.setScalar(span);
    ring.position.y=rim.position.y=course.height;
    stem.scale.y=course.height-span;
    stem.position.y=stem.scale.y*.5;
    return path;
  };
}

function projectedLeg(path,camera,w,h,state) {
  const lines=[],p=new T.Vector3();
  let a,b;
  function extend(last) {
    p.project(camera);
    if(p.z>1||p.z<0) {a=undefined;return;}
    const x=(p.x*.5+.5)*w,y=(.5-p.y*.5)*h;
    if(a!==undefined) {
      if(Math.abs(x-a)+Math.abs(y-b)<2&&!last) return;
      const s=segment(a,b,x,y);
      if(s.right>=0&&s.left<=w&&s.bottom>=0&&s.top<=h) lines.push(s);
    }
    a=x;b=y;
  }
  for(let i=0;i<path.length;i+=3) {
    p.fromArray(path,i);
    extend(i===path.length-3);
  }
  // The target rim is also part of the route. In eagle sight, river and
  // thermal labels can otherwise cover it without touching the centreline.
  const goal=state.goal(),y=path.at(-2),r=gateRadius(state.course.height)*1.13;
  const dx=r*goal.nz,dz=-r*goal.nx;
  p.set(goal.x,y-state.course.height,goal.z);
  extend(true);
  a=undefined;
  for(let i=0;i<=24;i++) {
    const angle=Math.PI*i/12,c=Math.cos(angle);
    p.set(goal.x+dx*c,y+r*Math.sin(angle),goal.z+dz*c);
    extend(i===24);
  }
  return lines;
}

function labels(host,map,hud) {
  const elements=Array.from({length:8},()=>{
    const el=document.createElement('span');
    el.className='landmark';host.append(el);
    return el;
  });
  const pos=new T.Vector3();
  const inspect=vision(host,map);
  const compass=document.getElementById('compass');
  const panels=[compass,...hud.map(box=>box.panel)];
  const measure=document.createElement('canvas').getContext('2d');
  let blocked=[],w=0,h=0;
  function layout() {
    w=host.clientWidth;h=host.clientHeight;
    measure.font=`600 ${w<=760?11:13}px ${getComputedStyle(host).fontFamily}`;
    blocked=[];
    const dial=compass.getBoundingClientRect();
    if(dial.width) blocked.push({left:dial.left,right:dial.right,top:0,bottom:dial.top+(dial.width<410?50:75)});
    for(const {panel,bounds} of hud) {
      const rect=panel.getBoundingClientRect();
      if(!rect.width||!rect.height) {bounds.value.set(-1,-1,-1,-1);continue;}
      blocked.push(rect);
      bounds.value.set((rect.left-8)/w,(rect.top-7)/h,(rect.right+8)/w,(rect.bottom+7)/h);
    }
  }
  const observer=new ResizeObserver(layout);
  for(const el of [host,...panels]) observer.observe(el);
  layout();
  return (camera,state,settings,path)=>{
    const goal=state.goal(),rects=[],visible=[];
    const line=path?projectedLeg(path,camera,w,h,state):[];
    const target=settings.route&&state.course.focus;
    const sites=state.sight<=.01&&settings.labels?map.cities.filter(p=>p!==target):[];
    if(path) sites.unshift(goal);
    if(target) sites.unshift(target);
    for(const p of sites) {
      const current=p===goal;
      if(!current&&goal&&settings.route&&Math.hypot(goal.x-p.x,goal.z-p.z)<.25) continue;
      const d=Math.hypot(p.x-state.pilot.x,p.z-state.pilot.z);
      if(d<.16||d>(current?45:28)) continue;
      const y=current?path.at(-2)+gateRadius(state.course.height)*1.15
        :map.ground(p.x,p.z)*settings.scale+(p===target?.098:.16);
      pos.set(p.x,y,p.z).project(camera);
      if(pos.z>1||pos.z<0) continue;
      let x=(pos.x*.5+.5)*w,top=(.5-pos.y*.5)*h-(current?8:0);
      const label=current?`${String.fromCharCode(66+state.index)} · ${p.name}`:p.name;
      const width=Math.min(measure.measureText(label).width+29,w*.54);
      if(!current&&x>w*.33&&x<w*.67&&top>h*.52) continue;
      function slot() {
        if(x<width/2||x>w-width/2||top<40||top>h-15) return;
        const box={left:x-width/2-5,right:x+width/2+5,top:top-37,bottom:top+5};
        if(blocked.some(b=>b.left<box.right&&b.right>box.left&&b.top<box.bottom&&b.bottom>box.top)) return;
        if(!crosses(line,x,top-16,width/2+6,21)) return box;
      }
      let box=slot();
      if(current&&!box) {
        // On approach the top of the ring passes behind the compass. Anchor
        // the caption to a projected side of the rim, clear of the opening.
        const r=gateRadius(state.course.height)*1.15;
        for(const sign of [1,-1]) {
          pos.set(p.x-sign*r*p.nz,y-r,p.z+sign*r*p.nx).project(camera);
          if(pos.z>1||pos.z<0) continue;
          x=(pos.x*.5+.5)*w+sign*(width/2+12);
          top=(.5-pos.y*.5)*h+16;
          box=slot();
          if(box) break;
        }
      }
      if(!box) continue;
      rects.push(box);visible.push({x,top,label,kind:current||p===target?'target':p.kind??''});
    }
    const accept=visibleLabels(rects);
    let count=0;
    for(let i=0;i<visible.length&&count<elements.length;i++) {
      if(!accept[i]) continue;
      const el=elements[count++],{label,kind,x,top}=visible[i];
      const next=`landmark ${kind}`;
      if(el.className!==next) el.className=next;
      if(el.textContent!==label) el.textContent=label;
      el.style.transform=`translate(${Math.round(x)}px,${Math.round(top)}px) translate(-50%,-100%)`;
    }
    elements.forEach((el,i)=>{el.hidden=i>=count;});
    inspect(camera,state,settings,w,h,line,[...blocked,...rects]);
  };
}

function lighting(scene) {
  const sun=new T.DirectionalLight();
  const ambient=new T.HemisphereLight();
  scene.add(sun,ambient);
  return {sun,ambient};
}

// Judge the photograph through the actual lens after camera easing and
// terrain exaggeration. Aim at the clock tower, not its ground coordinate.
function visibleTower(camera,map,settings,pilot,place) {
  if(!settings.buildings) return null;
  const {x,z}=place;
  const tower=new T.Vector3(x,map.ground(x,z)*settings.scale+.036,z);
  const ndc=tower.clone().project(camera);
  if(ndc.z<0||ndc.z>1||Math.max(Math.abs(ndc.x),Math.abs(ndc.y))>.95) return null;
  const eye=camera.position;
  const p=new T.Vector3();
  for(let i=1;i<48;i++) {
    p.lerpVectors(eye,tower,i/48);
    if(map.ground(p.x,p.z)*settings.scale>p.y) return null;
  }
  // Measure from the bird, like the radar circle. Switching from first
  // person to the chase boom moves the lens but not the permitted zone.
  return Math.hypot(pilot.x-x,pilot.z-z)*1000;
}

// Composite in linear colour, then tone-map once. Give each resolution its
// own target and output bindings: r185 can reuse a stale attachment after a
// resize when two consecutive scenes render directly to the WebGPU canvas.
function compositor(renderer,low,sight) {
  const {texture,uv,vec2,vec4}=T.TSL;
  const size=new T.Vector2();
  let target,pipeline;
  function resize(w,h) {
    pipeline?.dispose();
    target?.dispose();
    target=new T.RenderTarget(w,h,{type:low?T.UnsignedByteType:T.HalfFloatType,samples:low?0:4});
    const sample=(x,y)=>texture(target.texture,uv().add(vec2(x/w,y/h))).rgb;
    const center=sample(0,0);
    const neighbours=sample(-1,0).add(sample(1,0)).add(sample(0,-1)).add(sample(0,1));
    const sharpen=center.sub(neighbours.mul(.25)).clamp(-.08,.08).mul(.46);
    const colour=low?center:center.add(sharpen).max(0);
    pipeline=new T.RenderPipeline(renderer,vec4(sightColour(colour,sight),1));
  }
  return {draw(scene,camera,foreground,lens,state,settings) {
    const {x:w,y:h}=renderer.getDrawingBufferSize(size);
    if(target?.width!==w||target?.height!==h) resize(w,h);
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    if(settings.bird&&!state.perch) {
      renderer.autoClearColor=false;
      renderer.render(foreground,lens);
      renderer.autoClearColor=true;
    }
    renderer.setRenderTarget(null);
    pipeline.render();
  }};
}

function resolution(renderer,host,camera,eagle,low,composite) {
  let frames=0,duration=0,headroom=0,maxRatio=1,step=0;
  const steps=[1,.86,.74,.64];
  function resize() {
    const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);
    maxRatio=Math.min(devicePixelRatio,low?1.1:2,Math.sqrt((low?1350000:2600000)/(w*h)));
    renderer.setPixelRatio(maxRatio);
    renderer.setSize(w,h,false);
    eagle.resize(w,h,camera);
    step=composite.setScale&&w*h*maxRatio**2>1700000?2:0;
    composite.setScale?.(steps[step]);
    frames=duration=headroom=0;
  }
  resize();
  window.addEventListener('resize',resize);
  return dt=>{
    frames++;duration+=dt;
    const fps=frames/duration;
    // On a slow Full HD start, skip an intermediate reallocation and recover
    // in the first second. Require a longer sample before going up a level.
    const slow=!low&&fps<30&&step<steps.length-1;
    if(duration<(slow?.92:2)) return;
    frames=duration=0;
    // Hysteresis prevents expensive target churn on busy city approaches.
    headroom=fps>55?headroom+1:0;
    if(fps<(low?30:37)&&step<steps.length-1) step=Math.min(steps.length-1,step+(slow&&fps<26?2:1));
    else if(headroom>=3&&step>0) {step--;headroom=0;}
    else return;
    if(composite.setScale) composite.setScale(steps[step]);
    else renderer.setPixelRatio(maxRatio*steps[step]);
  };
}

export async function landscape(host,map,{tier,wire,forceWebGL}) {
  const low=tier==='low';
  const renderer=new T.WebGPURenderer({forceWebGL:forceWebGL||!navigator.gpu});
  await renderer.init();
  renderer.toneMapping=T.NeutralToneMapping;
  host.append(renderer.domElement);
  const scene=new T.Scene(),foreground=new T.Scene();
  const camera=new T.PerspectiveCamera(59,1,.008,240);
  const lens=new T.PerspectiveCamera(30,1,.05,20);
  camera.coordinateSystem=lens.coordinateSystem=renderer.coordinateSystem;
  lens.updateProjectionMatrix();
  const u=sharedUniforms(map,tier),sky=createSky(u);
  Object.assign(u,await landscapeMaterials(!low));
  const relief=createRelief(renderer,map,tier);
  const elevation=elevationNode(relief,u.extent);
  const light=createLightPasses(renderer,elevation,tier,u);
  const lights=[lighting(scene),lighting(foreground)];
  const shadows=low?null:cityShadows(scene,renderer,map,u,lights[0].sun);
  relief.roads=low?null:roadWindow(renderer,map.ways);
  const bridges=relief.roads?bridgeDecks(scene,map,u):null;
  relief.parcels=parcelWindow(map.district);
  const surface=createSurface(map,u,light,wire,relief);
  const patches=createTerrainMesh(map,surface,elevation,u.scale,tier);
  // Let opaque roofs and trees fill depth before the terrain's much more
  // expensive satellite, rock, shadow and water shader runs underneath.
  patches.mesh.renderOrder=5;
  scene.add(patches.mesh,sky);
  const hud=[...document.querySelectorAll('.home,#missions,nav,.trip,#radar,.gauges,#meter,#notices,#land,#help,#changeView,#aim,#flightStick')]
    .map(panel=>({panel,bounds:T.TSL.uniform(new T.Vector4())}));
  const city=cityBlocks(scene,map,u,tier),guide=guidance(scene,map,hud.map(box=>box.bounds));
  const railways=railwayTraffic(scene,map,u);
  const trees=forest(scene,renderer,map,light,u,tier,relief);
  const particles=streams(scene,u);
  const rain=rainfall(scene,u);
  const trip=hud.find(box=>box.panel.classList.contains('trip'));
  const landmarks=labels(host,map,hud),follow=followCamera(camera,map);
  const eagle=await eagleStage(foreground,lens,lights[1],u,scene,camera,map);
  const taa=!low&&renderer.backend.isWebGPUBackend;
  const composite=taa?temporal(renderer,u.sight):compositor(renderer,low,u.sight);
  const adaptResolution=resolution(renderer,host,camera,eagle,low,composite);
  let settings,count=0,settled=0,actor,objects,streamsVisible,photoCamera,photoSettings,photoBird=true,photoZoomBase=1;
  scene.fog=new T.FogExp2();
  function relight(sky) {
    // Keep settings identity stable: daylight must not reset temporal history.
    Object.assign(settings,sky);
    applySky(u,renderer,lights,settings);
    scene.fog.color.fromArray(u.sky.value.toArray());
  }
  function configure(options) {
    settings=options;
    relight(options);
    map.paint(settings);
  }
  function draw(state,reduced,photo=false,dt=0,capture=photo) {
    const {pilot}=state;
    const time=reduced?0:state.skyClock;
    relief.update(pilot,dt);
    // A cold start or a change of exaggeration can raise a nearby roof even
    // while stationary. Never move a bird anchored to the landing rig.
    if(!state.perch) {
      const floor=safeHeight(pilot,pilot,map.ground,map.obstacles,settings.scale,flightFloor(state.course,pilot));
      if(pilot.agl<floor) {
        pilot.agl=floor;
        if(state.mode!=='flying') state.updateHUD();
      }
    }
    const stats=relief.stats();
    if(!stats.pending&&!relief.dirty) settled=stats.revision;
    const relighting=light.dirty;
    light.update(pilot,stats);
    if(state.mode!=='flying'&&relighting&&!light.dirty) composite.invalidate?.();
    const figure=poseFor(state,reduced);
    const anchor=eagle.locate(state.perch,settings.scale);
    follow(state,settings,reduced,figure,anchor,trip.bounds.value.w);
    if(photoCamera&&(photoCamera.aspect!==camera.aspect||photoCamera.fov!==camera.fov)) {
      photoCamera.aspect=camera.aspect;photoCamera.fov=camera.fov;photoCamera.updateProjectionMatrix();
    }
    const view=photo&&photoCamera?photoCamera:camera;
    const presentation=photoCamera&&photo?photoSettings:settings;
    relief.roads?.update(view.position);
    relief.parcels?.update(view.position);
    sky.position.copy(view.position);
    u.clock.value=time;
    rain.visible=!reduced&&u.rain.value>.02;
    if(rain.visible) {
      const {windX,windZ}=settings.weather;
      u.drift.value=.018*(windX*Math.cos(pilot.heading)+windZ*Math.sin(pilot.heading));
    }
    u.sight.value=photo?0:state.sight;
    scene.fog.density=(.078+.17*u.fog.value)*(1-.5*u.sight.value);
    count=patches.update(view,capture);
    trees.update(view,presentation,settled,actor!==pilot||state.mode!=='flying',anchor);
    streamsVisible=particles(state,view,presentation,reduced||photo,renderer.domElement.height);
    actor=pilot;
    objects=city(pilot,settings.scale,settings.buildings,settled,view.position);
    Object.assign(objects,railways(state,settings,settled));
    objects.bridgeSpans=bridges?.(view.position,settings.scale,settings.roads,settled)??0;
    shadows?.(pilot,settings,settled);
    const path=guide(state,settings,photo,settled);
    if(!photo) landmarks(camera,state,settings,path);
    eagle.draw(state,presentation,reduced,figure);
    composite.draw(scene,view,foreground,lens,state,presentation,capture);
  }
  const backend=renderer.backend.isWebGPUBackend?'WebGPU':'WebGL 2';
  return {draw,configure,relight,renderer,adaptResolution,backend,
    beginPhoto() {
      photoCamera=camera.clone();photoBird=settings.bird;
      photoSettings={...settings,bird:photoBird};
      photoZoomBase=photoCamera.zoom;
      composite.invalidate?.();
      return photoBird;
    },
    framePhoto(dx,dy,zoom) {
      if(!photoCamera) return 1;
      photoCamera.rotation.order='YXZ';
      photoCamera.rotation.y-=dx*.004;
      photoCamera.rotation.x=T.MathUtils.clamp(photoCamera.rotation.x-dy*.004,-1.48,1.48);
      photoCamera.zoom=T.MathUtils.clamp(photoCamera.zoom*zoom,photoZoomBase*.5,photoZoomBase*3);
      photoCamera.updateProjectionMatrix();photoCamera.updateMatrixWorld();
      composite.invalidate?.();
      return photoCamera.zoom/photoZoomBase;
    },
    photoBird(show) {photoBird=show;if(photoSettings) photoSettings.bird=settings.bird&&show;},
    endPhoto() {photoCamera=null;photoSettings=null;composite.invalidate?.();},
    shot(pilot) {
      // Capture the lens at shutter time, not after asynchronous JPEG encoding.
      const view=(photoCamera??camera).clone(),position={x:pilot.x,z:pilot.z};
      return {hour:settings.hour,weather:settings.weather,buildings:settings.buildings,
        seesM:p=>visibleTower(view,map,settings,position,p)};
    },
    stats:()=>({...relief.stats(),...objects,backend,tier,sculptures:Object.keys(map.models),model:eagle.model,anchor:eagle.anchor(),forest:trees.gpu?'indirect':'instanced',
      trees:trees.visible,...trees.counts,streams:streamsVisible,streets:relief.roads?.segments??0,parcels:map.district?.total??0,patches:count,ratio:renderer.getPixelRatio()*(composite.scale??1),
      outputRatio:renderer.getPixelRatio(),
      photo:photoCamera?{yaw:photoCamera.rotation.y,pitch:photoCamera.rotation.x,zoom:photoCamera.zoom/photoZoomBase,bird:photoBird}:null,
      aa:taa?'temporal':low?'none':'msaa',settled:!relief.dirty&&!light.dirty&&!composite.dirty}),
    get dirty(){return relief.dirty||light.dirty||!!composite.dirty;}};
}
