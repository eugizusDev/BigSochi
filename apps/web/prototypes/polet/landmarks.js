import * as T from './three.webgpu.min.js';
import { landmarkBuilder } from './soaring.js';
import { arenas } from './scenery.js';

// Local metres, bottom at the DEM. The named sites follow the local OSM
// extract; the architecture, illumination and roof profiles are illustrative.
const marble=[.77,.74,.62],snow=[.84,.89,.92],glass=[.064,.16,.22];
const gold=[.85,.45,.075],stone=[.42,.37,.31],silver=[.48,.57,.64];
const tau=Math.PI*2;

function strip(b,lower,upper,paint,steps,glow=0) {
  for(let i=0;i<steps;i++) {
    const a=i/steps,t=(i+1)/steps;
    b.quad(lower(t),lower(a),upper(a),upper(t),typeof paint==='function'?paint(i):paint,glow);
  }
}

function ring(x,z,h) {
  return t=>[Math.cos(t*tau)*x,h,Math.sin(t*tau)*z];
}

// Straight box section between two 3D joints, in the same batch as the
// stadium. The end plates are buried in the chords.
function beam(b,a,c,width,paint) {
  const axis=new T.Vector3().fromArray(c).sub(new T.Vector3().fromArray(a)).normalize();
  const u=new T.Vector3(axis.z,0,-axis.x).normalize().multiplyScalar(width/2);
  const v=new T.Vector3().crossVectors(axis,u);
  const rim=p=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>new T.Vector3().fromArray(p)
    .addScaledVector(u,x).addScaledVector(v,y).toArray());
  const start=rim(a),end=rim(c);
  for(let i=0;i<4;i++) b.quad(start[i],start[(i+1)%4],end[(i+1)%4],end[i],paint);
}

// Two inflated panel skins. The central trusses span the full length;
// the eaves broaden and rise over the side galleries, tapering at the ends.
function membrane(b,side) {
  const point=(r,t,offset=0)=>{
    const a=(t-.5)*Math.PI*.96,arch=Math.cos(a);
    const span=5+80*arch;
    return [side*(40+span*r),4+arch*(65-44*r**2.25)+offset,158*Math.sin(a)];
  };
  const tile=[.63,.69,.76],pearl=[.73,.78,.8],rib=[.29,.34,.39];
  const n=80,m=19;
  for(let j=0;j<n;j++) {
    const t=j/n,next=(j+1)/n;
    for(let i=0;i<m;i++) {
      const lo=i/m,hi=(i+1)/m;
      const a=point(lo,t),c=point(hi,t),d=point(hi,next),e=point(lo,next);
      const hub=point((i+.5)/m,(j+.5)/n,.36);
      b.triangle(a,c,hub,tile,.055);b.triangle(c,d,hub,pearl,.055);
      b.triangle(d,e,hub,pearl,.055);b.triangle(e,a,hub,tile,.055);
    }
    for(const r of [0,.48,1]) beam(b,point(r,t,.2),point(r,next,.2),r===.48?.8:.56,rib);
  }
  const lower=t=>point(0,t,-Math.min(11,2+Math.sin(t*Math.PI)*15));
  for(let i=0;i<32;i++) {
    const t=i/32,next=(i+1)/32;
    beam(b,lower(t),lower(next),1.25,silver);
    beam(b,lower(t),point(0,(t+next)/2),.95,silver);
    beam(b,lower(next),point(0,(t+next)/2),.95,silver);
    if(i>4&&i<28) b.box(lower(t),[1.4,1.35,3.8],snow,1);
    const [x,y,z]=point(1,t);
    const base=[x*.92,4,z*.955];
    beam(b,base,[x,y,z],1.28,silver);
    if(y>14) {
      b.post([base[0],-2,base[2]],2.25,1.5,7,8,marble);
      beam(b,base,point(1,next),.57,rib);
    }
  }
}

