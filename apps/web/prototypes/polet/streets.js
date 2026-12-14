import * as T from './three.webgpu.min.js';

const {attribute,vec2,vec4,positionGeometry,uniform,varying,smoothstep,texture}=T.TSL;

// Each OSM way starts with X, Z, segment count, width (all distances in
// decimetres) and flags. Index just the bounds; decode the deltas into map
// paths or GPU instances only for the neighbourhood being viewed.
export function streetIndex(buffer) {
  if(!buffer) return null;
  const data=new DataView(buffer),cells=new Map(),bridges=[];
  for(let i=0;i<data.byteLength;) {
    if(i+12>data.byteLength) return null;
    let x=data.getInt32(i,true),z=data.getInt32(i+4,true);
    const end=i+12+4*data.getUint16(i+8,true);
    if(end>data.byteLength||end===i+12||!data.getUint8(i+10)) return null;
    const key=Math.floor(x/20000)*256+Math.floor(z/20000);
    if(!cells.has(key)) cells.set(key,{rows:[],left:x,right:x,top:z,bottom:z});
    const cell=cells.get(key);
    cell.rows.push(i);
    const flags=data.getUint8(i+11);
    const bridge=flags&4?{width:data.getUint8(i+10)/10,flags,length:0,points:[]}:null;
    for(let j=i+12;;j+=4) {
      cell.left=Math.min(x,cell.left);cell.right=Math.max(x,cell.right);
      cell.top=Math.min(z,cell.top);cell.bottom=Math.max(z,cell.bottom);
      if(bridge) {
        const prev=bridge.points.at(-1),a=x/10000,b=z/10000;
        const distance=prev?Math.hypot(a-prev.x,b-prev.z):0;
        const steps=Math.max(1,Math.ceil(distance/.022));
        for(let k=1;k<=steps;k++) {
          const t=k/steps;
          bridge.points.push({x:prev?prev.x+(a-prev.x)*t:a,z:prev?prev.z+(b-prev.z)*t:b,
            at:bridge.length+distance*t});
        }
        bridge.length+=distance;
      }
      if(j===end) break;
      x+=data.getInt16(j,true);z+=data.getInt16(j+2,true);
    }
    if(bridge&&bridge.length>.012) bridges.push(bridge);
    i=end;
  }
  function visit(cell,start,step) {
    for(const i of cell.rows) {
      let x=data.getInt32(i,true),z=data.getInt32(i+4,true);
      const end=i+12+4*data.getUint16(i+8,true);
      start(x/10,z/10,data.getUint8(i+10)/10,data.getUint8(i+11));
      for(let j=i+12;j<end;j+=4) {
        x+=data.getInt16(j,true);z+=data.getInt16(j+2,true);
        step(x/10,z/10);
      }
    }
  }
  const visible=(x,z,w,h)=>[...cells.values()].filter(c=>
    c.left<=(x+w)*10000+200&&c.right>=(x-w)*10000-200&&
    c.top<=(z+h)*10000+200&&c.bottom>=(z-h)*10000-200);
  return cells.size?{visit,visible,bridges}:null;
}

function paths(cell,network) {
  const groups=new Map();
  let path;
  network.visit(cell,(x,z,width,flags)=>{
    const key=Math.round(width*10)*256+flags;
    if(!groups.has(key)) groups.set(key,{width,flags,line:new Path2D()});
    path=groups.get(key).line;
    path.moveTo(x,z);
  },(x,z)=>path.lineTo(x,z));
  return [...groups.values()];
}

export function drawStreets(ctx,map,view,scale) {
  const {width:w,height:h}=ctx.canvas;
  if(!map.ways||!map.style.roads||w/scale>=10) return;
  const cells=map.ways.visible(view.x,view.z,w/scale/2,h/scale/2);
  const lines=cells.flatMap(c=>c.paths??=paths(c,map.ways));
  const k=scale/1000,sat=map.style.surface==='satellite';
  ctx.save();
  ctx.setTransform(k,0,0,k,w/2-view.x*scale,h/2-view.z*scale);
  ctx.lineJoin=ctx.lineCap='round';
  ctx.globalAlpha=Math.min(1,(10-w/scale)/4)*(sat?.72:.94);
  for(const bridge of [0,4]) {
    for(const outline of [true,false]) for(const {width,flags,line} of lines) {
      if((flags&4)!==bridge) continue;
      if((flags&1)&&w/scale>5) continue;
      ctx.strokeStyle=outline?(bridge?'#315160':'#453f3866'):(flags&1)?'#e5d7ac':width>=7?'#ffc974':'#fff3d4';
      ctx.lineWidth=Math.max(.95/k,width)+(outline?(bridge?3:1.45)/k:0);
      ctx.stroke(line);
    }
  }
  ctx.restore();
}

// Bake a moving 1 m/texel street plan at most once per 768 m of flight.
// One instanced quad per segment; max blending rounds joins and keeps a
// junction free of internal kerbs. The terrain itself receives the paint,
// so it never floats over a slope or fights with its depth buffer.
const span=3.072,step=span/4;

