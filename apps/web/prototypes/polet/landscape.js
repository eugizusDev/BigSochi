import * as T from './three.module.min.js';
import { Line2 } from './Line2.js';
import { LineMaterial } from './LineMaterial.js';
import { LineGeometry } from './LineGeometry.js';
import { terrainTiles, cityBlocks } from './terrain.js';
import { chase } from './soaring.js';
import { loadEagle, makeEagle } from './eagle.js';

const clamp = T.MathUtils.clamp;
const climates = {
  day: ['#307ecd', '#fdf1d9', '#fff4da', '#7192ab', '#095375', 1.0],
  dawn: ['#6093c9', '#ffd6aa', '#ffcc9e', '#a597aa', '#23647a', .94],
  sunset: ['#495c99', '#ffb378', '#ff9955', '#ae8275', '#25596f', .82],
  night: ['#04102a', '#586e98', '#7999d4', '#364f74', '#092941', .18],
};

const shared = `
  uniform vec3 zenith, horizon, sunshine, haze, sea;
  uniform float power, density, clockS, relief;
  float random2(vec2 uv) {
    vec3 p = fract(vec3(uv.xyx)*.1031);
    p += dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float noise2(vec2 p) {
    vec2 i=floor(p),f=fract(p); f*=f*(3.-2.*f);
    return mix(mix(random2(i),random2(i+vec2(1.,0.)),f.x),
               mix(random2(i+vec2(0.,1.)),random2(i+vec2(1.)),f.x),f.y);
  }
`;
const terrainShader = {
  vertexShader: `
    varying vec3 world, hill;
    varying float altitude;
    uniform float relief;
    void main() {
      world=(modelMatrix*vec4(position,1.)).xyz;
      hill=normalize(vec3(normal.x,normal.y/relief,normal.z));
      altitude=position.y;
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,
  fragmentShader: `${shared}
    varying vec3 world, hill;
    varying float altitude;
    uniform sampler2D imagery, mask;
    uniform vec2 region, features;
    uniform float satellite, shadows;
    void main() {
      float d=distance(world,cameraPosition);
      vec2 uv=world.xz/region*vec2(1.,-1.)+.5;
      vec3 layers=texture2D(mask,uv).rgb;
      vec3 n=normalize(hill);
      float light=max(dot(n,normalize(vec3(-.59,.66,.54))),0.);
      float grain=noise2(world.xz*4.2)*.55+noise2(world.xz*41.)*.45;
      float h=altitude+(grain-.5)*.24;
      vec3 forest=mix(vec3(.19,.35,.135),vec3(.039,.155,.069),smoothstep(.0,.44,h));
      forest=mix(forest,vec3(.26,.39,.165),smoothstep(1.38,1.92,h));
      forest=mix(forest,vec3(.34,.31,.26),smoothstep(1.82,2.4,h+.45*(1.-n.y)));
      forest=mix(forest,vec3(.96,.97,1.),smoothstep(2.4,2.76,h+.27*(n.y-.51)));
      vec3 photo=texture2D(imagery,uv).rgb*vec3(1.27,1.19,1.08);
      vec3 land=mix(forest,photo,satellite)*(.81+.38*grain);
      land=mix(land,vec3(.04,.40,.55),layers.b*features.y);
      land=mix(land,vec3(.95,.76,.44),layers.g*features.x*.86);
      land*=power*(vec3(.3)+.19*haze+sunshine*mix(.86,1.29*light,shadows));
      if(power<.4) land+=layers.g*vec3(.8,.43,.09)*(.2+.8*grain);
      vec3 surface=land;
      if(layers.r>.15) {
        vec2 p=world.xz*vec2(11.,57.);
        float waves=noise2(p+clockS*.28)+.54*noise2(p*2.9-clockS*.51);
        float shore=smoothstep(.15,.43,layers.r);
        vec3 water=mix(vec3(.024,.55,.49)*power,sea,smoothstep(.41,1.,layers.r));
        water*=.83+waves*.26;
        water+=sunshine*.32*smoothstep(1.05,1.42,waves)*exp(-d*.15);
        water+=.46*power*(1.-smoothstep(.30,.5,layers.r));
        surface=mix(land,water,shore);
      }
      float fog=1.-exp(-density*max(0.,d-.52));
      surface=mix(surface,mix(haze,horizon,smoothstep(9.,61.,d)),fog);
      gl_FragColor=vec4(mix(surface,horizon,smoothstep(40.,56.,d)),1.);
      #include <colorspace_fragment>
    }`,
};

function makeSky(uniforms) {
  const material = new T.ShaderMaterial({
    uniforms, side:T.BackSide, depthWrite:false,
    vertexShader:`varying vec3 dir;
      void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`${shared}
      varying vec3 dir;
      void main() {
        vec3 ray=normalize(dir);
        float rise=smoothstep(-.045,.56,ray.y);
        vec3 col=mix(horizon,zenith,pow(rise,.53));
        float sun=max(0.,dot(ray,normalize(vec3(.94,.21,-.31))));
        col+=sunshine*(pow(sun,60.)*.43+smoothstep(.9991,.99945,sun));
        vec2 uv=ray.xz/(max(.06,ray.y)+.08)*2.1;
        float cloud=noise2(uv+clockS*.01)+.45*noise2(uv*3.)+.17*noise2(uv*7.);
        col=mix(col,horizon,.59*smoothstep(.84,1.32,cloud)*smoothstep(.03,.18,ray.y));
        if(power<.4) col+=.6*step(.997,random2(floor(ray.xy*470.)))*rise;
        if(ray.y<0.) col=mix(col,sea,smoothstep(0.,.26,-ray.y));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
  const sky=new T.Mesh(new T.SphereGeometry(160,32,24),material);
  sky.renderOrder=-1;
  return sky;
}

// A two-sided grade limit lifts the guide over ridges without cutting any
// corners in plan view. Distances are in km, not vertex counts (OSM roads
// and the airborne spline have very different sample spacing).
function routeRibbon(map,course,scale) {
  const {path,height}=course;
  const floor=path.map(p=>map.ground(p.x,p.z)*scale+height*.48);
  const deck=floor.slice();
  for(const direction of [1,-1]) {
    let last=direction===1?0:path.length-1;
    for(let i=last+direction;i>=0&&i<path.length;i+=direction) {
      const gap=Math.abs(path[i].at-path[last].at);
      deck[i]=Math.max(deck[i],deck[last]-.17*gap);
      last=i;
    }
  }
  const smooth=deck.slice();
  for(const direction of [1,-1]) {
    let last=direction===1?0:path.length-1;
    for(let i=last+direction;i>=0&&i<path.length;i+=direction) {
      const gap=Math.abs(path[i].at-path[last].at);
      smooth[i]=T.MathUtils.lerp(smooth[i],smooth[last],Math.exp(-gap/.32));
      last=i;
    }
  }
  return path.flatMap((p,i)=>[p.x,Math.max(floor[i]-.05,smooth[i]),p.z]);
}

function guidance(scene,map) {
  const beacon=new T.Group();
  const ring=new T.Mesh(new T.TorusGeometry(1,.073,10,64),new T.MeshBasicMaterial({color:'#ffad33'}));
  const rim=new T.Mesh(new T.TorusGeometry(1.105,.025,6,64),new T.MeshBasicMaterial({color:'#fff9e4'}));
  const stem=new T.Mesh(new T.CylinderGeometry(.012,.026,1,8),new T.MeshBasicMaterial({color:'#ffdb87'}));
  beacon.add(ring,rim,stem);
  const line=new T.Group();
  scene.add(beacon,line);
  let course, scale;
  function trace(next,level) {
    for (const mesh of line.children) {mesh.geometry.dispose();mesh.material.dispose();}
    line.clear();
    course=next;scale=level;
    const path=routeRibbon(map,course,level);
    for(const [color,linewidth] of [['#373021',7],['#ffcc52',4]]) {
      const geometry=new LineGeometry().setPositions(path);
      const material=new LineMaterial({color,linewidth,depthWrite:false,transparent:true,opacity:.94});
      const mesh=new Line2(geometry,material);
      mesh.renderOrder=line.children.length+1;
      line.add(mesh);
    }
  }
  return (state,settings,photo)=>{
    const {pilot,course:route}=state;
    const goal=state.goal();
    if(route!==course||settings.scale!==scale) trace(route,settings.scale);
    line.visible=!photo && settings.route && state.mode!=='done';
    beacon.visible=!photo && !!goal && settings.route;
    if(!beacon.visible) return;
    beacon.position.set(goal.x,map.ground(goal.x,goal.z)*scale,goal.z);
    beacon.rotation.y=Math.atan2(pilot.x-goal.x,pilot.z-goal.z);
    const span=clamp(route.height*.39,.062,.36);
    ring.scale.setScalar(span);rim.scale.setScalar(span);
    ring.position.y=rim.position.y=route.height;
    stem.scale.y=route.height-span;
    stem.position.y=stem.scale.y*.5;
  };
}

function labels(host, map) {
  const elements=Array.from({length:6},()=>{
    const el=document.createElement('span');
    el.className='landmark';host.append(el);
    return el;
  });
  const pos=new T.Vector3();
  return (camera,state,settings)=>{
    const {clientWidth:w,clientHeight:h}=host;
    const goal=state.goal(),rects=[];
    const sites=settings.labels?[...map.cities]:[];
    if(goal&&settings.route) sites.unshift(goal);
    for(const p of sites) {
      if(rects.length===elements.length) break;
      const current=p===goal;
      const y=map.ground(p.x,p.z)*settings.scale;
      const d=Math.hypot(p.x-state.pilot.x,p.z-state.pilot.z);
      if(d<.16 || d>(current?45:24)) continue;
      pos.set(p.x,y+(current?state.course.height*1.52:.16),p.z).project(camera);
      if(pos.z>1 || pos.z<0) continue;
      const x=(pos.x*.5+.5)*w, top=(.5-pos.y*.5)*h;
      const width=Math.min(p.name.length*7+40,w*.57);
      if(x<width/2||x>w-width/2||top<90||top>h*.73) continue;
      if(w<=760 && top<Math.max(205,95+w*.23)) continue;
      if(top<h*.38&&(x-width/2<w*.42||x+width/2>w*.79)) continue;
      if(!current && x>w*.33&&x<w*.67&&top>h*.52) continue;
      if(rects.some(b=>Math.abs(b.x-x)<(width+b.width)/2+12 && Math.abs(b.top-top)<43)) continue;
      const el=elements[rects.length];
      el.classList.toggle('target',current);
      const label=current?`${String.fromCharCode(66+state.index)} · ${p.name}`:p.name;
      if(el.textContent!==label) el.textContent=label;
      el.style.transform=`translate(${Math.round(x)}px,${Math.round(top)}px) translate(-50%,-100%)`;
      rects.push({x,top,width});
    }
    elements.forEach((el,i)=>{el.hidden=i>=rects.length;});
  };
}

// Find a view corridor over the next ridge, including the flanks near the
// camera. A single target sample can put a steep face across the whole sky.
function corridor(map,p,front,scale) {
  const reach=Math.hypot(front.x-p.x,front.z-p.z);
  const dx=(front.x-p.x)/reach,dz=(front.z-p.z)/reach;
  let floor=0;
  for(let i=1;i<=52;i++) {
    const d=i*.19;
    const x=p.x+dx*d,z=p.z+dz*d;
    const width=Math.min(.48,d*.18);
    const hill=Math.max(map.ground(x,z),map.ground(x+dz*width,z-dx*width),
      map.ground(x-dz*width,z+dx*width));
    floor=Math.max(floor,hill*scale-d*.085+Math.min(p.agl,.55)*Math.exp(-d*.48));
  }
  return floor;
}

function followCamera(camera,map) {
  let y=0,pitch=0,previous;
  return ({pilot:p,elapsed},scale,bird,reduced)=>{
    const {x,z,heading,agl,bank}=p;
    const target=map.ground(x,z)*scale+agl;
    const pose=chase({lngLat:map.ll(p),altitudeM:target*1000,headingDeg:heading*180/Math.PI},1);
    const back=map.point(pose.camera),front=map.point(pose.lookAt);
    const dist=bird?clamp(agl/.87,.28,1.35):0;
    const cx=T.MathUtils.lerp(x,back.x,dist),cz=T.MathUtils.lerp(z,back.z,dist);
    const base=map.ground(cx,cz)*scale;
    const ridge=corridor(map,p,front,scale);
    const desired=Math.max(target+(pose.cameraAltitudeM*.001-target)*dist,
      base+agl*.8,ridge);
    const dt=previous===undefined||elapsed<=previous?0:elapsed-previous;
    previous=elapsed;
    const alpha=dt?1-Math.exp(-dt*(desired>y?4.6:1.55)):1;
    y=Math.max(base+.16,target,T.MathUtils.lerp(y,desired,alpha));
    const aim=-.25+clamp((ridge-target)*.105,-.095,.115);
    pitch=T.MathUtils.lerp(pitch,aim,dt?1-Math.exp(-dt*2.5):1);
    camera.position.set(cx,y,cz);
    camera.rotation.set(pitch,-heading,reduced?0:-bank*.07,'YXZ');
    camera.updateMatrixWorld();
  };
}

export async function landscape(host,map) {
  const coarse=matchMedia('(pointer:coarse)').matches;
  const constrained=coarse||navigator.deviceMemory<=4||navigator.hardwareConcurrency<=4;
  const renderer=new T.WebGLRenderer({antialias:!constrained,powerPreference:'high-performance'});
  const maxRatio=Math.min(devicePixelRatio,constrained?1.1:1.5);
  renderer.setPixelRatio(maxRatio);
  renderer.autoClear=false;
  host.append(renderer.domElement);
  const scene=new T.Scene(),foreground=new T.Scene();
  const camera=new T.PerspectiveCamera(59,1,.008,220);
  const lens=new T.PerspectiveCamera(50,1,.01,8);
  const u={clockS:{value:0},relief:{value:3},density:{value:.04},power:{value:1},
    region:{value:new T.Vector2(map.width,map.depth)},imagery:{value:map.imagery},mask:{value:map.mask},
    features:{value:new T.Vector2(1,1)},satellite:{value:.85},shadows:{value:1}};
  const shades=['zenith','horizon','sunshine','haze','sea'];
  for(const key of shades) u[key]={value:new T.Color()};
  const sky=makeSky(u);
  const tiles=terrainTiles(map,new T.ShaderMaterial({...terrainShader,uniforms:u}));
  const sun=new T.DirectionalLight('#fff8e0',2.2);
  sun.position.set(-5,8,2);
  const ambient=new T.HemisphereLight('#fff5df','#9fbac8',1.57);
  scene.add(tiles.group,sky,sun,ambient);
  const city=cityBlocks(scene,map);
  const guide=guidance(scene,map);
  const landmarks=labels(host,map);
  const follow=followCamera(camera,map);
  const eagle=await loadEagle().catch(error=>{
    console.warn('Using procedural plumage:',error.message);return makeEagle();
  });
  const edge=new T.DirectionalLight('#ffdf9a',3.3);
  edge.position.set(1,1,-2);
  foreground.add(eagle.body,sun.clone(),ambient.clone(),edge);
  let slowFrames=0;
  function adaptResolution(dt) {
    const ratio=renderer.getPixelRatio();
    if(ratio<=.64) return;
    slowFrames=dt>.062?slowFrames+1:Math.max(0,slowFrames-1);
    if(slowFrames<6) return;
    renderer.setPixelRatio(Math.max(.64,ratio*.78));
    slowFrames=0;
  }
  function resize() {
    renderer.setSize(host.clientWidth,host.clientHeight,false);
    camera.aspect=lens.aspect=host.clientWidth/host.clientHeight;
    camera.updateProjectionMatrix();lens.updateProjectionMatrix();
    eagle.body.scale.setScalar(Math.min(.238,.308*lens.aspect));
  }
  resize();
  window.addEventListener('resize',resize);
  let settings;
  function configure(options) {
    settings=options;
    const {hour,weather,scale,bird,surface,roads,rivers,relief}=settings;
    const palette=climates[hour];
    shades.forEach((name,i)=>u[name].value.set(palette[i]));
    u.power.value=palette[5];
    u.density.value={clear:.039,mist:.089,fog:.21}[weather];
    u.features.value.set(+roads,+rivers);
    u.satellite.value={schematic:.52,terrain:.13,satellite:.91}[surface];
    u.shadows.value=relief?1:.18;
    tiles.group.scale.y=u.relief.value=scale;
    sun.color.copy(u.sunshine.value);
    ambient.intensity=1.57*palette[5];
    scene.fog=new T.FogExp2(u.haze.value,u.density.value*1.65);
    eagle.body.visible=bird;
    map.paint(settings);
  }
  function draw(state,reduced,photo=false) {
    const {pilot,elapsed}=state;
    const time=reduced?0:elapsed;
    const {bank,roll}=pilot;
    follow(state,settings.scale,settings.bird,reduced);
    sky.position.copy(camera.position);
    u.clockS.value=time;
    tiles.adapt(pilot);
    city(pilot,settings.scale,settings.buildings);
    guide(state,settings,photo);
    landmarks(camera,state,settings);
    eagle.body.position.set(0,-.238+Math.sin(time*2.7)*.008,-1.58);
    eagle.soar(time,bank,reduced?0:roll,state.controls.boost());
    renderer.clear();
    renderer.render(scene,camera);
    renderer.clearDepth();
    if(settings.bird) renderer.render(foreground,lens);
  }
  return {draw,configure,renderer,adaptResolution};
}
