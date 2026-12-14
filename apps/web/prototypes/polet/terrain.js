import * as T from './three.webgpu.min.js';
import { readTerrain } from './airway.js';
import { sceneSize } from './flight/grid.js';
import { insideFlight, localWeight, project, unproject } from './flight/range.js';
import { groundSampler, localSurvey, regionalSurvey } from './relief.js';
import { chartPixels, chartStyle, paintChart } from './chartPaint.js';
import { cityIndex } from './footprints.js';
import { quayIndex } from './harbour.js';
import { streetIndex } from './streets.js';
import { obstacleField } from './flight/clearance.js';
import { districtIndex } from './district.js';
import { scenery } from './scenery.js';
import { residences } from './residences.js';

const clamp = T.MathUtils.clamp;
const startup=document.documentElement.dataset.startup;
const cities = [
  [39.722,43.589,'Сочи'], [39.844,43.5503,'Большой Ахун'], [39.92370,43.42538,'Адлер'],
  [39.9559,43.4058,'Сириус'], [39.86926,43.51352,'Хоста'], [39.79408,43.54922,'Мацеста'],
  [39.27516,43.95486,'Аше'], [39.33175,43.91030,'Лазаревское'], [39.58541,43.70330,'Лоо'],
  [39.65,43.654,'Дагомыс'], [40.2065,43.6797,'Красная Поляна'], [40.299,43.673,'Роза Хутор'],
  [40.1244,43.7274,'Ачишхо'], [40.3312,43.6133,'Каменный Столб'], [39.9031,43.9538,'Фишт'],
  [39.9958,43.5209,'Ахштырское ущелье'], [39.8228,43.5597,'Орлиные скалы'],
  [39.074,44.105,'Туапсе'], [38.078,44.562,'Геленджик'], [37.769,44.723,'Новороссийск'],
  [37.316,44.895,'Анапа'], [38.976,45.035,'Краснодар'], [40.102,44.609,'Майкоп'],
  [40.282,44.289,'Хаджох'], [41.12941,44.99936,'Армавир'], [41.974,45.043,'Ставрополь'],
  [40.25823,43.29645,'Гагра'], [40.542,43.479,'Озеро Рица'], [41.016,43.002,'Сухум'],
  [41.279,43.565,'Архыз'], [41.624,43.291,'Домбай'], [41.744,43.445,'Теберда'],
  [42.4392,43.355,'Эльбрус'], [42.716,43.906,'Кисловодск'], [43.07067,44.03977,'Пятигорск'],
  [43.59666,43.47696,'Нальчик'], [42.728,43.045,'Ушба'], [43.113,43.0,'Шхара'],
  [42.704,42.268,'Кутаиси'], [41.636,41.65,'Батуми'], [41.87169,42.50721,'Зугдиди'],
  [40.52,41.026,'Ризе'], [39.721,41.002,'Трабзон'], [38.389,40.914,'Гиресун'],
  [36.471,45.356,'Керчь'], [40.7903,44.10927,'Псебай'], [44.65361,43.73558,'Моздок'],
  [39.95588,43.40197,'Стадион «Фишт»'], [39.949949,43.404545,'Ледовый дворец «Большой»'],
  [39.954692,43.405496,'Чаша Олимпийского огня'], [39.718525,43.580799,'Морской вокзал'],
  [39.7280116,43.5917093,'Железнодорожный вокзал Сочи'], [39.732027,43.606219,'МореМолл'],
  [39.843337,43.550524,'Башня на Ахуне'],
  ...[...new Set(residences.map(r=>r.name))].map(name=>{
    const group=residences.filter(r=>r.name===name),site=group[Math.floor(group.length/2)];
    return [39.7+site.x/80485,43.7-site.z/111132,name];
  }),
];

function atlas(photograph,layers,dem,heights) {
  const canvas=document.createElement('canvas');
  canvas.width=dem.cols;canvas.height=dem.rows;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const base=chartPixels(ctx,photograph),mask=chartPixels(ctx,layers);
  const frame=ctx.createImageData(dem.cols,dem.rows);
  const {widthKm,depthKm}=sceneSize();
  const halfX=500*widthKm,halfZ=500*depthKm;
  function paint(style) {
    paintChart(frame,{heights,photo:base,mask,local:{x:-halfX,z:-halfZ,halfX,halfZ},
      dx:2*halfX/dem.cols,dz:2*halfZ/dem.rows},style);
    ctx.putImageData(frame,0,0);
  }
  function localCover(u,v) {
    const j=4*(Math.round(u*(dem.cols-1))+dem.cols*Math.round(v*(dem.rows-1)));
    if(mask[j]>42||mask[j+2]>65) return null;
    const green=base[j+1]-base[j];
    return {trees:mask[j+1]<30?clamp((green-5)/26,0,1):0,urban:0};
  }
  return {raster:canvas,paint,localCover};
}

function regionalAtlas({base,metres,grid},picture) {
  const {width:w,height:h,data}=base.image;
  const raster=document.createElement('canvas');
  raster.width=w;raster.height=h;
  const ctx=raster.getContext('2d',{willReadFrequently:true}),frame=ctx.createImageData(w,h);
  const photo=picture&&chartPixels(ctx,picture.image);
  const dx=grid.dx*grid.stepX,dz=grid.dz*grid.stepY;
  function paint(style) {
    paintChart(frame,{land:data,heights:metres,photo,dx:dx*1000,dz:dz*1000},style);
    ctx.putImageData(frame,0,0);
  }
  return {raster,paint,x:grid.x-dx/2,z:grid.z-dz/2,width:w*dx,depth:h*dz};
}

