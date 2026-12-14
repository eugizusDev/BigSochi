import * as T from './three.webgpu.min.js';

// Linear normal XY and a neutral-centred reflectance residual. Keep both
// surfaces in one sampler, with separate mip chains and no atlas-edge bleed.
export async function landscapeMaterials(high) {
  const loader=new T.TextureLoader();
  const load=path=>loader.loadAsync(path).catch(()=>null);
  const [stone,grass,crowns]=await Promise.all([
    load('./material-limestone.webp'),load('./material-meadow.webp'),
    load('./material-crowns.webp'),
  ]);
  if(crowns) crowns.premultiplyAlpha=true;
  if(!stone||!grass) return {crowns};
  const size=high?768:384,canvas=document.createElement('canvas');
  canvas.width=size;canvas.height=2*size;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(stone.image,0,0,size,size);
  ctx.drawImage(grass.image,0,size,size,size);
  const bytes=ctx.getImageData(0,0,size,2*size).data;
  const rock=new T.DataArrayTexture(new Uint8Array(bytes.buffer),size,size,2);
  rock.wrapS=rock.wrapT=T.RepeatWrapping;
  rock.magFilter=T.LinearFilter;
  rock.minFilter=T.LinearMipmapLinearFilter;
  rock.generateMipmaps=true;rock.needsUpdate=true;
  return {rock,crowns};
}
