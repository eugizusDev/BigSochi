import * as T from './three.webgpu.min.js';
import { BLEND_KM } from './flight/range.js';

const {Fn,If,Loop,uniform,vec2,vec3,vec4,float,uv,texture,mix,smoothstep,dot,outputStruct}=T.TSL;

export function coreWeight(p,extent) {
  const gap=extent.mul(.5).sub(p.abs());
  return smoothstep(0,BLEND_KM,gap.x.min(gap.y));
}

// Explicit LOD works in both vertex and fragment stages, including in divergent
// branches. Decode *after* filtering: the packed height is a linear dot product.
const read=(tex,at)=>texture(tex,at).level(0);
const metres=rgb=>dot(rgb.rg,vec2(65280,255));

function surveyNode({grid:g,ring,base,atlas,slots,focus,radius},local) {
  const side=g.tile, step=vec2(g.stepX,g.stepY);
  const coarseSize=vec2(base.image.width,base.image.height);
  const decode=c=>local?vec3(metres(c).add(c.b.mul(255/256)),0,.5):vec3(metres(c),c.ba);
  const coarse=p=>decode(read(base,p.div(step).add(.5).div(coarseSize)));
  function sample(p,fade) {
    const tile=p.div(side).floor();
    const slot=tile.mod(ring);
    let address=slot.add(.5).div(ring);
    if(g.blendSamples) {
      // The centre of the stencil owns the interior. Stretch the end
      // intervals across the same margins as heightField.weightAt().
      const q=p.sub(tile.mul(side)),band=g.blendSamples;
      const blend=q.div(band).saturate().add(q.sub(side-1-band).div(band).saturate());
      address=slot.mul(3).add(blend).add(.5).div(3*ring);
    }
    const record=read(slots,address);
    const valid=record.rg.mul(255).sub(1).sub(tile).abs();
    const weight=valid.x.max(valid.y).lessThan(.5).select(record.b,0);
    const pixel=slot.mul(side).add(p.sub(tile.mul(side)));
    const fine=decode(read(atlas,pixel.add(.5).div(side*ring)));
    return mix(coarse(p),fine,weight.mul(fade));
  }
  return Fn(([xz])=>{
    const p=xz.sub(vec2(g.x,g.z)).div(vec2(g.dx,g.dz)).clamp(vec2(0),vec2(g.cols-1,g.rows-1)).toVar();
    const fade=smoothstep(radius*.75,radius,xz.sub(focus).length()).oneMinus().toVar();
    const inner=p.mod(side);
    const value=vec3(0).toVar();
    // Inside a slot the hardware bilinear filter is exact. Across a slot
    // boundary each tap must validate its own owner and blend weight.
    If(inner.x.max(inner.y).lessThan(side-1),()=>{
      value.assign(sample(p,fade));
    }).Else(()=>{
      const start=p.floor(),f=p.fract();
      const row=y=>mix(sample(start.add(vec2(0,y)),fade),sample(start.add(vec2(1,y)),fade),f.x);
      value.assign(mix(row(0),row(1),f.y));
    });
    return value;
  });
}

export function elevationNode(relief,extent) {
  const local=surveyNode(relief.local,true),region=surveyNode(relief.region,false);
  return Fn(([p])=>{
    const weight=coreWeight(p,extent).toVar();
    const result=vec3(0).toVar();
    If(weight.lessThan(1),()=>{result.assign(region(p));});
    If(weight.greaterThan(0),()=>{result.assign(mix(result,local(p),weight));});
    return result;
  });
}

function pass(resolution,fragment,count=1) {
  const target=new T.RenderTarget(resolution,resolution,{depthBuffer:false,count});
  const material=new T.NodeMaterial();
  material.depthTest=material.depthWrite=false;
  material.fragmentNode=fragment;
  const quad=new T.QuadMesh(material);
  return {textures:target.textures,draw(renderer) {
    renderer.setRenderTarget(target);
    quad.render(renderer);
  }};
}

// Bake the eight skyline angles once per moving window, not per pixel per
// frame. Two RGBA8 targets store angles / (pi/2), independent of sun and scale.
function skyline(height,size,span,steps) {
  const dirs=Array.from({length:8},(_,i)=>vec2(Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)));
  const sweep=start=>Fn(()=>{
    const center=metres(read(height,uv())).toVar();
    const reach=float(1.5/size).toVar();
    const peaks=vec4(0).toVar();
    Loop(steps,()=>{
      const h=dirs.slice(start,start+4).map(direction=>metres(read(height,uv().add(direction.mul(reach)))));
      const slopes=vec4(...h).sub(center).div(reach.mul(span*1000));
      peaks.assign(peaks.max(slopes));
      reach.mulAssign(Math.pow(size*.28,1/steps));
    });
    return peaks.atan().mul(2/Math.PI);
  })();
  return outputStruct(sweep(0),sweep(4));
}

