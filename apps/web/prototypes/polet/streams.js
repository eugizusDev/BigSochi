import * as T from './three.webgpu.min.js';
import { emptyColumns, blendColumns, liftTuning } from './soaring.js';

const {uniform,uniformArray,vec2,vec3,vec4,hash,positionGeometry,instanceIndex,varying,
  cameraPosition,cameraViewMatrix,cameraProjectionMatrix,smoothstep}=T.TSL;

// Six world-locked spirals and a smaller veil in the local updraft. Use the
// flight clock (not the GPU clock), so a paused photo holds every mote still.
export function streams(scene,u) {
  const slots=Array.from({length:6},()=>new T.Vector4());
  const columns=uniformArray(slots);
  const breeze=uniform(new T.Vector2()),localLift=uniform(0),pixel=uniform(0);
  const plane=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2));
  plane.instanceCount=6*110+160;
  const id=instanceIndex.toFloat(),local=id.greaterThanEqual(660);
  const rnd=seed=>hash(id.add(seed*997));
  const base=columns.element(id.div(110).min(5).toInt());
  const t=rnd(1).add(u.clock.mul(rnd(2).mul(.012).add(.016))).fract();
  const radius=rnd(3).sqrt().mul(liftTuning.radiusM/1000).mul(t.mul(.4).add(.5));
  const angle=rnd(4).mul(Math.PI*2).add(u.clock.mul(.22));
  const drift=vec2(angle.cos(),angle.sin()).mul(radius).add(breeze.mul(t).mul(.0075));
  const pos=base.xyz.add(vec3(drift.x,t.mul(liftTuning.topM/1000),drift.y));
  const d=pos.sub(cameraPosition).length();
  const level=smoothstep(.02,.09,d).mul(smoothstep(2.28,3.8,d).oneMinus())
    .mul(smoothstep(0,.12,t)).mul(smoothstep(.75,1,t).oneMinus()).mul(base.w);
  const wind=vec3(breeze.x,26,breeze.y).mul(u.clock).mul(.001);
  const rel=vec3(rnd(5),rnd(6),rnd(7)).add(wind.sub(cameraPosition).div(.304)).fract().sub(.5).mul(.304);
  const distance=rel.length();
  const lift=smoothstep(.012,.04,distance).mul(smoothstep(.09,.152,distance).oneMinus()).mul(localLift);
  const view=cameraViewMatrix.mul(vec4(local.select(rel.add(cameraPosition),pos),1));
  const size=local.select(.00032,.0036).max(view.z.negate().mul(pixel).mul(2.3));
  const mat=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,fog:false});
  mat.vertexNode=cameraProjectionMatrix.mul(vec4(view.xy.add(positionGeometry.xy.mul(size)),view.zw));
  const soft=smoothstep(.14,1,varying(positionGeometry.xy).length()).oneMinus();
  mat.colorNode=vec3(1.7,1.05,.34).mul(u.sight.add(1));
  mat.opacityNode=soft.mul(varying(local.select(lift,level))).mul(.84);
  const mesh=new T.Mesh(plane,mat);
  mesh.frustumCulled=false;mesh.renderOrder=25;
  scene.add(mesh);
  let actor,previous,active;
  return (state,camera,settings,hide,height)=>{
    mesh.visible=false;
    if(hide||!settings.streams||state.perch) {actor=null;return false;}
    const reset=actor!==state.pilot;
    if(reset) active=emptyColumns(6);
    const incoming=state.columns.map(({thermal:p,strength})=>({...p,strength,id:`${p.x}/${p.z}`}));
    active=blendColumns(active,incoming,reset||state.mode==='ready'?1:state.motionTime-previous);
    actor=state.pilot;previous=state.motionTime;
    active.forEach(({column:c,level},i)=>{
      if(c) slots[i].set(c.x/1000,c.groundM*settings.scale/1000,c.z/1000,c.strength*level);
      else slots[i].set(0,0,0,0);
    });
    breeze.value.set(state.wind.x,state.wind.z);
    localLift.value=Math.min(1,state.liftMs/(liftTuning.slopeMs*.6));
    pixel.value=2*Math.tan(camera.fov*Math.PI/360)/height*(1+state.sight*.65);
    mesh.visible=localLift.value>.01||slots.some(v=>v.w>0);
    return mesh.visible;
  };
}
