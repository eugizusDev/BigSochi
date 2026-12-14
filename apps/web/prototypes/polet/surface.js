import * as T from './three.webgpu.min.js';
import { coreWeight } from './reliefPasses.js';
import { atmosphere, skyColour } from './sky.js';

const {Fn,If,float,vec2,vec3,vec4,dot,mix,smoothstep,texture,positionWorld,cameraPosition,reflect}=T.TSL;

function lighting(u,n,relief,city) {
  const {horizon,ao}=relief;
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
  const micro=vec3(0).toVar();
  if(u.rock) {
    // Both layers wrap. Avoid aligning repeated cracks with the DEM grid.
    const pasture=texture(u.rock,p.div(.076).add(broad.ra.mul(.31))).depth(1).rgb;
    micro.assign(pasture.sub(.5).mul(smoothstep(1.6,6,d).oneMinus()));
  }
  If(cliff.greaterThan(.09),()=>{
    const band=h.add(broad.a.mul(.053)).add(p.x.mul(.12)).sub(p.y.mul(.18));
    // Explicit mip in this non-uniform branch. At 1 km we see roughly a
    // metre per screen pixel; a 512 texel stone tile spans about 200 m.
    const mip=d.mul(u.grain.image.width/200).max(1).log2();
    const eastUV=vec2(p.y,band.mul(1.45)).div(.193),northUV=vec2(p.x,band.mul(1.61)).div(.217);
    const east=texture(u.grain,eastUV).level(mip);
    const north=texture(u.grain,northUV).level(mip);
    const wall=mix(east,north,weight.y.div(cliff));
    grain.assign(mix(grain,mix(wall,broad,.21),smoothstep(.09,.83,cliff).mul(.86)));
    if(u.rock) {
      const ledge=vec2(p.x.mul(.17).add(p.y.mul(.12)),h.negate().mul(.95))
        .add(broad.ar.sub(.5).mul(.024));
      const level=mip.add(.66);
      const a=texture(u.rock,ledge.add(vec2(p.y,0)).div(.173)).depth(0).level(level).rgb;
      const b=texture(u.rock,ledge.add(vec2(p.x,0)).div(.236)).depth(0).level(level).rgb;
      const joint=texture(u.rock,vec2(p.x.add(p.y.mul(.77)),h.negate().add(p.x.mul(.19))).div(.043))
        .depth(0).level(mip.add(2.44)).rgb;
      const face=mix(a,b,weight.y.div(cliff)).add(joint.sub(.5).mul(.64)).sub(.5);
      micro.assign(mix(micro,face,smoothstep(.09,.59,cliff)));
    }
  });
  // Keep the 7-14 m scale on wooded slopes after individual crown cards
  // recede. The general-purpose grain becomes much coarser at that range.
  const stand=texture(u.grain,p.div(.37).add(broad.ar.mul(.06))).br;
  const treetops=stand.x.mul(.72).add(mid.b.mul(.53)).add(stand.y.mul(.43)).sub(1.16);
  return {grain:grain.sub(.5),micro,treetops};
}

