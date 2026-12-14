import { decode, expand } from './raster.js';
import { chartPixels, paintChart } from './chartPaint.js';

async function pixels(url,side,size) {
  const response=await fetch(url,{signal:AbortSignal.timeout(9000)});
  if(!response.ok) throw Error('Chart tile unavailable');
  const image=await createImageBitmap(await response.blob(),{colorSpaceConversion:'none'});
  try {
    if(image.width!==side||image.height!==side) throw Error('Invalid chart tile');
    const ctx=new OffscreenCanvas(size,size).getContext('2d',{willReadFrequently:true});
    return chartPixels(ctx,image);
  } finally {image.close();}
}

self.onmessage=async({data})=>{
  const {urls,side,size,dx,dz,local,style,waterAlpha}=data;
  // Wait for the whole group even on failure: the main thread reserves
  // these slots from the same four requests as the terrain streamer.
  const results=await Promise.allSettled(urls.map((url,i)=>pixels(url,[side,size,1536][i],i?size:side)));
  if(results.some(result=>result.status==='rejected')) {self.postMessage(null);return;}
  const [dem,photo,mask]=results.map(result=>result.value);
  const canvas=new OffscreenCanvas(size,size),ctx=canvas.getContext('2d');
  const frame=ctx.createImageData(size,size);
  const survey=expand({metres:decode(dem,local),data:dem},side,size,local);
  paintChart(frame,{...survey,photo,mask,local,fine:true,dx,dz,waterAlpha},style);
  ctx.putImageData(frame,0,0);
  const bitmap=canvas.transferToImageBitmap();
  const heights=style.surface==='terrain'?survey.source:null;
  self.postMessage({bitmap,heights},heights?[bitmap,heights.buffer]:[bitmap]);
};
