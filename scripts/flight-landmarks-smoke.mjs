// Verify the actual standalone scenery and its fallback against the same
// obstacle index used in flight. Usage: node scripts/flight-landmarks-smoke.mjs out/flight-landmarks
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root=resolve(process.argv[2]??'out/flight-landmarks');
const load=path=>import(pathToFileURL(resolve(root,path)).href);
const T=await load('three.webgpu.min.js');
const {scenery}=await load('scenery.js');
const {localSights}=await load('landmarks.js');
const {cityIndex,outlineMesh}=await load('footprints.js');
const {residences}=await load('residences.js');
const {exploration}=await load('exploration.js');
const {obstacleField,safeHeight,WING_MARGIN}=await load('flight/clearance.js');
const {project,eastKm}=await load('flight/range.js');
const bytes=await readFile(resolve(root,'scenery.bin'));
globalThis.fetch=async()=>new Response(bytes);
const models=await scenery();
assert.ok(models.railway&&models.moremall,'both scenery records must load');
globalThis.fetch=async()=>new Response(null,{status:404});
assert.deepEqual(await scenery(),{},'a missing scenery library must be recoverable');

const {vec3,float}=T.TSL;
const u={sky:vec3(1),sun:vec3(1),keyLight:vec3(1),lamps:float(1),grain:new T.Texture()};
const ground=()=>0;
const point=([lng,lat])=>project(lng,lat);
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} != ${expected}`);

for(const [kind,available] of [['loaded',models],['fallback',{}]]) {
  const field=obstacleField(ground),scene=new T.Scene();
  const update=localSights(scene,{ground,point,obstacles:field,models:available},u);
  update(point([39.73,43.6]),1,true);
  const rail=point([39.7280116,43.5917093]),mall=point([39.732027,43.606219]);
  const top=(p,margin=0)=>field.top(p,p,1,margin);
  const local=(origin,x,z,angle)=>{
    const c=Math.cos(angle),s=Math.sin(angle);
    return {x:origin.x+(c*x+s*z)/1000,z:origin.z+(-s*x+c*z)/1000};
  };
  const railAngle=73.1*Math.PI/180;
  const wing=local(rail,-65,23,railAngle);
  near(top(rail),.0555);
  near(top(local(rail,4,4,railAngle)),.039);
  near(top(wing),.013);
  near(safeHeight(wing,wing,ground,field,1,.055),.055);
  near(safeHeight(rail,rail,ground,field,1,.055),.0695);
  const centre={x:mall.x+.0095,z:mall.z+.0027};
  const mallAngle=74.15*Math.PI/180;
  near(top(centre),.02575);
  near(top(local(centre,185,0,mallAngle)),.02575);
  assert.equal(top(local(centre,210,0,mallAngle)),-Infinity);
  assert.equal(top(local(centre,0,105,mallAngle)),-Infinity);

  // Every visible vertex above the ground must fit within a roof envelope
  // expanded by the same wing margin as the flight simulation.
  for(const [name,index] of [['railway',5],['moremall',6]]) {
    const mesh=scene.children[index],positions=mesh.geometry.getAttribute('position');
    mesh.updateMatrixWorld(true);
    const p=new T.Vector3();
    for(let i=0;i<positions.count;i++) {
      p.fromBufferAttribute(positions,i).applyMatrix4(mesh.matrixWorld);
      if(p.y<=0) continue;
      const xy={x:p.x,z:p.z};
      assert.ok(field.top(xy,xy,1,WING_MARGIN)>=p.y-1e-6,
        `${kind} ${name} vertex ${i} (${p.x},${p.y},${p.z}) escapes obstacle`);
    }
  }
  console.log(`${kind}: station body, 55 m spire, mall and vertex clearances: ok`);
}

// Future OSM datasets might include normal proxy rows for these landmarks.
// A loaded mesh replaces them; if the library is absent the proxies remain
// instead of being overlaid by an extra procedural model.
const rows=new ArrayBuffer(28),data=new DataView(rows);
for(const [i,lng,lat,w,d,h] of [
  [0,39.7280116,43.5917093,146,46,13],
  [14,39.732027,43.606219,391,185,26],
]) {
  const p=project(lng,lat);
  data.setInt32(i,Math.round(p.x*80485/eastKm),true);
  data.setInt32(i+4,Math.round(p.z*1000),true);
  data.setUint16(i+8,w,true);data.setUint16(i+10,d,true);data.setUint8(i+12,h);
}
for(const [kind,available] of [['loaded',models],['fallback',{}]]) {
  const field=obstacleField(ground);
  const city=cityIndex(rows,null,point,field,null,available);
  assert.deepEqual([...city.landmarkProxies].sort(),['moremall','railway']);
  const buckets=[...city.buckets.values()];
  assert.equal(buckets.reduce((n,b)=>n+b.mapOnly.length,0),kind==='loaded'?2:0);
  assert.equal(buckets.reduce((n,b)=>n+b.rows.length,0),kind==='loaded'?0:2);
  const scene=new T.Scene();
  localSights(scene,{ground,point,obstacles:field,models:available,city},u);
  assert.equal(scene.children.length,kind==='loaded'?10:5);
}
console.log('OSM proxies: retained on fallback, replaced only when models load: ok');

globalThis.window={addEventListener() {}};
globalThis.document={addEventListener() {}};
const named=([lng,lat,name])=>({...project(lng,lat),name});
const cities=[named([39.7280116,43.5917093,'Железнодорожный вокзал Сочи']),
  named([39.732027,43.606219,'МореМолл'])];
const atlas=exploration({cities,point:named,inside:()=>true},[],{found:new Set()},()=>{});
assert.deepEqual(atlas.places.map(p=>[p.group,p.caption]),
  [[2,'железнодорожная станция'],[2,'торговый центр']]);
console.log('Atlas: both landmarks are infrastructure, not settlements: ok');

const cityBytes=await readFile(resolve(root,'city.bin'));
const outlineBytes=await readFile(resolve(root,'footprints.bin'));
const buffer=bytes=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
const slope=(x,z)=>.018+x*.27-z*.13;
for(const polygons of [null,buffer(outlineBytes)]) {
  const field=obstacleField(slope),city=cityIndex(buffer(cityBytes),polygons,point,field,null,models);
  const buckets=[...city.buckets.values()];
  const named=buckets.flatMap(b=>b.complex).filter(b=>b.home);
  assert.equal(named.filter(b=>!b.podium).length,16);
  assert.equal(named.filter(b=>b.podium).length,5);
  const centres=new Set(residences.map(r=>`${r.x},${r.z}`));
  for(const bucket of buckets) for(const i of [...bucket.rows,...bucket.complex.filter(b=>!b.home).map(b=>b.i)]) {
    assert.ok(!centres.has(`${city.data.getInt32(i,true)},${city.data.getInt32(i+4,true)}`),'overlapping proxy');
  }
  for(const building of named) {
    const model=outlineMesh(city.outlines,[building],new T.MeshBasicMaterial());
    for(const scale of [1,5]) {
      model.place(slope,scale);
      const positions=model.mesh.geometry.attributes.position;
      for(let j=0;j<positions.count;j++) {
        const p={x:positions.getX(j),z:positions.getZ(j)},y=positions.getY(j);
        assert.ok(Number.isFinite(y)&&field.top(p,p,scale,WING_MARGIN)>=y-1e-6,'unsafe tower roof');
      }
      if(!building.raised) for(let j=0;j<building.shape.length;j++) {
        const i=building.shape.length+4*j;
        assert.ok(positions.getY(i)<slope(positions.getX(i),positions.getZ(i))*scale,'floating perimeter wall');
      }
    }
  }
}
console.log('Residential footprints: single models on both tiers, perimeters and roof clearances at ×1/×5: ok');
