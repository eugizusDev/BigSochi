import * as T from './three.module.min.js';
import { readTerrain, elevation } from './airway.js';

const coarse = matchMedia('(pointer:coarse)').matches;
const clamp = T.MathUtils.clamp;
const cities = [
  [39.722,43.589,'Сочи'], [39.844,43.5503,'Большой Ахун'], [39.918,43.425,'Адлер'],
  [39.9559,43.4058,'Сириус'], [39.874,43.514,'Хоста'], [39.791,43.55,'Мацеста'],
  [39.206,43.994,'Аше'], [39.314,43.909,'Лазаревское'], [39.58,43.70,'Лоо'],
  [39.65,43.654,'Дагомыс'], [40.2065,43.6797,'Красная Поляна'], [40.299,43.673,'Роза Хутор'],
  [40.1244,43.7274,'Ачишхо'], [40.3312,43.6133,'Каменный Столб'], [39.9031,43.9538,'Фишт'],
  [39.9958,43.5209,'Ахштырское ущелье'], [39.8228,43.5597,'Орлиные скалы'],
];

function atlas(photograph, layers, dem, heights) {
  const canvas = document.createElement('canvas');
  canvas.width = dem.cols;
  canvas.height = dem.rows;
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  const read = picture => {
    ctx.drawImage(picture,0,0,dem.cols,dem.rows);
    return ctx.getImageData(0,0,dem.cols,dem.rows);
  };
  const base = read(photograph).data, mask = read(layers).data;
  const frame = ctx.createImageData(dem.cols,dem.rows);
  function paint({surface, roads, rivers, relief}) {
    const data = frame.data;
    for (let i=0;i<heights.length;i++) {
      const j = i*4, h = heights[i];
      const shadow = relief ? clamp((h - (heights[i-dem.cols-1] ?? h))*.45,-48,52) : 0;
      const road = roads ? mask[j+1]*.83 : 0;
      const river = rivers ? mask[j+2]*.74 : 0;
      if (mask[j]>68) {
        data[j]=25; data[j+1]=170-mask[j]*.25; data[j+2]=180-mask[j]*.17;
      } else {
        const depth = h*.048+shadow;
        const satellite = surface==='satellite';
        data[j]=(satellite ? base[j]+shadow*.52 : 70+depth)+road;
        data[j+1]=(satellite ? base[j+1]+shadow*.52 : 124+depth*.7)+road*.9+river;
        data[j+2]=(satellite ? base[j+2]+shadow*.52 : 91+depth*.96)+road*.6+river;
      }
      data[j+3]=255;
    }
    ctx.putImageData(frame,0,0);
  }
  return {raster:canvas,paint};
}

async function texture(path, photo=false) {
  const tex = await new T.TextureLoader().loadAsync(path);
  if (photo) tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  if(coarse) {
    const scaled = document.createElement('canvas');
    scaled.width=2048;scaled.height=1620;
    scaled.getContext('2d').drawImage(tex.image,0,0,2048,1620);
    tex.image = scaled;
  }
  return tex;
}

export async function terrain() {
  const [{grid, heights}, imagery, mask, buildings] = await Promise.all([
    readTerrain('./'), texture('./caucasus.jpg',true), texture('./layers.webp'),
    fetch('./city.bin').then(r=>r.ok?r.arrayBuffer():null).catch(()=>null),
  ]);
  const {west,east,north,south} = grid;
  const width = (east-west)*111.32*Math.cos((north+south)*Math.PI/360);
  const depth = (north-south)*111.132;
  const point = ([lng,lat,name]) => ({
    x: ((lng-west)/(east-west)-.5)*width, z: ((north-lat)/(north-south)-.5)*depth, name,
  });
  const ll = ({x,z}) => [west+(x/width+.5)*(east-west), north-(z/depth+.5)*(north-south)];
  const ground = (x,z) => elevation(grid,heights,ll({x,z}))/1000;
  const inside = p => Math.abs(p.x)<=width/2+1e-6 && Math.abs(p.z)<=depth/2+1e-6;
  return { grid, heights, width, depth, ll, point, ground, inside, imagery, mask, buildings,
    cities:cities.map(point), ...atlas(imagery.image,mask.image,grid,heights) };
}