// OSM relation 3405854 is a multipolygon with an open centre. The pitch,
// stepped stands, outer concourse and roof have independent silhouettes.
function fisht(b) {
  const shadow=[.031,.043,.058],concrete=[.38,.405,.414];
  strip(b,ring(98,132,-26),ring(99,132,22),shadow,112,.04);
  for(const h of [4,10,16,22]) {
    const x=h===4?118:103,z=h===4?149:137;
    strip(b,ring(x,z,h-.95),ring(x,z,h),silver,112,.11);
    strip(b,ring(x,z,h),ring(98,131,h),concrete,112);
  }
  for(let j=0;j<112;j++) {
    const [x,,z]=ring(101,134,0)(j/112);
    b.post([x,-6,z],.79,.64,28,5,j%7===0?glass:concrete);
  }
  const seating=r=>t=>{
    const a=t*tau;
    return [(46+r*54)*Math.cos(a),2+r*(21+14*Math.cos(a)**2),(76+r*56)*Math.sin(a)];
  };
  for(let i=0;i<20;i++) {
    const step=i===7||i===13;
    const blue=i<8?[.11,.25,.32]:[.031,.084,.162];
    const seats=j=>j%9===1?concrete:step?shadow:blue.map(v=>v*(.76+.32*((i*17+j*31)%7)/6));
    strip(b,seating(i/20),seating((i+1)/20),seats,144,step?.23:0);
  }
  strip(b,ring(46,76,2),ring(0,0,2),[.04,.115,.045],96);
  for(let i=0;i<14;i++) b.box([0,2.1,(i-6.5)*7.5],[68,.1,7.5],i%2?[.048,.178,.043]:[.059,.205,.048]);
  for(const z of [-52.5,0,52.5]) b.box([0,2.2,z],[68,.1,.6],snow);
  for(const x of [-34,34]) b.box([x,2.2,0],[.6,.1,105],snow);
  strip(b,ring(9,9,2.33),ring(8.55,8.55,2.33),snow,40);
  for(const side of [-1,1]) {
    b.box([0,2.22,36*side],[40,.1,.5],snow);
    for(const x of [-20,20]) b.box([x,2.22,44.25*side],[.5,.1,16.5],snow);
    membrane(b,side);
    for(const z of [-75,75]) {
      // The stair flights and their inclined cheeks meet the raised plaza.
      for(let j=0;j<20;j++) b.box([side*(97+j*1.35),1.9-j*.19,z],[1.42,4,13],j%2?concrete:silver);
      for(const edge of [-6.6,6.6]) beam(b,[side*97,4.2,z+edge],[side*124,.35,z+edge],.73,snow);
    }
  }
}

function palace(b) {
  // Bolshoy: the lower edge of the silver skin lifts over two glass bays.
  const shoulder=t=>10+13*Math.cos(t*tau)**4;
  const pane=(t,r)=>[74*Math.cos(t*tau),-12+(shoulder(t)+12)*r,99*Math.sin(t*tau)];
  for(let j=0;j<9;j++) {
    strip(b,t=>pane(t,j/9),t=>pane(t,(j+1)/9),i=>i%4===0?[.036,.095,.135]:glass,128,.14);
    strip(b,t=>pane(t,j/9),t=>pane(t,(j+.064)/9),silver,128);
  }
  for(let i=0;i<128;i++) {
    const [x,y,z]=pane(i/128,1);
    b.post([x,-5,z],.2,.19,y+5,4,silver);
  }
  const skin=r=>t=>{
    const curve=Math.cos(r*Math.PI/2),base=shoulder(t);
    return [76*curve*Math.cos(t*tau),base+(49-base)*Math.sin(r*Math.PI/2),101*curve*Math.sin(t*tau)];
  };
  for(let j=0;j<22;j++) {
    const colour=j===11||j===16?silver:[.65,.685,.705];
    strip(b,skin(j/22),skin((j+1)/22),colour,128,.048);
  }
}

function cauldron(b) {
  b.post([0,-6,0],49,49,7,96,marble);
  b.post([0,1,0],43,43,.4,96,[.025,.22,.28],.17);
  for(const r of [14,29,39]) {
    strip(b,ring(r,r,1.46),ring(r-.4,r-.4,1.46),silver,96,.68);
    for(let i=0;i<48;i++) {
      const p=ring(r,r,1.38)(i/48);
      b.post(p,.5,.36,.33,5,snow,.9);
    }
  }
  const wing=(t,w)=>{
    const a=t*Math.PI*.96;
    return [(45+w*4)*Math.sin(a),1.7+w*1.3+6*Math.cos(a)**6,-(45+w*4)*Math.cos(a)];
  };
  for(const sign of [-1,1]) {
    const arc=w=>t=>wing(t*sign,w);
    strip(b,arc(0),arc(1),snow,72,.25);
    strip(b,arc(1),t=>{const [x,,z]=arc(1)(t);return [x,0,z];},marble,72);
  }
  const profile=(a,t)=>[a*(3+6*(1-t)**3),1+t*45,-29+26*t*t];
  for(let i=0;i<16;i++) {
    const x=i/16,y=(i+1)/16;
    b.quad(profile(-1,x),profile(1,x),profile(1,y),profile(-1,y),snow,.3);
    b.quad(profile(1,x),profile(0,x),profile(0,y),profile(1,y),silver);
  }
  b.post([0,44,-3],3,6,3,18,silver);
  b.post([0,47,-3],5,4,1,18,gold,1);
}

