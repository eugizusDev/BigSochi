import * as T from './three.webgpu.min.js';
import { landmarkBuilder } from './soaring.js';
import { TRAIN_DWELL_S, TRAIN_SPEED_KM_S, trainPose, trainRoute, trainRun } from './flight/trains.js';

const chartPaths=new WeakMap();
export function drawRailways(ctx,map,view,scale,unit=1) {
  if(!map.railways||!map.style.railways||ctx.canvas.width/scale>=200) return;
  let cells=chartPaths.get(map.railways);
  if(!cells) {
    const groups=new Map();
    for(const [flags,points] of map.railways.tracks) {
      for(let i=1;i<points.length;i++) {
        const [ax,az]=points[i-1],[bx,bz]=points[i];
        const x=Math.floor((ax+bx)/400000),z=Math.floor((az+bz)/400000),key=`${x},${z}`;
        if(!groups.has(key)) groups.set(key,{x:2*x+1,z:2*z+1,mask:0,
          paths:[new Path2D(),new Path2D(),new Path2D(),new Path2D()]});
        const cell=groups.get(key),kind=(flags&1?2:0)+(flags&8?1:0);
        cell.mask|=1<<kind;
        const path=cell.paths[kind];
        path.moveTo(ax/100000,az/100000);path.lineTo(bx/100000,bz/100000);
      }
    }
    cells=[...groups.values()];chartPaths.set(map.railways,cells);
  }
  const {width,height}=ctx.canvas;
  ctx.save();
  ctx.setTransform(scale,0,0,scale,width/2-view.x*scale,height/2-view.z*scale);
  ctx.lineCap='round';ctx.lineJoin='round';
  const visible=cells.filter(c=>Math.abs(c.x-view.x)<width/scale/2+1.5&&Math.abs(c.z-view.z)<height/scale/2+1.5);
  // Two strokes keep the main line legible over both satellite imagery and
  // roads. Mapped sidings are narrower; tunnels have a broken outline.
  for(const tunnel of [0,2]) for(const siding of [0,1]) {
    const kind=tunnel+siding;
    ctx.setLineDash(tunnel?[4*unit/scale,4*unit/scale]:[]);
    ctx.lineWidth=(siding?2.4:3.8)*unit/scale;
    ctx.strokeStyle='#26363a';ctx.globalAlpha=tunnel?.65:.92;
    for(const cell of visible) if(cell.mask&1<<kind) ctx.stroke(cell.paths[kind]);
    ctx.lineWidth=(siding?.8:1.55)*unit/scale;
    ctx.strokeStyle='#f6d2a4';ctx.globalAlpha=tunnel?.7:1;
    for(const cell of visible) if(cell.mask&1<<kind) ctx.stroke(cell.paths[kind]);
  }
  ctx.restore();
}

// Each asset is a single geometry so rails and vehicles remain one draw call
// per visible group instead of one mesh per sleeper or carriage window.
function geometry(build) {
  const b=landmarkBuilder();
  build(b);
  const {positions,normals,colours,signs}=b.cast();
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(positions,3));
  g.setAttribute('normal',new T.BufferAttribute(normals,3));
  g.setAttribute('paint',new T.BufferAttribute(colours,3));
  g.setAttribute('lamp',new T.BufferAttribute(signs,1));
  return g;
}

function finish(u) {
  const {attribute,vec3}=T.TSL;
  const mat=new T.MeshLambertNodeMaterial();
  mat.colorNode=attribute('paint','vec3');
  mat.emissiveNode=vec3(.7,.82,.95).mul(attribute('lamp','float')).mul(u.lamps);
  return mat;
}

function trackFinish() {
  const {attribute,positionGeometry:p,positionWorld,normalLocal,cameraPosition,vec3,smoothstep,mix}=T.TSL;
  const mat=new T.MeshLambertNodeMaterial();
  const paint=attribute('paint','vec3'),info=attribute('railInfo','vec2');
  // The repeated sleeper marks are shaded on the ballast instead of creating
  // tens of thousands of extra meshes. Their spacing is in metres, not UVs.
  const phase=p.z.add(.5).mul(info.x).add(info.y).div(.68).fract().sub(.5).abs();
  const sleeper=smoothstep(.13,.21,phase).oneMinus()
    .mul(p.x.abs().lessThan(1.30).select(1,0))
    .mul(normalLocal.y.greaterThan(.9).select(1,0))
    .mul(paint.r.lessThan(.35).select(1,0))
    .mul(smoothstep(.45,1.25,cameraPosition.sub(positionWorld).length()).oneMinus());
  mat.colorNode=mix(paint,vec3(.13,.095,.075),sleeper.mul(.8));
  return mat;
}

