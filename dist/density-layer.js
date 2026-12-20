// Live software orthographic volume compositor used by the cinematic plate.
// Reads the game solver, not its decorative puffs. Static per-pixel depth
// truncates front-to-back extinction before a ray reaches solid scenery.
import {airGrid} from './stench.js';
const {W,H,CELL,X0,Z0}=airGrid;
const DY=.35, BASE=W*H, DX=CELL, BORDER=.006, DEPTH_BIAS=.038;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const linear=(x,y,t)=>x+(y-x)*t;

export function packField(vol,buf){
 const m=vol?.mass;
 if(!m||m.length%BASE||!m.length)return null;
 const old=vol.previousMass,a=old?.length===m.length?clamp(vol.acc/.1,0,1):1, layers=m.length/BASE;
 const values=buf?.length===m.length?buf:new Float32Array(m.length);
 let x0=W,y0=layers,z0=H,x1=-1,y1=-1,z1=-1,max=0;
 for(let i=0;i<m.length;i++){
  const v=a===1?m[i]:linear(old[i],m[i],a);
  values[i]=Number.isFinite(v)&&v>0?v:0;
  if(v<BORDER)continue;
  const x=i%W,y=Math.floor(i/BASE),z=Math.floor(i/W)%H;
  x0=Math.min(x0,x);y0=Math.min(y0,y);z0=Math.min(z0,z);
  x1=Math.max(x1,x);y1=Math.max(y1,y);z1=Math.max(z1,z);max=Math.max(max,v);
 }
 if(x1<0)return null;
 // Sample one additional half-cell outside real occupied centers, but
 // never march beyond the computational room.
 const low=[Math.max(X0,X0+(x0-.55)*DX),Math.max(0,(y0-.55)*DY),Math.max(Z0,Z0+(z0-.55)*DX)];
 const high=[Math.min(X0+W*DX,X0+(x1+1.55)*DX),Math.min(layers*DY,(y1+1.55)*DY),Math.min(Z0+H*DX,Z0+(z1+1.55)*DX)];
 return {values,low,high,layers,max};
}
export function sample(field,x,y,z){
 const p=(x-X0)/DX-.5,q=y/DY-.5,r=(z-Z0)/DX-.5,
  u=Math.floor(p),v=Math.floor(q),w=Math.floor(r),
  dx=p-u,dy=q-v,dz=r-w, a=field.values, layers=field.layers;
 // Most sample points are interior. Zero-padding at the extent avoids a
 // stitched box edge and doesn't require reading beyond the volume.
 if(u>=0&&v>=0&&w>=0&&u<W-1&&v<layers-1&&w<H-1){
   const i=v*BASE+w*W+u;
   const l=linear(linear(a[i],a[i+1],dx),linear(a[i+W],a[i+W+1],dx),dz);
   const h=linear(linear(a[i+BASE],a[i+BASE+1],dx),linear(a[i+BASE+W],a[i+BASE+W+1],dx),dz);
   return linear(l,h,dy);
 }
 let acc=0;
 for(let j=0;j<2;j++)for(let k=0;k<2;k++)for(let i=0;i<2;i++){
   const xi=u+i,yi=v+j,zi=w+k;
   if(xi<0||xi>=W||yi<0||yi>=layers||zi<0||zi>=H)continue;
   acc+=a[yi*BASE+zi*W+xi]*(i?dx:1-dx)*(j?dy:1-dy)*(k?dz:1-dz);
 }
 return acc;
}
export function rayStart(cam,sx,sy,w,h,out=[0,0,0]){
 const x=(2*sx/w-1-cam.vp[12])*cam.W, y=(1-2*sy/h-cam.vp[13])*cam.H;
 // proj.z is linear distance / 70; at depth zero dot(f,p)=dot(f,eye).
 const d=-cam.vp[14]*70;
 for(let i=0;i<3;i++)out[i]=cam.r[i]*x+cam.u[i]*y+cam.f[i]*d;
 return out;
}
export function integrate(field,origin,dir,opaqueDepth,rgba,i=0){
 let lo=0,hi=opaqueDepth-DEPTH_BIAS;
 for(let k=0;k<3;k++){
  if(Math.abs(dir[k])<1e-7){if(origin[k]<field.low[k]||origin[k]>field.high[k])return false;continue;}
  const a=(field.low[k]-origin[k])/dir[k], b=(field.high[k]-origin[k])/dir[k];
  lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
  if(lo>=hi)return false;
 }
 const count=Math.ceil((hi-lo)/.17),dt=(hi-lo)/count;
 let t=lo+dt*.5,x=origin[0]+dir[0]*t,y=origin[1]+dir[1]*t,z=origin[2]+dir[2]*t;
 const bx=dir[0]*dt,by=dir[1]*dt,bz=dir[2]*dt;
 let T=1,R=0,G=0,B=0;
 for(let k=0;k<count;k++,x+=bx,y+=by,z+=bz){
   const raw=sample(field,x,y,z);
   const den=Math.max(0,raw-.0032);
   if(den<.00001)continue;
   // Small world-anchored variation darkens compact rolls. No sprite,
   // per-pixel random noise or invented density is added outside the field.
   const roll=.89+.11*Math.sin(x*7.5+z*6.5+Math.sin(y*7.25));
   const extinction=Math.exp(-2.57*den*roll*dt),
     absorb=T*(1-extinction), up=clamp(y/2.2,0,1);
   const lamp=.36+.37*up+.20*clamp(1-Math.hypot((x+2)*.18,(z+3)*.19),0,1);
   // Warm chartreuse highlights, desaturated/olive in shadow. Values are
   // display RGB for the cinematic sRGB beauty plate (not HDR fog).
   R+=absorb*(.31+.40*lamp);G+=absorb*(.46+.51*lamp);B+=absorb*(.13+.20*lamp+.05*up);
   T*=extinction;
   if(T<.018)break;
 }
 const alpha=1-T;
 if(alpha<.0035)return false;
 rgba[i]=255*R/alpha;rgba[i+1]=255*G/alpha;rgba[i+2]=255*B/alpha;rgba[i+3]=255*alpha;
 return true;
}
export function projectedCrop(field,cam,w,h,pad=3){
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
 for(let v=0;v<8;v++){
   const x=(v&1?field.high:field.low)[0],y=(v&2?field.high:field.low)[1],z=(v&4?field.high:field.low)[2];
   const a=(.5+.5*(cam.vp[0]*x+cam.vp[4]*y+cam.vp[8]*z+cam.vp[12]))*w;
   const b=(.5-.5*(cam.vp[1]*x+cam.vp[5]*y+cam.vp[9]*z+cam.vp[13]))*h;
   x0=Math.min(x0,a);x1=Math.max(x1,a);y0=Math.min(y0,b);y1=Math.max(y1,b);
 }
 x0=clamp(Math.floor(x0-pad),0,w);x1=clamp(Math.ceil(x1+pad),0,w);
 y0=clamp(Math.floor(y0-pad),0,h);y1=clamp(Math.ceil(y1+pad),0,h);
 if(x1<=x0||y1<=y0)return null;
 return {x:x0,y:y0,w:x1-x0,h:y1-y0};
}
export const densityBudget=Object.freeze({rays:10000,edgeRays:4400,pixels:115000,msPerFrame:3.3,interval:40});
const DEPTH_STEP=.31;
export function depthBreak(a,b){
 return a!==b&&(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>DEPTH_STEP);
}
// Reconstruct premultiplied light, but never bilinearly mix across a
// nearer opaque silhouette. Crucial when high- and low-alpha taps differ.
export function reconstruct(out,i,rgba,depths,ix,iy,width,height,tapDepth){
 const x=Math.floor(ix),y=Math.floor(iy),dx=ix-x,dy=iy-y;
 let r=0,g=0,b=0,a=0,total=0;
 for(let j=0;j<2;j++)for(let k=0;k<2;k++){
  const q=clamp(y+j,0,height-1)*width+clamp(x+k,0,width-1);
  if(depthBreak(depths[q],tapDepth))continue;
  const w=(k?dx:1-dx)*(j?dy:1-dy),p=4*q,alpha=rgba[p+3]*w;
  total+=w;a+=alpha;r+=rgba[p]*alpha;g+=rgba[p+1]*alpha;b+=rgba[p+2]*alpha;
 }
 if(a>.0001&&total>.0001){out[i]=r/a;out[i+1]=g/a;out[i+2]=b/a;out[i+3]=a/total;}
 return total>.0001;
}
export class DensityLayer{
 constructor(){
   this.canvas=document.createElement('canvas');this.ctx=this.canvas.getContext('2d',{alpha:true});
   this.buf=new Float32Array(0);this.last=null;this.cached=null;this.job=null;
 }
 draw(ctx,cam,r,volume,depthAt,opaqueWidth,opaqueHeight,frameTime=performance.now()){
  const w=opaqueWidth,h=opaqueHeight;
  if(this.job&&(this.job.w!==w||this.job.h!==h)){this.job=null;this.cached=null;this.last=null;}
  if(this.last?.volume!==volume){this.job=null;this.last=null;this.cached=null;}
  if(!this.job&&(!this.last||frameTime-this.last.time>=densityBudget.interval)){
   const field=packField(volume,this.buf);
   if(field)this.buf=field.values;
   const crop=field&&projectedCrop(field,cam,w,h);
   if(crop){
    const scale=Math.min(.78,Math.sqrt(densityBudget.rays/Math.max(1,crop.w*crop.h))),
      cw=Math.max(1,Math.ceil(crop.w*scale)),ch=Math.max(1,Math.ceil(crop.h*scale));
    let im=this.im;
    if(im?.width!==cw||im?.height!==ch)im=this.im=this.ctx.createImageData(cw,ch);
    else im.data.fill(0);
    // Resolve depth on a separate, finer grid. Native pixels for local
    // plumes; bounded pixel count even on a high-DPI room-wide shot.
    const resolveScale=Math.min(1,Math.sqrt(densityBudget.pixels/(crop.w*crop.h)));
    const hw=Math.ceil(crop.w*resolveScale),hh=Math.ceil(crop.h*resolveScale);
    let hi=this.hi;
    if(hi?.width!==hw||hi?.height!==hh)hi=this.hi=this.ctx.createImageData(hw,hh);
    else hi.data.fill(0);
    const ds=this.ds?.length===cw*ch?this.ds:(this.ds=new Float32Array(cw*ch));
    let maxDepth=0;
    for(let v=0;v<8;v++){
      const d=(v&1?field.high:field.low)[0]*cam.f[0]+(v&2?field.high:field.low)[1]*cam.f[1]+(v&4?field.high:field.low)[2]*cam.f[2]+cam.vp[14]*70;
      maxDepth=Math.max(d,maxDepth);
    }
    this.job={im,hi,ds,maxDepth,field,crop,cam,r,w,h,depthAt,at:0,highAt:0,edgeRays:0};
   }else this.cached=null;
   this.last={volume,time:frameTime};
  }
  if(this.job){
   const job=this.job,{im,hi,ds,maxDepth,field,crop,cam,r,w,h,depthAt}=job,{width:cw,height:ch}=im;
   const ray=[0,0,0],dir=cam.f,deadline=performance.now()+densityBudget.msPerFrame;
   const depth=(x,y)=>Math.min(maxDepth,depthAt(x,y,r));
   const dx=crop.w/cw,dy=crop.h/ch;
   let v=job.at;
   // Incremental center pass, followed by native-size depth-aware reconstruction.
   while(v<ch&&(v===job.at||performance.now()<deadline)){
     const y=crop.y+(v+.5)*dy;
     for(let u=0,q=v*cw;u<cw;u++,q++){
      const x=crop.x+(u+.5)*dx,d=ds[q]=depth(x,y);
      rayStart(cam,x,y,w,h,ray);
      integrate(field,ray,dir,d,im.data,q*4);
     }
     v++;
   }
   job.at=v;
   if(v===ch){
    const {width:hw,height:hh}=hi;
    const hx=crop.w/hw,hy=crop.h/hh;
    const xstep=cw/hw,ystep=ch/hh;
    let row=job.highAt;
    while(row<hh&&(performance.now()<deadline||row===job.highAt&&row>0)){
     const sy=crop.y+(row+.5)*hy,iy=(row+.5)*ystep-.5,y0=Math.floor(iy),cy=clamp(y0,0,ch-1),ny=clamp(y0+1,0,ch-1);
     for(let u=0;u<hw;u++){
      const sx=crop.x+(u+.5)*hx,ix=(u+.5)*xstep-.5,i=4*(row*hw+u),d=depth(sx,sy);
      const x0=Math.floor(ix),cx=clamp(x0,0,cw-1),nx=clamp(x0+1,0,cw-1);
      const a=cy*cw+cx,b=cy*cw+nx,e=ny*cw+cx,f=ny*cw+nx;
      if(!(im.data[a*4+3]||im.data[b*4+3]||im.data[e*4+3]||im.data[f*4+3])&&ds[a]>=d&&ds[b]>=d&&ds[e]>=d&&ds[f]>=d)continue;
      const edge=depthBreak(ds[a],d)||depthBreak(ds[b],d)||depthBreak(ds[e],d)||depthBreak(ds[f],d);
      if(edge&&job.edgeRays<densityBudget.edgeRays*Math.min(1,(row+24)/hh)){
       job.edgeRays++;
       rayStart(cam,sx,sy,w,h,ray);
       integrate(field,ray,dir,d,hi.data,i);
      }else reconstruct(hi.data,i,im.data,ds,ix,iy,cw,ch,d);
     }
     row++;
    }
    job.highAt=row;
   }
   if(job.highAt===hi.height){
    if(this.canvas.width!==hi.width||this.canvas.height!==hi.height){this.canvas.width=hi.width;this.canvas.height=hi.height;}
    this.ctx.putImageData(hi,0,0);
    this.cached={crop,view:{x:r.x,y:r.y,s:r.s}};
    this.lastStats={baseRays:cw*ch,edgeRays:job.edgeRays,pixels:hi.width*hi.height,w:hi.width,h:hi.height};
    this.job=null;
   }
  }
  if(!this.cached)return false;
  // Between solves, preserve attachment to the room if the close-up
  // orthographic camera follows the player. Next march refreshes occlusion.
  const {crop,view}=this.cached, s=r.s/view.s;
  ctx.save();
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(this.canvas,r.x+(crop.x-view.x)*s,r.y+(crop.y-view.y)*s,crop.w*s,crop.h*s);
  ctx.restore();
  return true;
 }
}