function terminal(b) {
  // The colonnade, clock and 71 m gilded spire cap the OSM station wings.
  for(let i=-9;i<=9;i++) {
    if(Math.abs(i)<3) continue;
    b.post([i*5.7,-3,14],.65,.53,16,7,marble);
  }
  b.box([0,12,5],[109,1.5,21],marble);
  b.box([0,13.5,5],[106,.9,19],[.48,.17,.086]);
  for(const [h,w] of [[19,23],[26,15],[35,9]]) {
    b.box([0,h,0],[w+1,1,w+1],marble,.16);
  }
  b.post([0,36,0],6,2.5,5,8,marble);
  b.post([0,41,0],2.2,.25,28,12,gold,.42);
  b.post([0,69,0],1.3,0,3,6,gold,1);
}

function akhun(b) {
  b.box([0,-12,0],[10,32,9],stone);
  b.box([0,20,0],[11,1.4,10],marble);
  b.box([0,21,0],[7,7,6],stone);
  for(const side of [-1,1]) for(let i=-1;i<=1;i++) {
    b.box([4*side,21,i*3.6],[.9,7,.9],marble);
    b.box([i*3.6,21,4*side],[.9,7,.9],marble);
  }
  b.box([0,28,0],[10,1,10],marble);
  for(let i=0;i<4;i++) for(const s of [-1,1]) {
    b.box([(i-1.5)*2.8,29,4.4*s],[1.6,1.5,1.2],stone);
    b.box([4.4*s,29,(i-1.5)*2.8],[1.2,1.5,1.6],stone);
  }
}

// Low-cost fallback remains visible if the optional Sculta library is absent.
function railway(b) {
  b.box([-21,-2,23],[146,15,46],marble);
  b.box([0,-1,0],[11,39,11],marble);
  b.box([0,37.5,0],[13,.8,13],snow);
  b.post([0,38,0],2.7,1.8,6,12,marble);
  b.post([0,44,0],.25,.1,11,8,gold);
}

function moremall(b) {
  // Local long axis; rotate the fallback to the same surveyed envelope as
  // the mesh. Its centre is 9.85 m toward local +Z from the OSM anchor.
  b.box([0,-2,9.85],[391,22,184],[.58,.63,.63]);
  b.box([0,20,9.85],[386,.6,178],snow);
  b.box([0,21,9.85],[270,4,15],glass,.12);
}

const sites=[
  [39.95588,43.40197,14,fisht],
  [39.949949,43.404545,11,palace],
  [39.954692,43.405496,14,cauldron],
  [39.718525,43.580799,-58.6,terminal,'terminal'],
  [39.843337,43.550524,39,akhun,'akhun'],
  [39.7280116,43.5917093,73.1,railway,'railway'],
  [39.732027,43.606219,0,moremall,'moremall'],
  ...arenas.map(([x,z,name])=>[x,z,0,null,name]),
];

