import * as T from './three.webgpu.min.js';
import { coreWeight } from './reliefPasses.js';
import { atmosphere, skyColour } from './sky.js';

const {Fn,If,float,vec2,vec3,vec4,dot,mix,smoothstep,texture,positionWorld,cameraPosition,reflect}=T.TSL;

function lighting(u,n,relief,d) {
  const {horizon,ao}=relief;
  const city=u.cityShadow?mix(u.cityShadow.r,1,smoothstep(1.05,1.8,d)):1;
  const direct=smoothstep(-.044,.044,u.keyLight.y.asin().sub(horizon)).mul(city);
  const slope=dot(n,u.keyLight).saturate().mul(direct);
  return u.sun.mul(mix(.48,slope,u.shadows)).add(u.sky.mul(mix(1,ao.mul(.76).add(.48),u.shadows)));
}

function detail(u,p,h,d,slope) {
  const fine=texture(u.grain,p.div(.057));
  const mid=texture(u.grain,vec2(p.x.add(p.y),p.y.sub(p.x)).div(.26));
  const broad=texture(u.grain,p.div(.912));
  const ground=mix(fine,mix(mid,broad,smoothstep(1.7,8,d)),smoothstep(.25,3.8,d).mul(.56).add(.44));
  // Orthophotos have almost no information on a vertical rock wall. Project
  // detail from the sides there, anchored to unexaggerated metres. A second
  // scale breaks up the repeat without sliding the stone as the camera moves.
  const weight=slope.mul(slope);
  const cliff=weight.x.add(weight.y);
  const grain=ground.toVar();
  If(cliff.greaterThan(.09),()=>{
    const band=h.add(broad.a.mul(.053)).add(p.x.mul(.12)).sub(p.y.mul(.18));
    // Explicit mip in this non-uniform branch. At 1 km we see roughly a
    // metre per screen pixel; a 512 texel stone tile spans about 200 m.
    const mip=d.mul(u.grain.image.width/200).max(1).log2();
    const east=texture(u.grain,vec2(p.y,band.mul(1.45)).div(.193)).level(mip);
    const north=texture(u.grain,vec2(p.x,band.mul(1.61)).div(.217)).level(mip);
    const wall=mix(east,north,weight.y.div(cliff));
    grain.assign(mix(grain,mix(wall,broad,.21),smoothstep(.09,.83,cliff).mul(.86)));
  });
  return grain.sub(.5);
}