function landColour(u,s) {
  const {grain,photo,cover,h,core,layers,n,micro,parcel}=s;
  const hill=smoothstep(.28,.92,h);
  const tree=smoothstep(.006,mix(.043,.023,hill),photo.g.sub(photo.r.mul(.9)))
    .mul(smoothstep(.12,.29,photo.g).oneMinus());
  const forest=mix(smoothstep(.48,.97,cover.x),tree,core);
  const field=mix(vec3(.23,.17,.078),vec3(.113,.192,.058),smoothstep(.07,.53,cover.x));
  const alpine=smoothstep(1.68,2.14,h.add(grain.a.mul(.26)));
  const turf=mix(mix(field,vec3(.026,.079,.03),forest),vec3(.17,.22,.077),alpine);
  const fracture=grain.g.sub(.24);
  const cliff=s.steep.add(fracture.mul(.38));
  const rock=smoothstep(.11,.34,cliff.add(micro.b.mul(.12))).max(smoothstep(2.06,2.55,h));
  const snow=smoothstep(2.43,3.04,h.add(grain.a.mul(.52)).add(photo.r.mul(core).mul(.28)))
    .mul(smoothstep(.085,.35,cliff).oneMinus());
  const scree=mix(vec3(.081,.081,.078),vec3(.285,.259,.222),grain.a.add(.5).add(micro.b.mul(.42)).saturate());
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
  const canopy=forest.mul(alpine.oneMinus()).mul(rock.oneMinus());
  const range=smoothstep(.78,3.8,s.d);
  const leaves=mix(vec3(.026,.058,.031),vec3(.049,.091,.042),range);
  const tinted=mix(colour,leaves,canopy.mul(.69));
  const diffuse=mix(base,tinted.mul(bright.mul(.57).oneMinus()).add(base.mul(.08)),u.satellite.mul(mineral.oneMinus()));
  // Snow in the optical mosaic already includes direct sun. Recover the
  // darker moraine bands, and keep wind-scoured faces below the shoulder of
  // the tone curve even when the low winter sun lights a south-facing slope.
  const ice=smoothstep(.09,.68,colour.g).mul(snow.max(smoothstep(2.45,3.35,h)));
  const scour=smoothstep(.01,.21,s.steep.add(grain.a.mul(.035)).sub(fracture.mul(.056)));
  const albedo=diffuse.mul(mix(vec3(1),vec3(.49,.62,.79).mul(scour.mul(.29).oneMinus()),ice));
  const crowns=mix(grain.b.sub(.33),s.treetops,range).mul(canopy).mul(1.54);
  const stone=fracture.mul(rock).mul(mix(1.48,.72,snow));
  const shade=grain.r.mul(.64).add(stone).add(crowns).add(micro.b.mul(rock.mul(.91).add(.91))).add(1).max(.26);
  // Soften the bright baked rooftops visible between the extrusions. The
  // contact term belongs to built-up ground, never to the river underneath.
  const built=s.contact.mul(u.buildings);
  const yard=mix(albedo,vec3(.129,.133,.119),built.mul(.72)).mul(shade);
  const lawn=mix(vec3(.095,.165,.053),vec3(.035,.107,.049),parcel.b.mul(2).saturate());
  const paver=positionWorld.xz.mul(570).fract().sub(.5).abs();
  const joint=smoothstep(.39,.5,paver.x.max(paver.y)).mul(smoothstep(.24,.62,s.d).oneMinus());
  const plaza=vec3(.285,.258,.225).mul(joint.mul(.18).oneMinus());
  const paving=mix(mix(vec3(.118,.122,.121),plaza,smoothstep(.58,.78,parcel.g)),
    vec3(.33,.282,.213),smoothstep(.82,.98,parcel.g));
  // Clay uses red + green. Filtering between a blue pool and its stone
  // coping must never turn the water's edge into an orange clay court.
  const clay=smoothstep(.35,.64,parcel.r).mul(smoothstep(.14,.37,parcel.g));
  const mineralYard=mix(paving,vec3(.28,.11,.06),clay);
  const park=mix(yard,lawn.mul(shade),parcel.r.mul(1.15).min(.82));
  const lots=mix(park,mineralYard.mul(shade.mul(.46).add(.54)),parcel.g.mul(1.8).min(.89));
  const paint=parcel.r.min(parcel.g).mul(smoothstep(.075,.3,parcel.b)).mul(.64);
  const basin=mix(vec3(.021,.158,.193),vec3(.053,.302,.327),grain.r.mul(1.6).add(.5).saturate());
  const mirror=dot(n,s.ray).abs().saturate().oneMinus().pow(4).mul(.46);
  const rim=smoothstep(.02,.24,parcel.b).mul(smoothstep(.02,.32,parcel.g)).mul(smoothstep(.04,.34,parcel.r).oneMinus());
  const pool=mix(mix(lots.add(paint),plaza,rim),mix(basin,vec3(.39,.55,.69),mirror),smoothstep(.41,.78,parcel.b));
  const depth=smoothstep(.35,.94,s.channel).mul(.84).add(grain.a.mul(.19)).saturate();
  const stream=mix(vec3(.073,.205,.191),vec3(.012,.097,.116),depth);
  const ripple=grain.r.mul(.46).add(grain.g.mul(.21)).add(1);
  const water=stream.mul(ripple).mul(u.sight.mul(1.9).add(1));
  const rivers=mix(pool,water,layers.b.mul(u.rivers));
  const pavement=vec3(.076,.082,.086).add(s.curb.mul(vec3(.195,.183,.16))).add(s.stripe.mul(.33));
  const asphalt=pavement.mul(grain.r.mul(.31).add(micro.b.mul(.23)).add(1)).mul(u.rain.mul(.35).oneMinus());
  const road=mix(vec3(.57,.41,.25),asphalt,smoothstep(.1,.8,u.satellite));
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
  const shadeTrees=u.treeShadow?u.treeShadow(positionWorld.xz).mul(smoothstep(.83,1.22,s.d).oneMinus()):float(0);
  const shadow=built.mul(.57).max(shadeTrees).max(parcel.a.mul(u.trees).mul(.69)).mul(u.shadows).oneMinus();
  return roads.mul(shadow).mul(lighting(u,n,s.relief,s.city)).add(vec3(1,.46,.115).mul(lights));
}