function tracksGeometry(electric) {
  return geometry(b=>{
    b.box([0,0,0],[3.6,.16,1],[.30,.29,.27]);
    for(const x of [-.76,.76]) b.box([x,.16,0],[.14,.16,1],[.70,.72,.72]);
    // OSM's electrification tag indicates contact line, not pole locations;
    // the fine wire and supports are therefore an illustrative reconstruction.
    if(electric) b.box([0,5.65,0],[.045,.045,1],[.38,.40,.39]);
  });
}

function catenaryGeometry() {
  return geometry(b=>{
    const metal=[.40,.43,.42];
    b.post([2.15,-.2,0],.10,.075,6.45,6,metal);
    b.box([.48,5.78,0],[3.45,.12,.12],metal);
    b.box([0,5.55,0],[.12,.24,.12],metal);
  });
}

function carriageGeometry() {
  return geometry(b=>{
    const body=[.81,.84,.83],window=[.045,.13,.19],red=[.64,.08,.08],trim=[.31,.34,.34];
    b.box([0,.6,0],[3.15,3.0,19],body);
    b.box([0,3.6,0],[3.0,.38,19],trim);
    b.box([0,1.05,0],[3.19,.28,19],red);
    for(const side of [-1,1]) for(let i=0;i<7;i++)
      b.box([side*1.59,2.1,(i-3)*2.45],[.07,.92,1.75],window,.05);
    for(const z of [-6.4,6.4]) b.box([0,.2,z],[2.65,.45,1.35],trim);
  });
}

function segments(rows) {
  const cells=new Map();
  function cellAt(x,z) {
    const a=Math.floor(x/2),b=Math.floor(z/2),key=`${a},${b}`;
    if(!cells.has(key)) cells.set(key,{x:2*a+1,z:2*b+1,rows:[[],[]],poles:[],revision:-1});
    return cells.get(key);
  }
  function add(a,b,flags,offset) {
    const length=Math.hypot(b.x-a.x,b.z-a.z);
    const count=Math.ceil(length/.03);
    for(let i=0;i<count;i++) {
      const t=i/count,v=(i+1)/count;
      const p={x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t};
      const q={x:a.x+(b.x-a.x)*v,z:a.z+(b.z-a.z)*v};
      cellAt((p.x+q.x)/2,(p.z+q.z)/2).rows[(flags&4)&&!(flags&8)?1:0].push({
        p,q,bridge:!!(flags&2),offset:(offset+length*t)*1000,
      });
    }
  }
  for(const [flags,path] of rows) {
    if(flags&1) continue; // Below ground: no painted tracks across mountains.
    let offset=0,nextPole=.012;
    for(let i=1;i<path.length;i++) {
      const a={x:path[i-1][0]/100000,z:path[i-1][1]/100000};
      const b={x:path[i][0]/100000,z:path[i][1]/100000};
      const length=Math.hypot(b.x-a.x,b.z-a.z);
      if(length<=.0001) continue;
      add(a,b,flags,offset);
      if((flags&4)&&!(flags&8)) while(nextPole<=offset+length) {
        const t=(nextPole-offset)/length;
        const p={x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,
          heading:Math.atan2(b.x-a.x,b.z-a.z),bridge:!!(flags&2)};
        cellAt(p.x,p.z).poles.push(p);
        nextPole+=.060;
      }
      offset+=length;
    }
  }
  return [...cells.values()];
}

const schedules=new WeakMap();
function timetable(network) {
  const cached=schedules.get(network);
  if(cached) return cached;
  const routes=Object.entries(network.routes).flatMap(([name,value])=>{
    const route=trainRoute(value.points,value.stops);
    if(!route) return [];
    // At startup at least one train dwells at Sochi. Every journey remains
    // an independent repeatable instance, without mutating track geometry.
    const anchor=Math.max(0,route.stops.findIndex(s=>s.name==='Сочи'));
    const phase=anchor*TRAIN_DWELL_S+(route.stops[anchor].at-route.stops[0].at)/TRAIN_SPEED_KM_S-13*3600+
      (name==='airport'?30:name==='mountain'?70:.01);
    const count=Math.max(1,Math.min(32,Math.ceil(route.duration/180)));
    return [{name,route,phase,count}];
  });
  schedules.set(network,routes);
  return routes;
}

