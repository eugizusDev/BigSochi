import * as T from './three.webgpu.min.js';
import { landmarkBuilder } from './soaring.js';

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

// OSM relation 3405854 is a multipolygon with an open centre. Build the two
// curved membrane roofs, inner stands and field, not a solid extrusion.
function fisht(b) {
  strip(b,ring(106,143,-27),ring(117,151,16),glass,96,.18);
  strip(b,ring(117,151,16),ring(110,146,23),silver,96);
  strip(b,ring(110,146,23),ring(47,78,2),[.13,.29,.45],96);
  strip(b,ring(47,78,2),ring(0,0,2),[.07,.26,.075],64);
  for(let i=0;i<14;i++) b.box([0,2.1,(i-6.5)*7.5],[68,.1,7.5],i%2?[.07,.27,.078]:[.08,.32,.09]);
  for(const z of [-52.5,0,52.5]) b.box([0,2.2,z],[68,.1,.6],snow);
  for(const x of [-34,34]) b.box([x,2.2,0],[.6,.1,105],snow);
  for(const side of [-1,1]) {
    const arc=r=>t=>{
      const a=(t-.5)*Math.PI*.97,curve=Math.cos(a);
      return [side*(23+r*26+curve*(18+r*49)),
        15+curve*(41-r*35+24*Math.sin(Math.PI*r)),Math.sin(a)*(75+r*80)];
    };
    for(let i=0;i<12;i++) {
      strip(b,arc(i/12),arc((i+1)/12),j=>j%4===0?silver:snow,72,i===0?.85:.06);
    }
    for(let i=0;i<34;i++) {
      const [x,y,z]=arc(1)(i/33);
      b.post([x,-12,z],1,1.3,y+12,6,marble);
    }
  }
}

function palace(b) {
  strip(b,ring(73,98,-18),ring(75,100,14),glass,80,.2);
  for(let i=0;i<10;i++) {
    const shell=n=>ring(76*Math.cos(n),101*Math.cos(n),14+35*Math.sin(n));
    strip(b,shell(i*Math.PI/20),shell((i+1)*Math.PI/20),j=>(i+j)%9===0?silver:snow,80,.11);
  }
  for(let i=0;i<80;i++) {
    const [x,y,z]=ring(75,100,0)(i/80);
    b.post([x,y-6,z],.45,.65,20,5,silver,i%5===0?.85:0);
  }
}

function cauldron(b) {
  b.post([0,-3,0],43,43,4,64,marble);
  b.post([0,1,0],40,40,.4,64,glass,.35);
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

const sites=[
  [39.95588,43.40197,14,fisht],
  [39.949949,43.404545,11,palace],
  [39.954692,43.405496,14,cauldron],
  [39.718525,43.580799,-58.6,terminal],
  [39.843337,43.550524,39,akhun],
];

export function localSights(scene,map,u) {
  const {attribute,dot,normalWorld,vec3}=T.TSL;
  const material=new T.MeshBasicNodeMaterial({side:T.DoubleSide});
  const lit=u.sky.add(u.sun.mul(dot(normalWorld,u.keyLight).saturate()));
  const lamps=vec3(1,.58,.23).mul(attribute('lamp','float')).mul(u.lamps);
  material.colorNode=attribute('paint','vec3').mul(lit).add(lamps);
  const objects=sites.map(([lon,lat,angle,build])=>{
    const b=landmarkBuilder();
    build(b);
    const {positions,normals,colours,signs}=b.cast();
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(positions,3));
    geometry.setAttribute('normal',new T.BufferAttribute(normals,3));
    geometry.setAttribute('paint',new T.BufferAttribute(colours,3));
    geometry.setAttribute('lamp',new T.BufferAttribute(signs,1));
    const mesh=new T.Mesh(geometry,material);
    mesh.scale.setScalar(.001);mesh.rotation.y=angle*Math.PI/180;
    mesh.castShadow=true;
    scene.add(mesh);
    return {...map.point([lon,lat]),mesh};
  });
  return (pos,scale,show)=>{
    for(const {mesh,x,z} of objects) {
      mesh.visible=show&&Math.hypot(pos.x-x,pos.z-z)<9;
      if(mesh.visible) mesh.position.set(x,map.ground(x,z)*scale,z);
    }
  };
}
