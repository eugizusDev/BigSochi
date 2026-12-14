// Same cartography for the overview, the radar and the editor's worker.
// dx/dz are metres per pixel. Use a NW light independent of the time in 3D.
const sat=x=>Math.min(1,Math.max(0,x));

export function paintChart(frame,{heights,land,photo,mask,dx,dz,local,fine,waterAlpha},style) {
  const {width:w,height:h,data}=frame;
  const satellite=style.surface==='satellite'&&photo,terrain=style.surface==='terrain';
  const strength=style.relief?(satellite?68:96):0;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const i=y*w+x,j=i*4,m=heights[i];
    if(local) {
      // The summer and annual composites have different vegetation colours.
      // Use a wider radiometric feather than the physical terrain transition.
      const gap=Math.min(local.halfX-Math.abs(local.x+(x+.5)*dx),local.halfZ-Math.abs(local.z+(y+.5)*dz));
      const a=sat(gap/6400);
      data[j+3]=255*a*a*(3-2*a);
    } else data[j+3]=255;
    const wet=local?(fine?sat((mask[j]-55)/18):sat((mask[j]-42)/76))
      :waterAlpha?sat((255-photo[j+3])/128):land[j+3]>196?1:0;
    const lake=!local&&m>50;
    const shoal=local?(fine?sat((255-mask[j])/191):sat((224-mask[j])/104)):0;
    const waterR=lake?18:21+shoal*18,waterG=lake?102:86+shoal*43,waterB=lake?113:118+shoal*24;
    if(wet===1) {
      data[j]=waterR;data[j+1]=waterG;data[j+2]=waterB;
      continue;
    }
    const sx=(heights[x<w-1?i+1:i]-heights[x?i-1:i])/(2*dx);
    const sz=(heights[y<h-1?i+w:i]-heights[y?i-w:i])/(2*dz);
    const shade=strength*((.62+sx+sz*.78)/Math.sqrt(1+sx*sx+sz*sz)-.62);
    const forest=local?sat((photo[j+1]-photo[j])/28):land[j+2]/255;
    const snow=sat((m-2040)/1070),rock=sat(m/2450);
    const urban=!local&&land[j+3]<64&&style.buildings?33:0;
    let r=147-forest*76+rock*63+snow*43+urban;
    let g=151-forest*34+rock*32+snow*75+urban;
    let b=103-forest*15+rock*56+snow*99+urban;
    if(satellite) {
      const a=local?.73:.8;
      r+=(photo[j]-r)*a;g+=(photo[j+1]-g)*a;b+=(photo[j+2]-b)*a;
    } else if(terrain) {
      r=82+rock*112+snow*40;g=139+rock*29+snow*73;b=115+rock*14+snow*113;
    }
    const light=satellite?Math.max(-29,shade):shade;
    r+=light;g+=light;b+=light;
    if(local) {
      if(fine&&style.buildings) {
        const contact=(255-mask[j+3])*.0016;
        r*=1-contact;g*=1-contact;b*=1-contact;
      }
      const river=style.rivers?(fine?sat((mask[j+2]-87)/66):mask[j+2]/255)*.89:0;
      const deep=fine?sat((mask[j+2]-158)/97):0;
      r+=(51-27*deep-r)*river;g+=(184-53*deep-g)*river;b+=(207-48*deep-b)*river;
      const road=style.roads?(fine?sat((mask[j+1]-68)/82):mask[j+1]/255)*(satellite?.59:.88):0;
      r+=(255-r)*road;g+=(232-g)*road;b+=(182-b)*road;
    }
    data[j]=r+(waterR-r)*wet;data[j+1]=g+(waterG-g)*wet;data[j+2]=b+(waterB-b)*wet;
  }
}

export function chartStyle({surface,roads,rivers,relief,buildings}) {
  return {surface,roads,rivers,relief,buildings};
}

export function chartPixels(ctx,image) {
  const {width,height}=ctx.canvas;
  ctx.drawImage(image,0,0,width,height);
  return ctx.getImageData(0,0,width,height).data;
}