// Use the original local metre coordinates, even at terrain scale ×5.
// The cladding marker is part of the baked mesh, independent of the glazing
// on the lower storey and the rooftop mechanical equipment.
function iceRink(u,name) {
  const {attribute,positionGeometry:p,normalWorld,positionWorld,cameraPosition,
    vec2,vec3,texture,smoothstep,mix,dot,atan}=T.TSL;
  const mat=new T.MeshLambertNodeMaterial();
  const paint=attribute('paint','vec3'),lamp=attribute('lamp','float');
  const wall=lamp.greaterThan(.49).select(1,0).mul(normalWorld.y.abs().lessThan(.5).select(1,0));
  const phase=atan(p.z,p.x).div(tau);
  const rows=vec2(phase.mul(name==='sirius'?256:160),p.y.div(1.47));
  const edge=rows.fract().sub(.5).abs();
  const joint=smoothstep(.42,.5,edge.x.max(edge.y));
  const noise=texture(u.grain,rows.floor().mul(.039)).r;
  const glass=vec3(.032,.096,.172),frost=vec3(.61,.73,.81);
  let panels;
  if(name==='iceberg') {
    const wave=phase.mul(4*tau).sin().mul(4).add(phase.mul(7*tau).cos().mul(1.6));
    const tint=smoothstep(12,31,p.y.add(wave).add(noise.sub(.5).mul(15)));
    panels=mix(mix(glass,vec3(.048,.282,.47),noise),frost,tint);
  } else if(name==='shayba') {
    const band=rows.y.sub(phase.mul(13)).floor();
    const stripe=band.mul(2.33).sin().add(phase.mul(3*tau).add(band).cos().mul(.77));
    panels=mix(vec3(.032,.147,.372),frost,smoothstep(-.37,.11,stripe));
  } else {
    panels=vec3(.26,.291,.312).mul(noise.mul(.19).add(.89));
  }
  const view=cameraPosition.sub(positionWorld).normalize();
  const grazing=dot(view,normalWorld).saturate().oneMinus().pow(3);
  const specular=lamp.mul(grazing.mul(.62).add(.13));
  const grain=texture(u.grain,p.xz.div(44)).r;
  mat.colorNode=mix(paint.mul(grain.mul(.18).add(.91)),panels.mul(joint.mul(.28).oneMinus()),wall);
  mat.emissiveNode=u.sky.mul(specular).add(lamp.mul(u.lamps).mul(vec3(.31,.44,.55)));
  return mat;
}

function stonework(u,terminal) {
  const {attribute,positionGeometry:p,normalLocal,normalWorld,positionWorld,cameraPosition,
    vec2,vec3,texture,smoothstep,mix,dot}=T.TSL;
  const mat=new T.MeshLambertNodeMaterial({side:T.DoubleSide});
  const colour=attribute('paint','vec3');
  const along=dot(p.xz,vec2(normalLocal.z,normalLocal.x.negate()));
  const uv=vec2(along,p.y);
  const grain=texture(u.grain,uv.div(7.5)).rg;
  const facing=dot(normalWorld,cameraPosition.sub(positionWorld).normalize()).saturate();
  const window=colour.r.lessThan(.085).select(1,0);
  const sheen=facing.oneMinus().pow(3).mul(.45).add(.12);
  const foot=smoothstep(-.6,4,p.y).mul(.32).add(.68);
  let paint;
  if(terminal) {
    // Shaded arcade behind the columns. The roof metal and joints are in
    // metres so the rhythm of the panels survives terrain exaggeration.
    const arcade=smoothstep(3,12,p.z).mul(smoothstep(11,12.5,p.y).oneMinus());
    const tile=colour.r.greaterThan(.22).and(colour.g.lessThan(.1)).select(1,0);
    const ribs=smoothstep(.35,.5,p.x.div(.74).fract().sub(.5).abs());
    const deck=texture(u.grain,p.xz.div(14)).rg;
    const panels=deck.r.mul(.53).add(deck.g.mul(.25)).add(.55).mul(ribs.mul(.24).oneMinus());
    const plaster=grain.r.mul(.21).add(.79).mul(arcade.mul(.36).oneMinus());
    paint=colour.mul(mix(plaster,panels,tile));
  } else {
    const courses=uv.mul(vec2(1.48,2.52)).add(grain.mul(.11));
    const brick=vec2(courses.x.add(courses.y.floor().mul(.48)),courses.y);
    const seam=brick.fract().sub(.5).abs();
    const grout=smoothstep(.395,.495,seam.x.max(seam.y));
    const stone=texture(u.grain,brick.floor().mul(.035)).g;
    const rough=u.rock?texture(u.rock,uv.div(9)).depth(0).b:grain.x;
    const blocks=stone.mul(.61).add(rough.mul(.94)).add(.26).mul(grout.mul(.37).oneMinus());
    paint=colour.mul(mix(blocks,1,window));
  }
  mat.colorNode=paint.mul(foot).add(u.sky.mul(sheen.mul(window)));
  mat.emissiveNode=vec3(1,.58,.23).mul(attribute('lamp','float')).mul(u.lamps);
  return mat;
}