function landColour(u,s) {
  const {grain,photo,cover,h,core,layers,n}=s;
  const tree=smoothstep(.015,.095,photo.g.sub(photo.r.mul(.8))).mul(smoothstep(.09,.27,photo.g).oneMinus());
  const forest=mix(smoothstep(.48,.97,cover.x),tree,core);
  const field=mix(vec3(.23,.17,.078),vec3(.113,.192,.058),smoothstep(.07,.53,cover.x));
  const alpine=smoothstep(1.68,2.14,h.add(grain.a.mul(.26)));
  const turf=mix(mix(field,vec3(.026,.079,.03),forest),vec3(.17,.22,.077),alpine);
  const fracture=grain.g.sub(.24);
  const cliff=s.steep.add(fracture.mul(.38));
  const rock=smoothstep(.105,.32,cliff).max(smoothstep(2.06,2.55,h));
  const snow=smoothstep(2.43,3.04,h.add(grain.a.mul(.52)).add(photo.r.mul(core).mul(.28)))
    .mul(smoothstep(.085,.35,cliff).oneMinus());
  const scree=mix(vec3(.092,.091,.088),vec3(.255,.226,.183),grain.a.add(.5));
  const high=mix(mix(turf,scree,rock),vec3(.49,.62,.75),snow);
  const town=smoothstep(.07,.45,cover.y).oneMinus().mul(core.oneMinus());
  const base=mix(high,vec3(.32,.273,.21),town);
  const far=s.mosaic?mix(base,s.mosaic.mul(1.18),.78):base;
  const outer=s.tile?mix(far,s.tile.colour.rgb.mul(vec3(1.18,1.16,1.2)),s.tile.weight):far;
  const colour=mix(outer,photo.mul(vec3(1.14,1.16,1.17)),core);
  const mineral=rock.mul(.17).add(smoothstep(.15,.43,cliff).mul(.59)).max(snow.mul(.57));
  // Subdue sunlit roof pixels under the real extrusions and the stretched
  // satellite shadows on cliffs. Retain the source colours in the lowlands.
  const bright=smoothstep(.29,.83,colour.g).mul(smoothstep(.14,.42,h).oneMinus());
  const diffuse=mix(base,colour.mul(bright.mul(.39).oneMinus()).add(base.mul(.1)),u.satellite.mul(mineral.oneMinus()));
  // Snow in the optical mosaic already includes direct sun. Recover the
  // darker moraine bands, and keep wind-scoured faces below the shoulder of
  // the tone curve even when the low winter sun lights a south-facing slope.
  const ice=smoothstep(.09,.68,colour.g).mul(snow.max(smoothstep(2.45,3.35,h)));
  const scour=smoothstep(.01,.21,s.steep.add(grain.a.mul(.035)).sub(fracture.mul(.056)));
  const albedo=diffuse.mul(mix(vec3(1),vec3(.49,.62,.79).mul(scour.mul(.29).oneMinus()),ice));
  const crowns=grain.b.sub(.16).mul(forest).mul(alpine.oneMinus()).mul(.94);
  const stone=fracture.mul(rock).mul(mix(1.48,.72,snow));
  const shade=grain.r.mul(.88).add(stone).add(crowns).add(1).max(.24);
  // Soften the bright baked rooftops visible between the extrusions. The
  // contact term belongs to built-up ground, never to the river underneath.
  const built=s.contact.mul(u.buildings);
  const yard=mix(albedo,vec3(.135,.123,.103),built.mul(.59)).mul(shade);
  const depth=smoothstep(.35,.94,s.channel).mul(.84).add(grain.a.mul(.19)).saturate();
  const stream=mix(vec3(.073,.205,.191),vec3(.012,.097,.116),depth);
  const ripple=grain.r.mul(.46).add(grain.g.mul(.21)).add(1);
  const water=stream.mul(ripple).mul(u.sight.mul(1.9).add(1));
  const rivers=mix(yard,water,layers.b.mul(u.rivers));
  const pavement=vec3(.081,.095,.105).add(s.curb.mul(vec3(.21,.195,.16))).add(s.stripe.mul(.31));
  const asphalt=pavement.mul(grain.r.mul(.39).add(1));
  const road=mix(vec3(.65,.48,.29),asphalt,u.satellite);
  const roads=mix(rivers,road,layers.g.mul(u.roads).mul(.96));
  // A single road texel in the overview spans tens of metres.
  // Resolve pools of light in world space instead of lighting that entire
  // strip. Fade to their average before individual lamps start to shimmer.
  const lights=float(0).toVar();
  If(u.lamps.greaterThan(0),()=>{
    const cells=texture(u.grain,positionWorld.xz.div(1.15)).level(0).b;
    const pools=smoothstep(.94,.997,cells);
    const glow=mix(pools.mul(.68).add(.025),.067,smoothstep(4,13,s.d));
    const streets=layers.g.mul(u.roads).mul(tree.mul(.72).oneMinus());
    lights.assign(streets.add(town.mul(.54)).mul(u.lamps).mul(glow));
  });
  const shadow=built.mul(u.shadows).mul(.57).oneMinus();
  return roads.mul(shadow).mul(lighting(u,n,s.relief,s.d)).add(vec3(1,.46,.115).mul(lights));
}

