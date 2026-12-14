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
export function distantCrowns() {
  const positions=[],indices=[],coords=[];
  for(const [x,y,z] of [[0,1,0],[.51,.83,.15],[-.26,.9,.49]]) {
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

export function canopyMaterial(u,data,info,colour,rotate) {
  const {vec2,vec3,positionGeometry:p,cameraPosition,uv,cross,mix,varying,texture,dot}=T.TSL;
  const mat=new T.MeshBasicNodeMaterial();
  const toEye=cameraPosition.sub(data.xyz).normalize();
  const right=vec3(toEye.z,0,toEye.x.negate()).normalize();
  const up=cross(toEye,right);
  const offset=rotate(p),corner=uv().sub(.5);
  const seed=info.w.add(p.y.mul(7.31)).fract();
  const fir=info.y.greaterThan(seed).select(1,0);
  const width=mix(.96,.61,fir),height=mix(1,1.18,fir);
  const rise=mix(height,width,toEye.y.mul(toEye.y));
  const centre=vec3(offset.x,p.y.mul(height).mul(.36),offset.y);
  const quad=right.mul(corner.x.mul(width)).add(up.mul(corner.y.mul(rise))).mul(p.y);
  mat.positionNode=data.xyz.add(centre.add(quad).mul(data.w));
  const tile=vec2(info.x.add(p.y.mul(4.5)).fract().mul(4).floor(),fir);
  const at=varying(tile.add(uv()).div(vec2(4,2)));
  const leaf=texture(crownAtlas(),at);
  mat.maskNode=leaf.a.greaterThan(.37);
  // Mips mix the empty (black) texels into a partially covered leaf.
  // Recover its normal and light before shading or every crown has a dark rim.
  const detail=leaf.rgb.div(leaf.a.max(.37));
  const normal=detail.rg.mul(2).sub(1);
  const sun=varying(vec3(dot(right,u.keyLight),dot(up,u.keyLight),dot(toEye,u.keyLight)));
  const side=dot(normal,sun.xy).add(sun.z.mul(.55)).mul(.55).add(.45).saturate();
  const direct=varying(colour.mul(u.sun).mul(info.z));
  const ambient=varying(colour.mul(u.sky).mul(.91));
  mat.colorNode=ambient.add(direct.mul(side)).mul(detail.b.mul(1.13));
  return mat;
}