function strokeMaterial(center,webgpu) {
  const mat=new T.NodeMaterial();
  mat.depthTest=mat.depthWrite=false;
  mat.side=T.DoubleSide;
  mat.blending=T.CustomBlending;
  // r185's WebGL backend only maps the add and subtract equations. Use the
  // union of the two coverages (a + b - ab) there, including for footpaths.
  mat.blendEquation=webgpu?T.MaxEquation:T.AddEquation;
  mat.blendDst=T.OneFactor;
  mat.blendSrc=webgpu?T.OneFactor:T.OneMinusDstColorFactor;
  mat.blendSrcAlpha=webgpu?T.OneFactor:T.OneMinusDstAlphaFactor;
  const line=attribute('endpoints','vec4'),info=attribute('paint','vec4');
  const delta=line.zw.sub(line.xy),length=delta.length(),axis=delta.div(length.max(.001));
  const pad=info.x.add(3);
  const along=positionGeometry.x.mul(length.add(pad.mul(2))).add(length.mul(.5));
  const across=positionGeometry.y.mul(2).mul(pad);
  const p=line.xy.add(axis.mul(along)).add(vec2(axis.y.negate(),axis.x).mul(across));
  mat.vertexNode=vec4(p.mul(.001).sub(center).mul(vec2(2/span,-2/span)),0,1);
  const local=varying(vec4(along,across,length,info.x));
  const paint=varying(info.yzw);
  const cap=local.x.sub(local.x.clamp(0,local.z));
  const edge=vec2(cap,local.y).length().sub(local.w);
  const body=smoothstep(-.58,.58,edge).oneMinus();
  const walk=paint.z.max(0),track=paint.z.negate().max(0);
  const kerb=smoothstep(.23,1.65,edge).oneMinus();
  const lanes=paint.y.abs().max(1);
  const laneWidth=local.w.mul(2).div(lanes);
  const lane=local.y.add(local.w).div(laneWidth);
  const offset=lane.sub(lane.round().clamp(1,lanes.sub(1).max(1))).abs().mul(laneWidth);
  const stripe=smoothstep(.05,.77,offset).oneMinus().mul(lanes.greaterThan(1).select(1,0));
  const shoulder=smoothstep(0,.69,edge.add(.54).abs()).oneMinus().mul(smoothstep(2.9,4.2,local.w));
  const dash=local.x.add(paint.x).div(10).fract().sub(.5).abs();
  const divider=smoothstep(.06,.68,local.y.abs()).oneMinus().mul(paint.y.greaterThanEqual(4).select(1,0));
  const apron=smoothstep(.18,.31,dash).mul(.81).add(.13);
  const ink=stripe.mul(smoothstep(.115,.23,dash).oneMinus()).max(shoulder.mul(T.TSL.mix(.53,apron,track))).max(divider)
    .mul(smoothstep(0,.6,cap.abs()).oneMinus());
  mat.fragmentNode=vec4(body.mul(walk.oneMinus()),kerb.mul(walk.oneMinus()),ink,body.mul(walk));
  return mat;
}

function roadMesh(cell,network,material) {
  const ends=[],paint=[];
  let x,z,half,phase,marked,walk;
  network.visit(cell,(a,b,width,flags)=>{
    x=a;z=b;half=width/2;phase=0;walk=flags&128?-1:flags&1;
    const lanes=(flags>>3&7)||((flags&2)?2:0);
    marked=flags&64?-lanes:lanes;
  },(a,b)=>{
    ends.push(x,z,a,b);
    paint.push(half,phase,marked,walk);
    phase=(phase+Math.hypot(a-x,b-z))%10;
    x=a;z=b;
  });
  const geometry=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1));
  geometry.setAttribute('endpoints',new T.InstancedBufferAttribute(new Float32Array(ends),4));
  geometry.setAttribute('paint',new T.InstancedBufferAttribute(new Float32Array(paint),4));
  geometry.instanceCount=ends.length/4;
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=false;
  return mesh;
}

export function roadWindow(renderer,network) {
  if(!network) return null;
  const center=uniform(new T.Vector2()),scene=new T.Scene(),camera=new T.OrthographicCamera();
  const target=new T.RenderTarget(3072,3072,{depthBuffer:false});
  const mat=strokeMaterial(center,renderer.backend.isWebGPUBackend),previous=new T.Color();
  let key,segments;
  function update(p) {
    const x=Math.round(p.x/step)*step,z=Math.round(p.z/step)*step;
    if(key===`${x},${z}`) return;
    key=`${x},${z}`;
    center.value.set(x,z);
    const cells=network.visible(x,z,span/2,span/2);
    if(segments===0&&!cells.length) return;
    scene.clear();segments=0;
    for(const c of cells) {
      c.mesh??=roadMesh(c,network,mat);
      scene.add(c.mesh);
      segments+=c.mesh.geometry.instanceCount;
    }
    const dest=renderer.getRenderTarget(),alpha=renderer.getClearAlpha();
    renderer.getClearColor(previous);
    renderer.setClearColor(0,0);
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    renderer.setRenderTarget(dest);
    renderer.setClearColor(previous,alpha);
  }
  const sample=p=>texture(target.texture,p.sub(center).div(span).add(.5)).level(0);
  return {update,sample,get segments(){return segments;}};
}