function seaColour(u,p,ray,offshore,grain,d,h,relief) {
  const lake=smoothstep(.04,.16,h);
  const wind=vec2(.029,.011).mul(u.clock);
  // Two crossing wind directions. Warp the short waves with the long swell
  // and the broad, world-locked noise instead of repeating parallel bands.
  const across=vec2(dot(p,vec2(1.63,-.71)),dot(p,vec2(1.86,4.27)));
  const swell=texture(u.grain,across.sub(wind.mul(.36)).add(grain.ar.mul(.11))).ra.sub(.5);
  const waves=texture(u.grain,p.div(.056).add(wind).add(swell.mul(.35))).ra.sub(.5);
  const phase=dot(p,vec2(58,137)).sub(u.clock.mul(1.3)).add(swell.y.mul(4.5)).add(grain.a.mul(4));
  const chop=vec2(phase.sin(),phase.mul(.74).cos()).mul(.013);
  const ripple=waves.mul(.17).add(swell.mul(.084)).add(chop).mul(d.mul(-.17).exp()).mul(mix(1,.32,lake));
  const n=vec3(ripple.x,1,ripple.y).normalize(), reflection=reflect(ray,n);
  const fresnel=dot(n,ray.negate()).saturate().oneMinus().pow(5).mul(.9).add(.04);
  const sunlit=smoothstep(-.044,.044,u.keyLight.y.asin().sub(relief.horizon));
  const glint=dot(reflection,u.keyLight).saturate().pow(220).mul(5).mul(sunlit);
  const shelf=offshore.mul(-.0045).exp();
  const sea=mix(vec3(.007,.062,.105),vec3(.028,.219,.213),shelf);
  const water=mix(sea,vec3(.009,.114,.104),lake);
  // Crests travel towards the beach along the signed-distance gradient.
  // Sheltered mountain lakes reflect their basin without a white surf line.
  const front=offshore.mul(.245).add(u.clock.mul(1.65)).add(swell.y.mul(6)).add(waves.x.mul(1.4));
  const wash=smoothstep(.36,1,front.cos()).mul(.65).add(.35);
  const foam=offshore.mul(-.045).exp().mul(wash).mul(grain.r.add(.56)).mul(lake.oneMinus());
  const light=u.sky.add(u.sun.mul(sunlit.mul(u.keyLight.y).mul(.49)));
  const body=water.mul(swell.x.mul(.12).add(1)).add(foam).mul(light);
  const reflected=mix(skyColour(u,reflection),vec3(.04,.115,.09).mul(light),lake.mul(relief.ao.oneMinus()));
  return mix(body,reflected,fresnel).add(u.sun.mul(glint));
}

function sampleTile(survey,p,d,reach) {
  const {grid:g,atlas,slots,ring,size,radius}=survey;
  const address=p.sub(vec2(g.x,g.z)).div(vec2(g.dx*g.tile,g.dz*g.tile)).max(0);
  const tile=address.floor(),slot=tile.mod(ring);
  const record=texture(slots,slot.add(.5).div(ring)).level(0);
  const valid=record.rg.mul(255).sub(1).sub(tile).abs();
  const alpha=valid.x.max(valid.y).lessThan(.5).select(record.b,0);
  const inner=address.fract().clamp(vec2(.5/size),vec2(1-.5/size));
  const colour=texture(atlas,slot.add(inner).div(ring)).level(0);
  const range=Math.min(radius,reach);
  const weight=alpha.mul(smoothstep(range*.58,range,d).oneMinus());
  return {colour,weight};
}

export function overlay(base,survey,p,d,reach,shade) {
  if(!survey) return base;
  const {colour,weight}=sampleTile(survey,p,d,reach);
  return mix(base,shade?shade(colour):colour.rgb,weight);
}