function shoppingCladding(u) {
  const {attribute,positionWorld,normalWorld,cameraPosition,vec3,texture,dot}=T.TSL;
  const mat=new T.MeshLambertNodeMaterial({side:T.DoubleSide});
  const pigment=attribute('paint','vec3');
  const grain=texture(u.grain,positionWorld.xz.mul(9)).r.mul(.13).add(.9);
  const facing=dot(normalWorld,cameraPosition.sub(positionWorld).normalize()).saturate();
  const glass=pigment.b.greaterThan(pigment.r.mul(1.13)).select(1,0);
  mat.colorNode=pigment.mul(grain).add(u.sky.mul(facing.oneMinus().pow(3)).mul(glass.mul(.18)));
  mat.emissiveNode=vec3(.46,.69,1).mul(attribute('lamp','float')).mul(u.lamps);
  return mat;
}

export function localSights(scene,map,u) {
  const {attribute,dot,normalWorld,vec3}=T.TSL;
  const material=new T.MeshBasicNodeMaterial({side:T.DoubleSide});
  const lit=u.sky.add(u.sun.mul(dot(normalWorld,u.keyLight).saturate()));
  const lamps=vec3(1,.58,.23).mul(attribute('lamp','float')).mul(u.lamps);
  material.colorNode=attribute('paint','vec3').mul(lit).add(lamps);
  const arena=new T.MeshLambertNodeMaterial({side:T.DoubleSide});
  arena.colorNode=attribute('paint','vec3');
  arena.emissiveNode=vec3(.69,.86,1).mul(attribute('lamp','float')).mul(u.lamps);
  function procedural(build) {
    const b=landmarkBuilder();
    build(b);
    const {positions,normals,colours,signs}=b.cast();
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(positions,3));
    geometry.setAttribute('normal',new T.BufferAttribute(normals,3));
    geometry.setAttribute('paint',new T.BufferAttribute(colours,3));
    geometry.setAttribute('lamp',new T.BufferAttribute(signs,1));
    return geometry;
  }
  const objects=sites.filter(([,,,build,name])=>(build||map.models[name])&&
    (map.models[name]||!map.city?.landmarkProxies?.has(name))).map(([lon,lat,angle,build,name])=>{
    const geometry=map.models[name]??procedural(build);
    const finish=!build?iceRink(u,name):map.models[name]?name==='moremall'?shoppingCladding(u):stonework(u,name==='terminal'||name==='railway')
      :build===fisht||build===palace||build===cauldron?arena:material;
    const mesh=new T.Mesh(geometry,finish);
    mesh.scale.setScalar(.001);
    mesh.rotation.y=(name==='moremall'&&!map.models[name]?74.15:angle)*Math.PI/180;
    mesh.castShadow=true;
    scene.add(mesh);
    const point=map.point([lon,lat]);
    geometry.computeBoundingBox();
    const {min,max}=geometry.boundingBox;
    const width=.002*Math.max(-min.x,max.x),depth=.002*Math.max(-min.z,max.z);
    if(name==='terminal') {
      // Only the centre has a 71 m pinnacle. The two wings can be crossed
      // at ordinary low-pass height without pulling the bird up prematurely.
      map.obstacles.add(point.x,point.z,width,depth,-mesh.rotation.y,.019);
      map.obstacles.add(point.x,point.z,.024,.021,-mesh.rotation.y,.038);
      map.obstacles.add(point.x,point.z,.0055,.0055,-mesh.rotation.y,max.y*.001);
    } else if(name==='railway') {
      // The clock shaft and slender spire must not raise the clearance over
      // the entire 146 m station; centre each envelope on its own footprint.
      const a=mesh.rotation.y,c=Math.cos(a),s=Math.sin(a);
      map.obstacles.add(point.x+(-21*c+23*s)*.001,point.z+(21*s+23*c)*.001,.146,.046,-a,.013);
      map.obstacles.add(point.x,point.z,.012,.012,-a,.039);
      map.obstacles.add(point.x,point.z,.005,.005,-a,.0555);
    } else if(name==='moremall') {
      // A rotated bounding envelope follows the surveyed 391 x 184 m plan
      // rather than blocking its axis-aligned, much larger bounding box.
      map.obstacles.add(point.x+.0095,point.z+.0027,.391,.185,-74.15*Math.PI/180,.02575,point.x,point.z);
    } else map.obstacles.add(point.x,point.z,width,depth,-mesh.rotation.y,max.y*.001);
    return {...point,mesh};
  });
  return (pos,scale,show)=>{
    for(const {mesh,x,z} of objects) {
      mesh.visible=show&&Math.hypot(pos.x-x,pos.z-z)<9;
      if(mesh.visible) mesh.position.set(x,map.ground(x,z)*scale,z);
    }
  };
}
