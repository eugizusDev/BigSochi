import * as T from './three.webgpu.min.js';

const {Fn,If,uniform,texture,uv,vec2,vec3,vec4,float,mix,smoothstep,dot}=T.TSL;

// A centred eight-sample pattern. Project the rigid landscape back into
// the previous camera without writing per-vertex velocities for every tree.
// The flight rig joins the terrain pass only while landing, sitting or taking off.
const jitter=[[1,-3],[-1,3],[5,1],[-3,-5],[-5,5],[-7,-1],[3,7],[7,-7]];

// Estimate the local horizon in two perpendicular slices. Opposite slopes
// cancel on a plane, and a depth discontinuity larger than a nearby building
// cannot cast a halo on a distant hillside. Rotate the cross over TAA frames.
function contact(scene,tap,depth,params,cross,limit) {
  const visibility=float(1).toVar();
  If(depth.lessThan(3),()=>{
    const a=cross.xy,b=vec2(cross.y.negate(),cross.x);
    const step=vec2(1/scene.width,1/scene.height);
    const read=delta=>texture(scene.depthTexture,tap.add(delta.mul(step)).min(limit));
    const samples=vec4(read(a),read(a.negate()),read(b),read(b.negate()));
    const delta=depth.sub(samples.mul(params.x).add(params.y).max(.001).reciprocal());
    const radius=depth.mul(cross.z);
    const elevation=delta.div(delta.mul(delta).add(radius.mul(radius)).sqrt());
    const pairs=elevation.xz.add(elevation.yw).sub(.07).saturate();
    const range=delta.xz.abs().max(delta.yw.abs());
    const nearby=smoothstep(.014,.047,range).oneMinus();
    const occlusion=dot(pairs,nearby).mul(.245).mul(smoothstep(1.7,3,depth).oneMinus());
    visibility.assign(occlusion.oneMinus());
  });
  return visibility;
}

function resolvePass(scene,history,clipToLast,depthParams,retention,offset,cross,windowSize) {
  const {width:w,height:h}=scene;
  const texel=vec2(1/w,1/h);
  const material=new T.NodeMaterial();
  material.depthTest=material.depthWrite=false;
  material.fragmentNode=Fn(()=>{
    const here=uv();
    // History stays on the presentation grid. When the landscape renders at
    // lower resolution, pick its closest jittered sample for this output pixel.
    const limit=windowSize.sub(.5).mul(texel);
    const source=here.mul(windowSize).sub(offset);
    const tap=source.floor().add(.5).mul(texel).min(limit);
    const z=texture(scene.depthTexture,tap);
    const depth=depthParams.x.mul(z).add(depthParams.y).max(.001).reciprocal();
    const clip=vec4(here.mul(vec2(2,-2)).add(vec2(-1,1)),z,1);
    const old=clipToLast.mul(clip);
    const coords=old.xy.div(old.w.max(.0001)).mul(vec2(.5,-.5)).add(.5);
    const saved=texture(history.texture,coords);
    const previousDepth=old.w.mul(depth);
    const mismatch=saved.a.sub(previousDepth).abs().div(previousDepth.max(.01));
    const motion=coords.sub(here).mul(vec2(history.width,history.height)).length();
    const inside=coords.sub(.5).abs().lessThan(vec2(.5)).all().and(old.w.greaterThan(0));
    const unstable=smoothstep(.008,.075,mismatch).mul(smoothstep(.12,1.1,motion));
    const trust=unstable.oneMinus().mul(retention)
      .mul(mix(1,.46,smoothstep(3,56,motion)));
    const sample=(x,y)=>texture(scene.texture,tap.add(vec2(x/w,y/h)).min(limit)).rgb;
    const center=sample(0,0),n=sample(0,-1),s=sample(0,1),e=sample(1,0),w0=sample(-1,0);
    // Clip history to the current neighbourhood before combining it. A newly
    // exposed roof or a moving beacon must not leave a trail over the valley.
    const lo=center.min(n.min(s)).min(e.min(w0)),hi=center.max(n.max(s)).max(e.max(w0));
    const keep=inside.select(trust,0);
    const soft=texture(scene.texture,source.mul(texel).min(limit)).rgb;
    const current=mix(center,soft,keep.oneMinus().mul(windowSize.x.lessThan(w).select(1,0)));
    const visibility=contact(scene,tap,depth,depthParams,cross,limit);
    const past=saved.rgb.clamp(lo.mul(visibility),hi);
    const colour=mix(current.mul(visibility),past,keep);
    return vec4(colour,depth);
  })();
  return new T.QuadMesh(material);
}

// Apply this once in linear colour on both renderers, before tone mapping.
export function sightColour(rgb,sight) {
  const mono=vec3(.8,.9,1.06).mul(dot(rgb,vec3(.3,.55,.15)));
  const edge=smoothstep(.27,.72,uv().sub(.5).length());
  return mix(rgb,mono,sight.mul(.88)).mul(edge.mul(sight).mul(.46).oneMinus());
}

function outputPass(renderer,history,scene,sight,crop,bird) {
  const {width:w,height:h}=history;
  const result=Fn(()=>{
    const sample=(x,y)=>texture(history.texture,uv().add(vec2(x/w,y/h))).rgb;
    const c=sample(0,0);
    const laplacian=c.sub(sample(-1,0).add(sample(1,0)).add(sample(0,-1)).add(sample(0,1)).mul(.25));
    const sharp=c.add(laplacian.clamp(-.065,.065).mul(mix(.43,.75,sight))).max(0);
    const land=sightColour(sharp,sight);
    const at=uv().mul(crop.xy).add(crop.zw);
    const eagle=texture(scene.texture,at);
    const show=at.sub(.5).abs().lessThan(vec2(.5)).all().select(bird,0);
    // MS-free 2x2 supersampling of the opaque feathers against a transparent
    // black clear gives premultiplied colour at the filtered silhouette.
    return vec4(land.mul(eagle.a.mul(show).oneMinus()).add(eagle.rgb.mul(show)),1);
  })();
  return new T.RenderPipeline(renderer,result);
}