function seaColour(u,p,ray,offshore,grain,d,h,relief,city) {
  const lake=smoothstep(.04,.16,h);
  const wind=vec2(.029,.011).mul(u.clock);
  // Two crossing wind directions. Warp the short waves with the long swell
  // and the broad, world-locked noise instead of repeating parallel bands.
  const across=vec2(dot(p,vec2(1.63,-.71)),dot(p,vec2(1.86,4.27)));
  const swell=texture(u.grain,across.sub(wind.mul(.36)).add(grain.ar.mul(.11))).ra.sub(.5);
  const waves=texture(u.grain,p.div(.056).add(wind).add(swell.mul(.35))).ra.sub(.5);
  const phase=dot(p,vec2(58,137)).sub(u.clock.mul(1.3)).add(swell.y.mul(4.5)).add(grain.a.mul(4));
  const chop=vec2(phase.sin(),phase.mul(.74).cos()).mul(.013);
  const sheltered=lake.max(smoothstep(.18,.41,p.sub(u.marina).length()).oneMinus());
  const ripple=waves.mul(.17).add(swell.mul(.084)).add(chop).mul(d.mul(-.17).exp()).mul(mix(1,.53,sheltered));
  const n=vec3(ripple.x,1,ripple.y).normalize(), reflection=reflect(ray,n);
  const fresnel=dot(n,ray.negate()).saturate().oneMinus().pow(5).mul(.9).add(.04);
  // Carry the pier, hull and bridge shadows across the shoreline.
  const sunlit=smoothstep(-.044,.044,u.keyLight.y.asin().sub(relief.horizon)).mul(mix(1,city,u.shadows));
  const glint=dot(reflection,u.keyLight).saturate().pow(220).mul(5).mul(sunlit);
  const shelf=offshore.mul(-.0045).exp();
  const sea=mix(vec3(.007,.062,.105),vec3(.028,.219,.213),shelf);
  const water=mix(sea,vec3(.009,.114,.104),lake);
  // Crests travel towards the beach along the signed-distance gradient.
  // Sheltered mountain lakes reflect their basin without a white surf line.
  const front=offshore.mul(.245).add(u.clock.mul(1.65)).add(swell.y.mul(6)).add(waves.x.mul(1.4));
  const wash=smoothstep(.36,1,front.cos()).mul(.65).add(.35);
  const foam=offshore.mul(-.061).exp().mul(wash).mul(grain.r.add(.56)).mul(sheltered.oneMinus());
  const light=u.sky.add(u.sun.mul(sunlit.mul(u.keyLight.y).mul(.49)));
  const body=water.mul(swell.x.mul(.14).add(waves.y.mul(.12)).add(1)).add(foam).mul(light);
  const reflected=mix(skyColour(u,reflection),vec3(.04,.115,.09).mul(light),lake.mul(relief.ao.oneMinus()));
  return mix(body,reflected,fresnel).add(u.sun.mul(glint));
}