// Tiles share a six-sample edge grid. Morph the high resolution boundaries
// to this grid so a change of detail cannot expose a crack in the mountains.
function meshTile(map, left, top, stride) {
  const {grid,heights,width,depth} = map;
  const n=120/stride;
  const geometry=new T.PlaneGeometry(width/14,depth/8,n,n);
  geometry.rotateX(-Math.PI/2);
  const pos=geometry.getAttribute('position');
  const sample=i=>Math.max(0,heights[i])*.001;
  for(let row=0;row<=120;row+=stride) {
    for(let col=0;col<=120;col+=stride) {
      const i=(top+row)*grid.cols+left+col;
      const edgeX=col===0||col===120, edgeZ=row===0||row===120;
      const offset=edgeX ? row%6 : edgeZ ? col%6 : 0;
      const jump=edgeX?grid.cols:1;
      const start=i-offset*jump;
      const h=offset?T.MathUtils.lerp(sample(start),sample(start+6*jump),offset/6):sample(i);
      pos.setY((row*(n+1)+col)/stride,h);
    }
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function terrainTiles(map, material) {
  const group=new T.Group();
  for(let y=0;y<8;y++) for(let x=0;x<14;x++) {
    const far=meshTile(map,x*120,y*120,6);
    const tile=new T.Mesh(far,material);
    tile.position.set((x-6.5)*map.width/14,0,(y-3.5)*map.depth/8);
    tile.userData={x,y,far,close:null};
    group.add(tile);
  }
  function adapt({x,z}) {
    for(const tile of group.children) {
      const d=Math.hypot(tile.position.x-x,tile.position.z-z);
      const t=tile.userData;
      tile.visible=d<64;
      if(d<12) {
        t.close??=meshTile(map,t.x*120,t.y*120,coarse?2:1);
        tile.geometry=t.close;
      } else if(d>15 && t.close) {
        tile.geometry=t.far;
        t.close.dispose();t.close=null;
      }
    }
  }
  return {group,adapt};
}

export function cityBlocks(scene,map) {
  const buckets=new Map();
  const data = new DataView(map.buildings ?? new ArrayBuffer(0));
  for(let i=0;i+14<=data.byteLength;i+=14) {
    const x=Math.floor(data.getInt32(i,true)/2000), z=Math.floor(data.getInt32(i+4,true)/2000);
    const id=x*128+z;
    if(!buckets.has(id)) buckets.set(id,{x:x*2+1,z:z*2+1,rows:[],mesh:null});
    buckets.get(id).rows.push(i);
  }
  const cube=new T.BoxGeometry(1,1,1);
  const walls=new T.MeshLambertMaterial();
  const matrix=new T.Matrix4(), tint=new T.Color();
  const palette=['#dbcaaa','#e9d8bd','#bdb2a1','#b0876d','#cfd3cc','#a9b5b7'];
  function populate(bucket,scale) {
    const group=new T.InstancedMesh(cube,walls,bucket.rows.length);
    for(const [j,i] of bucket.rows.entries()) {
      const x=data.getInt32(i,true)/1000, z=data.getInt32(i+4,true)/1000;
      const w=data.getUint16(i+8,true)/1000, d=data.getUint16(i+10,true)/1000;
      const h=data.getUint8(i+12)/1000, foot=.012+Math.min(.07,Math.max(w,d)*.33)*scale;
      const base=map.ground(x,z)*scale;
      matrix.makeRotationY(-data.getUint8(i+13)*Math.PI/255);
      matrix.scale(new T.Vector3(w,h+foot,d)).setPosition(x,base+(h-foot)*.5,z);
      group.setMatrixAt(j,matrix);
      group.setColorAt(j,tint.set(h>.03?'#f4f3e8':palette[j%palette.length]));
    }
    group.computeBoundingSphere();
    scene.add(group);
    bucket.mesh=group;
    bucket.scale=scale;
  }
  return (pos, scale, show) => {
    for(const b of buckets.values()) {
      const d=Math.hypot(pos.x-b.x,pos.z-b.z);
      if(b.mesh && (d>10 || b.scale!==scale)) {
        scene.remove(b.mesh);b.mesh.dispose();b.mesh=null;
      }
      const near=show && d<(coarse?4.6:7);
      if(near && !b.mesh) populate(b,scale);
      if(b.mesh) b.mesh.visible=near;
    }
  };
}
