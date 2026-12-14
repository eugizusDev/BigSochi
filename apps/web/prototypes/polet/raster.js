import { decodeTerrarium } from './flight/terrarium.js';

// Keep elevations linear in RG (plus fractional B in the core). Remap categorical
// WorldCover classes before filtering: B is vegetation, A is built / land / water.
export function decode(data,local) {
  if(local) {
    const heights=decodeTerrarium(data,data.length/4);
    for(let i=0;i<data.length;i+=4) {
      if(data[i]<128) data[i]=data[i+1]=data[i+2]=0;
      else data[i]-=128;
    }
    return heights;
  }
  const metres=new Float32Array(data.length/4);
  for(let i=0;i<data.length;i+=4) {
    const cover=data[i+2],h=data[i]*256+data[i+1];
    metres[i/4]=h;
    data[i+2]=cover===10?255:cover===20?185:cover===30?135:cover===40?100:cover===90?167:28;
    data[i+3]=cover===50?0:cover===80||(!cover&&!h)?255:128;
  }
  return metres;
}

export function tileURL(survey,tx,ty) {
  const {path,meta,field}=survey;
  const format=field?'png':path==='streets'||meta.waterAlpha?'webp':'jpg';
  return `./${path}/${tx}-${ty}.${format}?v=${meta.version}`;
}

// Interpolate metres, never the individual bytes of the packed DEM. Keep
// categorical land cover on its nearest sample, with no invented shorelines.
export function expand({metres:source,data},side,size,local) {
  const heights=new Float32Array(size*size),land=local?null:new Uint8Array(size*size*4);
  for(let y=0;y<size;y++) {
    const v=(y+.5)*side/size,row=Math.floor(v),t=v-row;
    for(let x=0;x<size;x++) {
      const u=(x+.5)*side/size,col=Math.floor(u),s=u-col;
      const a=row*side+col,b=a+(col<side-1?1:0),d=row<side-1?side:0;
      const top=source[a]+(source[b]-source[a])*s;
      const bottom=source[a+d]+(source[b+d]-source[a+d])*s;
      const i=y*size+x;
      heights[i]=top+(bottom-top)*t;
      if(land) {
        land[4*i+2]=data[4*a+2];
        land[4*i+3]=data[4*a+3];
      }
    }
  }
  return {heights,land,source};
}