// R spans [-32,96] m on local tiles. The overview reaches much farther into
// the sea and stores sqrt(distance in pixels) instead. Match the two offshore.
function streetLayers(mask,streets,roads,p,d) {
  const coarse=vec3(smoothstep(.14,.43,mask.r),mask.g.mul(.75),mask.b.mul(.49));
  const pixels=mask.r.mul(255).sub(110).max(0).div(18);
  const distance=pixels.mul(pixels).mul(27);
  if(!streets) return {features:coarse,offshore:distance,contact:float(0),curb:float(0),stripe:float(0),channel:mask.b};
  const {colour:fine,weight}=sampleTile(streets,p,d,4);
  const aa=d.mul(.036).clamp(.055,.18);
  const lanes=smoothstep(aa.negate().add(.438),aa.add(.438),fine.g);
  // The coarse field can be only one sample wide on a residential road.
  // Keep the kerb on the outside of that contour, never across its centre.
  const edge=smoothstep(.405,.491,fine.g).oneMinus().mul(weight).mul(.54);
  const channels=smoothstep(aa.negate().add(.5),aa.add(.5),fine.b);
  const shore=fine.r.mul(128).sub(32);
  const water=smoothstep(-2,2,shore);
  const offshore=mix(distance,shore.max(0),smoothstep(65,96,shore).oneMinus().mul(weight));
  const contact=fine.a.oneMinus().mul(255/128).mul(weight);
  const layers=mix(coarse,vec3(water,lanes,channels),weight);
  const channel=mix(mask.b,fine.b,weight);
  if(!roads) return {features:layers,offshore,contact,curb:edge,stripe:float(0),channel};
  const mark=vec4(0).toVar();
  If(d.lessThan(1.14),()=>{mark.assign(roads.sample(p));});
  const near=smoothstep(.68,1.14,d).oneMinus();
  const walk=mark.a.mul(mark.g.oneMinus());
  const paved=mark.g.max(walk.mul(.82));
  const curb=mix(edge,mark.g.sub(mark.r).add(walk.mul(.91)),near);
  const features=vec3(layers.r,mix(layers.g,paved,near),layers.b);
  return {features,offshore,contact,curb,stripe:mark.b.mul(near),channel};
}

export function createSurface(map,u,light,wire,{photo:photoSurvey,streets,satellite,roads}) {
  const mat=new T.MeshBasicNodeMaterial({fog:false,wireframe:wire});
  mat.colorNode=Fn(()=>{
    const world=positionWorld,p=world.xz,d=world.sub(cameraPosition).length();
    const ray=world.sub(cameraPosition).normalize();
    const core=coreWeight(p,u.extent);
    const uv=p.div(u.extent).add(.5);
    const g=map.region.grid;
    const regionalUV=p.sub(vec2(g.x,g.z)).div(vec2(g.dx*g.cols,g.dz*g.rows));
    const mosaic=map.mosaic?texture(map.mosaic,regionalUV).rgb:null;
    const photo=overlay(texture(map.imagery,uv).rgb,photoSurvey,p,d,10);
    const mask=texture(map.mask,uv).rgb;
    const {features,offshore,contact,curb,stripe,channel}=streetLayers(mask,streets,roads,p,d);
    const layers=features.mul(core);
    const relief=light.sample(p),cover=relief.cover;
    const h=world.y.div(u.scale);
    const grain=detail(u,p,h,d,relief.slope);
    const steep=vec3(relief.slope,1).normalize().z.oneMinus();
    const roughness=mix(.26,.86,smoothstep(.06,.32,steep)).mul(layers.g.oneMinus());
    const bump=grain.rg.sub(vec2(0,.24)).mul(roughness);
    const tilt=relief.slope.mul(u.scale).add(bump);
    const n=vec3(tilt.x,1,tilt.y).normalize();
    const tile=satellite?sampleTile(satellite,p,d,23):null;
    const wet=cover.y.sub(.502).mul(2).saturate();
    const outer=tile&&satellite.waterAlpha?mix(wet,tile.colour.a.oneMinus().mul(255/128),tile.weight):wet;
    const water=layers.r.add(outer.mul(core.oneMinus()));
    // Keep the mixed shoreline, but skip the wave and specular work on
    // inland fragments and the shadow/building work over open sea.
    const lit=vec3(0).toVar();
    If(water.lessThan(.78),()=>{
      lit.assign(landColour(u,{grain,photo,cover,h,core,layers,n,relief,tile,mosaic,d,steep,contact:contact.mul(core),curb,stripe,channel}));
    });
    If(water.greaterThan(.22),()=>{
      const sea=seaColour(u,p,ray,mix(outer.mul(outer).mul(1450),offshore,core),grain,d,h,relief);
      lit.assign(mix(lit,sea,smoothstep(.22,.78,water)));
    });
    return atmosphere(u,lit,world,ray,d);
  })();
  return mat;
}