function sampleTile(survey,p,d,reach) {
  const {grid:g,atlas,records,ring,size,radius}=survey;
  const address=p.sub(vec2(g.x,g.z)).div(vec2(g.dx*g.tile,g.dz*g.tile)).max(0);
  const tile=address.floor(),slot=tile.mod(ring);
  const record=records.element(slot.y.mul(ring).add(slot.x).toUint());
  const valid=record.rg.sub(1).sub(tile).abs();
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
  const lane=smoothstep(.22,.78,mark.r),kerb=smoothstep(.23,.77,mark.g);
  const walk=smoothstep(.19,.81,mark.a).mul(kerb.oneMinus());
  const paved=kerb.max(walk.mul(.82));
  const curb=mix(edge,kerb.sub(lane).add(walk.mul(.91)),near);
  const features=vec3(layers.r,mix(layers.g,paved,near),layers.b);
  return {features,offshore,contact,curb,stripe:smoothstep(.15,.83,mark.b).mul(near),channel};
}

export function createSurface(map,u,light,wire,{photo:photoSurvey,streets,satellite,roads,parcels}) {
  const mat=new T.MeshBasicNodeMaterial({fog:false,wireframe:wire});
  const marina=map.point([39.7165,43.5799]);
  u.marina=vec2(marina.x,marina.z);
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
    const {grain,micro,treetops}=detail(u,p,h,d,relief.slope);
    const lot=parcels?parcels.sample(p):vec4(0,0,0,1);
    const parcel=vec4(lot.rgb,lot.a.oneMinus()).mul(smoothstep(.79,1.14,d).oneMinus());
    const steep=vec3(relief.slope,1).normalize().z.oneMinus();
    const roughness=mix(.26,.86,smoothstep(.06,.32,steep)).mul(layers.g.oneMinus());
    const bump=grain.rg.sub(vec2(0,.24)).mul(.64).add(micro.rg.mul(1.26)).mul(roughness);
    const tilt=relief.slope.mul(u.scale).add(bump);
    const n=vec3(tilt.x,1,tilt.y).normalize();
    const tile=satellite?sampleTile(satellite,p,d,23):null;
    const wet=cover.y.sub(.502).mul(2).saturate();
    const outer=tile&&satellite.waterAlpha?mix(wet,tile.colour.a.oneMinus().mul(255/128),tile.weight):wet;
    const water=layers.r.add(outer.mul(core.oneMinus()));
    // Keep the mixed shoreline, but skip the wave and specular work on
    // inland fragments and the shadow/building work over open sea.
    const city=u.cityShadow?mix(u.cityShadow.r,1,smoothstep(1.05,1.8,d)).toVar():float(1);
    const lit=vec3(0).toVar();
    If(water.lessThan(.78),()=>{
      lit.assign(landColour(u,{grain,micro,treetops,parcel,photo,cover,h,core,layers,n,ray,relief,city,tile,mosaic,d,steep,
        contact:contact.mul(core),curb,stripe,channel}));
    });
    If(water.greaterThan(.22),()=>{
      const sea=seaColour(u,p,ray,mix(outer.mul(outer).mul(1450),offshore,core),grain,d,h,relief,city);
      lit.assign(mix(lit,sea,smoothstep(.22,.78,water)));
    });
    return atmosphere(u,lit,world,ray,d);
  })();
  return mat;
}
