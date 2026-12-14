import * as T from './three.webgpu.min.js';

// Bake eight crowns once. RG is the local normal, B the light that penetrates
// the canopy, A coverage. The light itself follows the Sochi sun in flight.
function crownAtlas() {
  const side=64,width=4*side,height=2*side;
  const pixels=new Uint8Array(width*height*4);
  let seed=427;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  function branch(tile,cx,cy,rx,ry) {
    const ox=tile%4*side,oy=tile<4?0:side;
    for(let y=Math.max(2,Math.floor(cy-ry));y<Math.min(cy+ry,side-2);y++) {
      for(let x=Math.max(2,Math.floor(cx-rx));x<Math.min(cx+rx,side-2);x++) {
        const u=(x-cx)/rx,v=(y-cy)/ry;
        const radius=u*u+v*v;
        if(radius>1.09-.32*random()) continue;
        const i=4*((oy+y)*width+ox+x);
        const nx=.43*u+.56*(x-32)/30,ny=.37*v+.46*(y-24)/36+.21;
        pixels[i]=128+Math.round(115*nx);
        pixels[i+1]=128+Math.round(115*ny);
        pixels[i+2]=Math.min(255,60+1.6*y+60*(1-radius)+65*random());
        pixels[i+3]=255;
      }
    }
  }
  for(let t=0;t<8;t++) {
    const fir=t>=4;
    // Work up the trunk so upper branches shade the tiers underneath.
    const lean=(random()-.5)*8;
    for(let row=0;row<12;row++) {
      const y=10+row*4.1;
      const reach=fir?21-row*1.8:21*Math.sqrt(1-((y-32)/23)**2);
      const axis=32+lean*(y-26)/36;
      for(let b=0;b<6;b++) {
        const x=axis+reach*(b?2*random()-1:0);
        const r=fir?reach*.29+2:4+random()*4;
        branch(t,x,y+random()*3,r,r*(fir?.62:1));
      }
    }
  }
  const atlas=new T.DataTexture(pixels,width,height);
  atlas.magFilter=T.LinearFilter;
  atlas.minFilter=T.LinearMipmapLinearFilter;
  atlas.generateMipmaps=true;atlas.needsUpdate=true;
  return atlas;
}

// Three offset, independently shaded crowns per distant cell. Each uses
// four vertices like the old triangular pyramid, but only two triangles.
export function crownCards(far) {
  const positions=[],indices=[],coords=[];
  const offsets=far?[[0,1,0],[.51,.83,.15],[-.26,.9,.49]]:[[0,1,0]];
  for(const [x,y,z] of offsets) {
    const base=positions.length/3;
    for(let i=0;i<4;i++) positions.push(x,y,z);
    coords.push(0,0,1,0,1,1,0,1);
    indices.push(base,base+1,base+2,base,base+2,base+3);
  }
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(coords,2));
  geometry.setIndex(indices);
  return geometry;
}

