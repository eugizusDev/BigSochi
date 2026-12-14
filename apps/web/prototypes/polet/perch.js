import * as T from './three.webgpu.min.js';

// All positions here are in terrain kilometres. Keep the talons above the
// nearby DEM samples even when the terrain exaggeration changes on pause.
function seatPoint(map,top,scale) {
  const x=top.x/1000,z=top.z/1000;
  let high=map.ground(x,z);
  for(let i=0;i<8;i++) {
    const a=i*Math.PI/4;
    high=Math.max(high,map.ground(x+.014*Math.cos(a),z+.014*Math.sin(a)));
  }
  return new T.Vector3(x,high*scale+.014,z);
}

// A small outcrop with a level crown. Its contact shading and grain are
// attached to the stone, never to the direction of the orbiting camera.
function outcrop(u) {
  const {texture,positionWorld,positionLocal,vec3,smoothstep}=T.TSL;
  const vertices=[0,0,0],faces=[],sides=19;
  const ring=(i,band)=>{
    const a=i*2*Math.PI/sides;
    const noise=Math.sin(a*3+1)*.12+Math.cos(a*7)*.09;
    const r=[0,.014,.025,.048,.075][band]*(1+noise);
    const y=[0,0,-.004+noise*.016,-.026+noise*.06,-.13][band];
    return [r*Math.cos(a),y,r*Math.sin(a)];
  };
  for(let k=0;k<4;k++) for(let i=0;i<sides;i++) {
    vertices.push(...ring(i,k+1));
    const c=1+k*sides+i,d=1+k*sides+(i+1)%sides;
    if(k) faces.push(c-sides,d,c,c-sides,d-sides,d);
    else faces.push(0,d,c);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  const material=new T.MeshStandardNodeMaterial({roughness:1});
  const p=positionWorld.xz.add(positionWorld.y.mul(.57));
  const grain=texture(u.grain,p.mul(13)).r.add(texture(u.grain,p.mul(3)).a).add(texture(u.grain,p.mul(83)).g.mul(.4));
  const shade=smoothstep(.002,.016,positionLocal.xz.length()).mul(.67).add(.33);
  material.colorNode=vec3(.16,.145,.12).mul(grain.mul(.69).add(.19)).mul(shade);
  return new T.Mesh(geometry,material);
}

// In flight the bird has a separately framed foreground pass. During the
// flare transfer that framing to the world camera. Once planted, both the
// feet and the rock live in the terrain scene and share its depth buffer.
export function perchRig(scene,foreground,camera,lens,map,u,root) {
  const rock=outcrop(u),pivot=new T.Group();
  const left=root.getObjectByName('footL'),right=root.getObjectByName('footR');
  const q=new T.Quaternion(),a=new T.Vector3(),b=new T.Vector3();
  let site,scale;
  scene.add(rock,pivot);
  rock.visible=false;
  function locate(perch,terrainScale) {
    rock.visible=!!perch;
    if(!perch) return;
    if(site!==perch.top||scale!==terrainScale) {
      site=perch.top;scale=terrainScale;
      rock.position.copy(seatPoint(map,site,scale));
    }
    return rock.position;
  }
  function place(state,settings,mix) {
    const {perch,pilot}=state;
    if(!perch) {
      if(root.parent!==foreground) foreground.add(root);
      return;
    }
    if(root.parent!==pivot) pivot.add(root);
    pivot.visible=settings.bird;
    if(!pivot.visible) return;
    const contact=perch.phase==='sitting'||perch.phase==='settling'&&perch.t>=3.2;
    const lock=contact?1:mix;
    const y=map.ground(pilot.x,pilot.z)*scale+pilot.agl;
    const target=a.set(pilot.x,y,pilot.z);
    if(contact) target.copy(rock.position);
    else if(perch.phase==='leaving') target.lerp(rock.position,lock);
    else target.y+=mix*(rock.position.y-map.ground(rock.position.x,rock.position.z)*scale);
    const yaw=Math.PI-state.bodyDeg*Math.PI/180;
    q.setFromAxisAngle(T.Object3D.DEFAULT_UP,yaw);
    const size=left ? .115 : .04;
    if(lock===1||!left) {
      pivot.position.copy(target);
      pivot.quaternion.copy(q);
      pivot.scale.setScalar(size);
    } else {
      lens.updateMatrixWorld();
      const m=camera.projectionMatrix.elements;
      const depth=.18;
      const screen=b.set(0,0,0).project(lens);
      const flightSize=depth*lens.projectionMatrix.elements[5]/(-lens.matrixWorldInverse.elements[14]*m[5]);
      pivot.position.set(screen.x*depth/m[0],screen.y*depth/m[5],-depth).applyMatrix4(camera.matrixWorld);
      pivot.position.lerp(target,lock);
      pivot.quaternion.copy(lens.quaternion).invert().premultiply(camera.quaternion).slerp(q,lock);
      pivot.scale.setScalar(T.MathUtils.lerp(flightSize,size,lock));
    }
    // Cancel the rig's horizontal offset so body turns pivot around the feet.
    if(left&&lock===1) {
      left.getWorldPosition(a);right.getWorldPosition(b);
      root.worldToLocal(a.lerp(b,.5));
      root.position.set(-a.x,0,-a.z);
    }
  }
  function measure() {
    if(!rock.visible||!pivot.visible||!left) return;
    left.getWorldPosition(a);right.getWorldPosition(b);
    a.lerp(b,.5);
    const errorM=1000*Math.hypot(a.x-rock.position.x,a.z-rock.position.z);
    b.copy(rock.position).project(camera);
    return {errorM,ankleM:(a.y-rock.position.y)*1000,at:rock.position.toArray(),u:(1+b.x)/2,v:(1-b.y)/2};
  }
  return {locate,place,measure};
}