// The 2D chart and the 3D meshes must sample exactly the same scheduled
// head position. A map-only preview may pass a different, clearly labelled
// time without advancing the paused flight or mutating this shared network.
export function scheduledTrains(network,seconds) {
  if(!network||!Number.isFinite(seconds)) return [];
  const trains=[];
  for(const {name,route,phase,count} of timetable(network)) for(let j=0;j<count;j++) {
    const run=trainRun(route,seconds+phase+j*route.duration/count);
    const pose=trainPose(route,run.at,run.direction);
    if(pose) trains.push({...pose,name,station:run.station,route,run});
  }
  return trains;
}

const chartStations=new WeakMap();
function stations(network) {
  const cached=chartStations.get(network);
  if(cached) return cached;
  const unique=new Map();
  for(const {route} of timetable(network)) for(const stop of route.stops) {
    if(unique.has(stop.name)) continue;
    const pose=trainPose(route,stop.at,1);
    if(pose) unique.set(stop.name,{...pose,name:stop.name});
  }
  const result=[...unique.values()];
  chartStations.set(network,result);
  return result;
}

export function drawRailwayTraffic(ctx,map,frame,seconds,unit=1) {
  if(!map.railways||!map.style.railways||!Number.isFinite(seconds)) return {trains:0,stations:0};
  const {x,y,w,h,scale}=frame,pad=14*unit;
  const visible=p=>{
    const px=x(p),py=y(p);
    return px>=-pad&&py>=-pad&&px<=w+pad&&py<=h+pad?{px,py}:null;
  };
  let stopCount=0,trainCount=0;
  ctx.save();
  if(w/scale<80) for(const station of stations(map.railways)) {
    const p=visible(station);
    if(!p) continue;
    stopCount++;
    ctx.beginPath();ctx.arc(p.px,p.py,3.8*unit,0,Math.PI*2);
    ctx.fillStyle='#fff5dc';ctx.strokeStyle='#26363a';ctx.lineWidth=1.6*unit;ctx.fill();ctx.stroke();
    if(w/scale<8) {
      ctx.font=`600 ${11*unit}px system-ui`;ctx.textAlign='left';
      ctx.lineWidth=3*unit;ctx.strokeStyle='#162e37';ctx.strokeText(station.name,p.px+7*unit,p.py-6*unit);
      ctx.fillStyle='#fff9e9';ctx.fillText(station.name,p.px+7*unit,p.py-6*unit);
    }
  }
  for(const train of scheduledTrains(map.railways,seconds)) {
    const p=visible(train);
    if(!p) continue;
    trainCount++;
    ctx.save();ctx.translate(p.px,p.py);ctx.rotate(-train.heading);
    // The nose points along the same X/Z heading as the 3D train. A hollow,
    // dashed marker represents a train currently hidden in a tunnel.
    ctx.beginPath();ctx.moveTo(0,7*unit);ctx.lineTo(-4.5*unit,1.5*unit);
    ctx.lineTo(-4.5*unit,-6*unit);ctx.lineTo(4.5*unit,-6*unit);
    ctx.lineTo(4.5*unit,1.5*unit);ctx.closePath();
    ctx.fillStyle=train.tunnel?'#233c48':'#c53c32';
    ctx.strokeStyle='#fff9e9';ctx.lineWidth=2*unit;
    if(train.tunnel) ctx.setLineDash([2.4*unit,2*unit]);
    ctx.fill();ctx.stroke();
    if(train.station&&!train.tunnel) {
      ctx.beginPath();ctx.arc(0,-1*unit,1.7*unit,0,Math.PI*2);
      ctx.fillStyle='#fff9e9';ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
  return {trains:trainCount,stations:stopCount};
}

export function railwayTraffic(scene,map,u) {
  if(!map.railways) return ()=>({tracks:0,trains:0,stationaryTrains:0});
  const cells=segments(map.railways.tracks);
  const trackGeometry=[tracksGeometry(false),tracksGeometry(true)],pole=catenaryGeometry();
  const carriage=carriageGeometry(),material=finish(u),railMaterial=trackFinish();
  const fleet=new T.InstancedMesh(carriage,material,256);
  fleet.count=0;fleet.frustumCulled=false;scene.add(fleet);
  const matrix=new T.Matrix4(),rotation=new T.Quaternion(),position=new T.Vector3(),size=new T.Vector3();
  const axis=new T.Vector3(),forward=new T.Vector3(0,0,1);
  let tracks=0;
  function updateCell(cell,scale,revision) {
    if(!cell.parts) {
      cell.parts=cell.rows.map((rows,kind)=>{
        if(!rows.length) return null;
        const g=trackGeometry[kind].clone(),info=new Float32Array(rows.length*2);
        for(let i=0;i<rows.length;i++) {
          const {p,q,offset}=rows[i];
          info[2*i]=Math.hypot(q.x-p.x,q.z-p.z)*1000;
          info[2*i+1]=offset;
        }
        g.setAttribute('railInfo',new T.InstancedBufferAttribute(info,2));
        const mesh=new T.InstancedMesh(g,railMaterial,rows.length);
        mesh.frustumCulled=false;scene.add(mesh);return mesh;
      });
      if(cell.poles.length) {
        cell.poleMesh=new T.InstancedMesh(pole,material,cell.poles.length);
        cell.poleMesh.frustumCulled=false;scene.add(cell.poleMesh);
      }
    }
    if(cell.revision===revision&&cell.scale===scale) return;
    cell.revision=revision;cell.scale=scale;
    for(let kind=0;kind<cell.rows.length;kind++) {
      const mesh=cell.parts[kind],rows=cell.rows[kind];
      if(!mesh) continue;
      for(let i=0;i<rows.length;i++) {
        const {p,q,bridge}=rows[i],h=bridge?.002:0;
        const a=map.ground(p.x,p.z)*scale+h,b=map.ground(q.x,q.z)*scale+h;
        axis.set(q.x-p.x,b-a,q.z-p.z);
        const length=axis.length();
        rotation.setFromUnitVectors(forward,axis.normalize());
        position.set((p.x+q.x)/2,(a+b)/2+.0002,(p.z+q.z)/2);
        matrix.compose(position,rotation,size.set(.001,.001,length));
        mesh.setMatrixAt(i,matrix);
      }
      mesh.instanceMatrix.needsUpdate=true;
    }
    if(cell.poleMesh) {
      for(let i=0;i<cell.poles.length;i++) {
        const p=cell.poles[i];
        position.set(p.x,map.ground(p.x,p.z)*scale+(p.bridge?.002:0),p.z);
        rotation.setFromAxisAngle(T.Object3D.DEFAULT_UP,p.heading);
        matrix.compose(position,rotation,size.setScalar(.001));
        cell.poleMesh.setMatrixAt(i,matrix);
      }
      cell.poleMesh.instanceMatrix.needsUpdate=true;
    }
  }
  return (state,settings,revision)=>{
    const {pilot}=state,show=settings.railways;
    tracks=0;
    for(const cell of cells) {
      const visible=show&&Math.abs(cell.x-pilot.x)<4&&Math.abs(cell.z-pilot.z)<4;
      if(visible) {
        updateCell(cell,settings.scale,revision);
        tracks+=cell.rows[0].length+cell.rows[1].length;
      }
      if(cell.parts) for(const mesh of cell.parts) if(mesh) mesh.visible=visible;
      if(cell.poleMesh) cell.poleMesh.visible=visible&&Math.hypot(cell.x-pilot.x,cell.z-pilot.z)<2.8;
    }
    fleet.count=0;
    let trains=0,stationaryTrains=0;
    if(show) for(const head of scheduledTrains(map.railways,state.railSeconds)) {
      const {route,run}=head;
      if(head.tunnel||Math.hypot(head.x-pilot.x,head.z-pilot.z)>3) continue;
      trains++;
      stationaryTrains+=Number(!!run.station);
      for(let car=0;car<4&&fleet.count<fleet.instanceMatrix.count;car++) {
        const pose=trainPose(route,run.at-run.direction*.020*car,run.direction);
        if(!pose||pose.tunnel) continue;
        const y=map.ground(pose.x,pose.z)*settings.scale+(pose.bridge?.002:0)+.00035;
        position.set(pose.x,y,pose.z);
        rotation.setFromAxisAngle(T.Object3D.DEFAULT_UP,pose.heading);
        matrix.compose(position,rotation,size.setScalar(.001));
        fleet.setMatrixAt(fleet.count++,matrix);
      }
    }
    fleet.visible=show&&fleet.count>0;
    if(fleet.visible) fleet.instanceMatrix.needsUpdate=true;
    return {tracks,trains,stationaryTrains};
  };
}