export function canopyMaterial(u,data,info,colour,rotate,far) {
  const {vec2,vec3,positionGeometry:p,cameraPosition,uv,cross,mix,varying,texture,dot,smoothstep}=T.TSL;
  const mat=new T.MeshBasicNodeMaterial();
  const toEye=cameraPosition.sub(data.xyz).normalize();
  const right=vec3(toEye.z,0,toEye.x.negate().add(.00001)).normalize();
  const up=cross(toEye,right);
  const offset=rotate(p),corner=uv().sub(.5);
  const seed=info.w.add(p.y.mul(7.31)).fract();
  const fir=info.y.greaterThan(seed).select(1,0);
  const width=mix(.94,.56,fir).mul(info.x.mul(.24).add(.85)),height=mix(.94,1.19,fir);
  const rise=mix(height,width,toEye.y.mul(toEye.y));
  const centre=vec3(offset.x,p.y.mul(height).mul(.38),offset.y);
  const quad=right.mul(corner.x.mul(width)).add(up.mul(corner.y.mul(rise))).mul(p.y);
  mat.positionNode=data.xyz.add(centre.add(quad).mul(data.w));
  const atlas=u.crowns??crownAtlas();
  const col=info.x.add(p.y.mul(4.5)).fract().mul(4).floor();
  const row=u.crowns?fir.oneMinus().add(1):fir;
  const dims=vec2(4,u.crowns?3:2);
  const at=varying(vec2(col,row).add(uv()).div(dims));
  let leaf=texture(atlas,at);
  if(u.crowns&&!far) {
    const above=varying(smoothstep(.55,.93,toEye.y));
    const top=varying(vec2(col,0).add(uv()).div(dims));
    leaf=mix(leaf,texture(atlas,top),above);
  }
  mat.maskNode=leaf.a.greaterThan(far?.29:.43);
  // Mips mix the empty (black) texels into a partially covered leaf.
  // Recover its normal and light before shading or every crown has a dark rim.
  const detail=leaf.rgb.div(leaf.a.max(.29));
  const normal=detail.rg.mul(2).sub(1);
  const sun=varying(vec3(dot(right,u.keyLight),dot(up,u.keyLight),dot(toEye,u.keyLight)));
  const side=dot(normal,sun.xy).add(sun.z.mul(.48)).mul(.81).add(.48).saturate();
  const direct=varying(colour.mul(u.sun).mul(info.z).mul(1.15));
  // A shaded crown still sees diffuse skylight from above. Lift the shaded
  // face, retaining a dark underside between crowns and at the trunk.
  const ambient=varying(colour.mul(u.sky).mul(info.z.oneMinus().mul(1.37).add(1.53)));
  const crownLight=detail.b.mul(1.44).mul(smoothstep(.08,.84,uv().y).mul(.71).add(.445));
  mat.colorNode=ambient.add(direct.mul(side)).mul(crownLight);
  return mat;
}

// Reuse the near draw's visible instance list and its indirect count. Each
// crown projects a penumbra away from the sun and a smaller root contact.
// No copy to the CPU, and no depth fighting with the moving terrain mesh.
export function crownShadows(renderer,u,geometry,places,looks,eye) {
  const {vec2,vec4,uv,instanceIndex,varying,mix,smoothstep,texture,uniform}=T.TSL;
  const scene=new T.Scene(),camera=new T.OrthographicCamera();
  const target=new T.RenderTarget(1024,1024,{depthBuffer:false,format:T.RedFormat});
  const mat=new T.NodeMaterial({depthWrite:false,depthTest:false,side:T.DoubleSide});
  mat.blending=T.CustomBlending;mat.blendEquation=T.MaxEquation;
  mat.blendSrc=mat.blendDst=T.OneFactor;
  const data=places.element(instanceIndex),info=looks.element(instanceIndex);
  const sun=u.keyLight.xz,axis=sun.div(sun.length().max(.001));
  const length=sun.length().div(u.keyLight.y.max(.26)).min(2.5);
  const size=mix(.38,.25,info.y);
  const local=uv().mul(2).sub(1),reach=size.add(length.mul(.42));
  const along=local.y.mul(reach).sub(length.mul(.42));
  const pos=data.xz.add(axis.mul(along).add(vec2(axis.y,axis.x.negate()).mul(local.x.mul(size))).mul(data.w));
  mat.vertexNode=vec4(pos.sub(eye.xz).mul(vec2(.78,-.78)),0,1);
  const root=varying(vec2(local.x,along.div(size)));
  const lit=varying(info.z);
  const mask=smoothstep(.32,1,uv().mul(2).sub(1).length()).oneMinus().mul(lit.mul(.53));
  const contact=smoothstep(.16,1,root.length()).oneMinus().mul(.48);
  mat.fragmentNode=vec4(mask.max(contact),0,0,1);
  const mesh=new T.Mesh(geometry,mat);
  mesh.frustumCulled=false;scene.add(mesh);
  const enabled=uniform(0),colour=new T.Color();
  u.treeShadow=p=>texture(target.texture,p.sub(eye.xz).mul(.39).add(.5)).level(0).r.mul(enabled);
  return show=>{
    enabled.value=+show;
    if(!show) return;
    const prior=renderer.getRenderTarget(),alpha=renderer.getClearAlpha();
    renderer.getClearColor(colour);
    renderer.setClearColor(0,0);renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    renderer.setRenderTarget(prior);renderer.setClearColor(colour,alpha);
  };
}