function targets(renderer,width,height,sight) {
  const scene=new T.RenderTarget(width,height,{type:T.HalfFloatType,depthTexture:new T.DepthTexture(width,height,T.FloatType)});
  const windowSize=uniform(new T.Vector2(width,height));
  const history=[0,1].map(()=>new T.RenderTarget(width,height,{type:T.HalfFloatType,depthBuffer:false}));
  const clipToLast=uniform(new T.Matrix4()),depthParams=uniform(new T.Vector2()),retention=uniform(0);
  const crop=uniform(new T.Vector4()),bird=uniform(0),offset=uniform(new T.Vector2()),cross=uniform(new T.Vector3());
  for(const rt of history) renderer.initRenderTarget(rt);
  const resolve=history.map(t=>resolvePass(scene,t,clipToLast,depthParams,retention,offset,cross,windowSize));
  const output=history.map(t=>outputPass(renderer,t,scene,sight,crop,bird));
  return {scene,history,resolve,output,crop,bird,clipToLast,depthParams,retention,offset,cross,width,height,windowSize,dispose() {
    for(const pass of resolve) pass.material.dispose();
    for(const pass of output) pass.dispose();
    for(const rt of history) rt.dispose();
    scene.dispose();
  }};
}

// Reuse the scene attachment after the temporal resolve. The chase camera
// always frames the wings centrally. Give aerobatics the entire field.
function foregroundPass(renderer,buffers,foreground,lens,show,full) {
  buffers.bird.value=+show;
  if(!show) return;
  const sx=full||buffers.scene.width<buffers.scene.height?1:2,sy=full?1:2;
  buffers.crop.value.set(sx,sy,(1-sx)*.5,(1-sy)*.64);
  const m=lens.projectionMatrix.elements;
  m[0]*=sx;m[5]*=sy;m[8]*=sx;m[9]=m[9]*sy-.28*(sy-1);
  lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
  renderer.setRenderTarget(buffers.scene);
  renderer.render(foreground,lens);
  lens.updateProjectionMatrix();
}

export function temporal(renderer,sight) {
  const size=new T.Vector2(),previous=new T.Matrix4();
  let buffers,frame=0,actor,config,lastPhoto,lastMode,scale=1;
  renderer.setClearColor(0,0);
  function draw(scene,camera,foreground,lens,state,settings,photo) {
    const {x:width,y:height}=renderer.getDrawingBufferSize(size);
    if(buffers?.width!==width||buffers?.height!==height) {
      buffers?.dispose();
      buffers=targets(renderer,width,height,sight);
      frame=0;
    }
    // Scale only the viewport. Keep the same attachments, bind groups and
    // reprojectable history through every resolution change. The bird and
    // the eight samples of a photograph always get the full output grid.
    const renderScale=photo?1:scale;
    const w=Math.max(1,Math.round(width*renderScale)),h=Math.max(1,Math.round(height*renderScale));
    buffers.windowSize.value.set(w,h);
    buffers.scene.viewport.set(0,0,w,h);
    if(actor!==state.pilot||config!==settings||photo!==lastPhoto||lastMode!==state.mode&&state.mode!=='flying') frame=0;
    actor=state.pilot;config=settings;lastPhoto=photo;lastMode=state.mode;
    const {history,clipToLast,depthParams,retention,resolve,output,offset,cross}=buffers;
    const aspect=camera.aspect;
    const inv=camera.projectionMatrixInverse;
    if(frame===0||photo) clipToLast.value.identity();
    else clipToLast.value.copy(previous).multiply(camera.matrixWorld).multiply(inv);
    depthParams.value.set(inv.elements[11],inv.elements[15]);
    previous.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    // For a photo, accumulate one complete sequence at a frozen simulation
    // time. No gameplay overlays or pixels from the preceding live frame.
    const samples=photo?jitter.length:1;
    for(let i=0;i<samples;i++) {
      const [x,y]=jitter[frame%jitter.length];
      const angle=frame*Math.PI*5/16,radius=1.6+(frame%4)*1.3;
      cross.value.set(Math.round(Math.cos(angle)*radius),Math.round(Math.sin(angle)*radius),2*radius*inv.elements[5]/h);
      retention.value=Math.min(photo?.9:.81,frame/(frame+1));
      offset.value.set(x/16,y/16);
      camera.setViewOffset(w,h,x/16,y/16,w,h);
      renderer.setRenderTarget(buffers.scene);
      renderer.render(scene,camera);
      renderer.setRenderTarget(history[1-frame%2]);
      resolve[frame%2].render(renderer);
      frame++;
    }
    camera.aspect=aspect;
    camera.clearViewOffset();
    buffers.scene.viewport.set(0,0,width,height);
    foregroundPass(renderer,buffers,foreground,lens,settings.bird&&!state.perch,!!state.figure);
    renderer.setRenderTarget(null);
    output[frame%2].render();
  }
  return {draw,invalidate(){frame=0;},setScale(value){scale=value;},
    get scale(){return scale;},get dirty(){return frame<jitter.length;}};
}