async function texture(path,low,photo=false) {
  const loader=new T.TextureLoader();
  const name=path.split('/').pop().split('.')[0];
  const small=low&&photo&&startup
    ?await loader.loadAsync(`./startup/${name}.webp?v=${startup}`).catch(()=>null):null;
  const tex=small??await loader.loadAsync(path);
  if(photo) tex.colorSpace=T.SRGBColorSpace;
  tex.anisotropy=low?2:8;
  tex.flipY=false;
  if(low&&!small) {
    const scaled=document.createElement('canvas');
    scaled.width=tex.image.width/2;scaled.height=tex.image.height/2;
    scaled.getContext('2d').drawImage(tex.image,0,0,scaled.width,scaled.height);
    tex.image=scaled;
  }
  return tex;
}

// Decode the compact transfer representations natively. The original files
// remain usable by the planner, older browsers and partially cached releases.
async function binary(path) {
  if(startup&&typeof DecompressionStream!=='undefined') {
    try {
      const name=path.split('/').pop().split('.')[0];
      const r=await fetch(`./startup/${name}.bin?v=${startup}`);
      if(r.ok) {
        const bytes=await new Response(r.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
        if(name==='terrain') {
          const heights=new Int16Array(bytes);
          for(let i=1;i<heights.length;i++) heights[i]+=heights[i-1];
        }
        return bytes;
      }
    } catch { /* Retry the uncompressed original below. */ }
  }
  const r=await fetch(path,{cache:'no-cache'});
  if(!r.ok) throw Error(`Missing binary: ${path}`);
  return r.arrayBuffer();
}

async function surveys(low) {
  const {region,photo,streets,satellite}=await regionalSurvey();
  const version=satellite?.meta.overview;
  const [mosaic,paths]=await Promise.all([
    version?texture(`./satellite/overview.jpg?v=${version}`,low,true).catch(()=>null):null,
    streets?.meta.ways?binary(`./streets/ways.bin?v=${streets.meta.ways}`).catch(()=>null):null,
  ]);
  return {region,photo,streets,satellite,mosaic,paths};
}

async function railwaySurvey() {
  try {
    const r=await fetch('./railways.json',{signal:AbortSignal.timeout(7000)});
    if(!r.ok) return null;
    const data=await r.json();
    const position=p=>Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
    const tracks=Array.isArray(data?.tracks)&&data.tracks.length<20000&&data.tracks.every(row=>
      Array.isArray(row)&&Number.isInteger(row[0])&&Array.isArray(row[1])&&row[1].length>=2&&row[1].every(position));
    const routes=data?.routes&&typeof data.routes==='object'&&Object.values(data.routes).every(route=>
      Array.isArray(route.points)&&route.points.every(p=>position(p)&&Number.isInteger(p[2]))&&
      Array.isArray(route.stops)&&route.stops.every(p=>Array.isArray(p)&&typeof p[0]==='string'&&Number.isInteger(p[1])));
    return data?.version===1&&tracks&&routes?data:null;
  } catch { return null; }
}

export async function terrain(tier) {
  const low=tier==='low';
  const version=document.documentElement.dataset.district;
  const [{grid,heights,local},imagery,mask,buildings,footprints,outer,parcels,models,railways]=await Promise.all([
    readTerrain('./',binary).then(async({grid,heights})=>({grid,heights,local:await localSurvey(heights,grid)})),
    texture('./caucasus.jpg',low,true),texture('./layers.webp',low),
    binary('./city.bin').catch(()=>null),low?null:binary('./footprints.bin').catch(()=>null),
    surveys(low),
    version&&!low?binary(`./district.bin?v=${version}`).catch(()=>null):null,
    scenery(),railwaySurvey(),
  ]);
  const {region,photo,streets,satellite,mosaic,paths}=outer;
  const ways=streetIndex(paths);
  const overview=regionalAtlas(region,mosaic);
  const {widthKm:width,depthKm:depth}=sceneSize();
  const point=([lng,lat,name])=>({...project(lng,lat),name});
  const ground=groundSampler(local,region);
  const obstacles=obstacleField(ground);
  const district=districtIndex(parcels,buildings);
  const city=cityIndex(buildings,footprints,point,obstacles,district,models);
  const quays=quayIndex(streets?.meta.quays??[],point);
  const rivers=(streets?.meta.rivers??[]).map(r=>({name:r.name,points:r.points.map(point)}));
  const ll=p=>{const {lng,lat}=unproject(p);return [lng,lat];};
  const inside=p=>insideFlight(unproject(p));
  const core=atlas(imagery.image,mask.image,grid,heights);
  const survey=(x,z)=>localWeight(x,z)>.5?local:region;
  const detailedAt=(x,z)=>survey(x,z).field.detailedAt(x,z);
  const cover=(x,z)=>survey(x,z)===local?core.localCover(.5+x/width,.5+z/depth):region.cover(x,z);
  let style,key;
  function paint(options) {
    const next=chartStyle(options),id=JSON.stringify(next);
    // The railway is a vector overlay. Toggling it must not repaint the
    // expensive satellite/terrain raster or invalidate photo thumbnails.
    if(key===id) {style.railways=options.railways;return;}
    style={...next,railways:options.railways};key=id;
    overview.paint(style);core.paint(style);
  }
  return {local,region,photo,streets,satellite,overview,mosaic,width,depth,ll,point,ground,obstacles,inside,imagery,mask,city,rivers,quays,ways,district,railways,
    cities:cities.map(point),models,cover,detailedAt,paint,raster:core.raster,get style(){return style;}};
}
