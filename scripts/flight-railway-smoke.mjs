// Verify the bundled OSM network and actual instanced traffic in a build.
// Usage: node --experimental-default-type=module scripts/flight-railway-smoke.mjs out/flight-landmarks
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root=resolve(process.argv[2]??'out/flight-landmarks');
const load=path=>import(pathToFileURL(resolve(root,path)).href);
const T=await load('three.webgpu.min.js');
const {railwayTraffic,scheduledTrains,drawRailwayTraffic}=await load('railways.js');
const {project}=await load('flight/range.js');
const raw=JSON.parse(await readFile(resolve(root,'railways.json'),'utf8'));
assert.equal(raw.version,1);
assert.ok(raw.tracks.length>900);
for(const name of ['coast','mountain','airport']) {
  const route=raw.routes[name];
  assert.ok(route.points.length>20&&route.stops.length>=2,name);
  assert.ok(route.stops.every((stop,i)=>i===0||stop[1]>route.stops[i-1][1]),name);
}
assert.ok(raw.tracks.some(([flags])=>flags&1),'tunnel tags retained');
assert.ok(raw.tracks.some(([flags])=>flags&2),'bridge tags retained');
assert.ok(raw.tracks.some(([flags])=>flags&4),'electrification tags retained');
assert.ok(raw.tracks.some(([flags])=>flags&8),'siding tags retained');
const scene=new T.Scene(),u={lamps:T.TSL.float(0)};
const update=railwayTraffic(scene,{railways:raw,ground:()=>0},u);
const pilot=project(39.7280116,43.5917093),settings={roads:false,railways:true,scale:1};
const stats=update({pilot,railSeconds:13*3600},settings,0);
assert.ok(stats.tracks>100&&stats.trains>0&&stats.stationaryTrains>0,JSON.stringify(stats));
const fleet=scene.children[0],position=new T.Matrix4(),a=new T.Vector3(),b=new T.Vector3();
fleet.getMatrixAt(0,position);
a.setFromMatrixPosition(position);
const heads=scheduledTrains(raw,13*3600);
const first=heads.find(head=>!head.tunnel&&Math.hypot(head.x-pilot.x,head.z-pilot.z)<3);
assert.ok(first&&Math.hypot(first.x-a.x,first.z-a.z)<1e-6,'map and 3D sample the same train');
assert.ok(scene.children.some(mesh=>mesh.geometry?.getAttribute('railInfo')),'sleeper shading data exists');
const translated=[];
const ctx={save(){},restore(){},beginPath(){},arc(){},fill(){},stroke(){},strokeText(){},fillText(){},
  moveTo(){},lineTo(){},closePath(){},rotate(){},setLineDash(){},
  translate(x,y){translated.push([x,y]);}};
const frame={w:1000,h:700,scale:300,x:p=>500+(p.x-pilot.x)*300,y:p=>350+(p.z-pilot.z)*300};
const chart=drawRailwayTraffic(ctx,{railways:raw,style:{railways:true}},frame,13*3600);
assert.ok(chart.trains>0&&chart.stations>0);
assert.ok(Math.hypot(translated[0][0]-frame.x(first),translated[0][1]-frame.y(first))<1e-6,
  'map marker uses the same scheduled head position as the 3D train');
assert.equal(drawRailwayTraffic(ctx,{railways:raw,style:{railways:false}},frame,13*3600).trains,0);
update({pilot,railSeconds:13*3600+10},settings,0);
fleet.getMatrixAt(0,position);
b.setFromMatrixPosition(position);
assert.ok(a.distanceTo(b)<1e-8,'train stays stopped at a station');
translated.length=0;
drawRailwayTraffic(ctx,{railways:raw,style:{railways:true}},frame,13*3600+10);
assert.ok(Math.hypot(translated[0][0]-frame.x(first),translated[0][1]-frame.y(first))<1e-6,
  'map marker stays at the same station');
update({pilot,railSeconds:13*3600+40},settings,0);
fleet.getMatrixAt(0,position);
b.setFromMatrixPosition(position);
assert.ok(a.distanceTo(b)>.00001,'train departs along the mapped route');
translated.length=0;
drawRailwayTraffic(ctx,{railways:raw,style:{railways:true}},frame,13*3600+40);
// 3D instance matrices are Float32; allow their sub-centimetre rounding.
assert.ok(Math.hypot(translated[0][0]-frame.x(b),translated[0][1]-frame.y(b))<.001,
  'moving map marker stays aligned with the 3D train');
const hidden=update({pilot,railSeconds:13*3600+40},{roads:true,railways:false,scale:1},0);
assert.equal(hidden.tracks,0);
assert.equal(hidden.trains,0);
assert.deepEqual(railwayTraffic(new T.Scene(),{railways:null},u)(),{tracks:0,trains:0,stationaryTrains:0});
console.log(`Rail traffic: ${raw.tracks.length} OSM ways; ${stats.tracks} visible segments; station dwell and departure: ok`);