// Cache the slope, scaled sun horizon and sky visibility in one filterable
// RGBA8 texture. Resolve once per clipmap or sun edit, rather than evaluating
// eight trigonometric pairs for every screen pixel and every tree every frame.
function resolveLight(u,height,horizon,size,span) {
  return pass(size,Fn(()=>{
    const at=(x,y)=>metres(read(height,uv().add(vec2(x/size,y/size))));
    const slope=vec2(at(-1,0).sub(at(1,0)),at(0,-1).sub(at(0,1))).div(2000*span/size);
    const encoded=slope.div(slope.abs().add(1)).mul(127).add(128).div(255);
    const adjust=t=>read(t,uv()).mul(Math.PI/2).min(1.55).tan().mul(u.scale).atan();
    const a=adjust(horizon.textures[0]),b=adjust(horizon.textures[1]);
    const angle=dot(a,u.weightsA).add(dot(b,u.weightsB));
    const ao=dot(a.sin().add(b.sin()),vec4(.125)).oneMinus();
    return vec4(encoded,angle.div(Math.PI/2),ao);
  })());
}

function lightWindow(elevation,u,size,span,steps) {
  const origin=uniform(new T.Vector2());
  const heights=pass(size,Fn(()=>{
    const sample=elevation(uv().sub(.5).mul(span).add(origin));
    const h=sample.x.round();
    return vec4(h.div(256).floor().div(255),h.mod(256).div(255),sample.yz);
  })());
  const height=heights.textures[0];
  const horizon=pass(size/4,skyline(height,size,span,steps),2);
  const resolved=resolveLight(u,height,horizon,size,span);
  let revision=-1,last=-Infinity,previous;
  function update(renderer,p,version,now,sunKey) {
    const moved=Math.hypot(p.x-origin.value.x,p.z-origin.value.y)>span*.105;
    if(moved||revision!==version&&now-last>=550) {
      const snap=span/size;
      origin.value.set(Math.round(p.x/snap)*snap,Math.round(p.z/snap)*snap);
      revision=version;last=now;
      heights.draw(renderer);horizon.draw(renderer);
    } else if(previous===sunKey) return;
    previous=sunKey;
    resolved.draw(renderer);
  }
  function sample(xz) {
    const p=xz.sub(origin).div(span).add(.5);
    const light=read(resolved.textures[0],p);
    const s=light.rg.mul(255).sub(128).div(127);
    const slope=s.div(s.abs().oneMinus().max(.01));
    return {slope,cover:read(height,p).ba,horizon:light.b.mul(Math.PI/2),ao:light.a};
  }
  function terrainAt(xz) {
    const texel=read(height,xz.sub(origin).div(span).add(.5));
    return vec3(metres(texel).mul(.001),texel.ba);
  }
  return {sample,update,origin,terrainAt,get revision(){return revision;}};
}

// Overlapping square clipmaps keep the working set constant from Sochi to
// Elbrus. A centred 32 km window resolves 31 m normals on the high tier.
export function createLightPasses(renderer,elevation,tier,u) {
  const high=tier==='high', size=high?1024:512;
  const near=lightWindow(elevation,u,size,high?32:22,high?28:18);
  const far=lightWindow(elevation,u,size,224,high?26:16);
  let version=-1;
  function update(p,stats) {
    const prev=renderer.getRenderTarget(), now=performance.now();
    const sunKey=`${u.keyLight.value.x},${u.keyLight.value.z},${u.scale.value}`;
    version=stats.revision;
    near.update(renderer,p,version,now,sunKey);
    // Coalesce the initial download burst into one long-range relight.
    far.update(renderer,p,stats.pending?Math.max(0,far.revision):version,now,sunKey);
    renderer.setRenderTarget(prev);
  }
  function sample(xz) {
    const a=near.sample(xz),b=far.sample(xz);
    const fade=smoothstep(high?7:4,high?13:8.5,xz.sub(near.origin).length());
    const blend=k=>mix(a[k],b[k],fade);
    return {slope:blend('slope'),cover:blend('cover'),horizon:blend('horizon'),ao:blend('ao')};
  }
  return {update,sample,nearSample:near.sample,terrainAt:near.terrainAt,
    get dirty(){return near.revision!==version||far.revision!==version;}};
}
