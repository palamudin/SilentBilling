// Fixed isometric camera: offline light transport for architecture, live depth-aware
// compositor for the original cast, game markers, local shadows and simulated plume.
import {camera,project} from './renderer.js';
import {ablationActive, ablationOpacity} from './view-camera.js';
import {strideFrame} from './motion.js';
import {CastReactionPose,ReactionAtlases} from './cast-rig.js';
import {DensityLayer} from './density-layer.js';
import {LIGHT_RIGS, atCoefficients, casterWalls, fittingLights, glassShaft, lampContribution, paneFromBox, planeProjector, reflectYaw, screenUnits, sourceVisibility} from './film-light.js';
const WIDTH=36,HEIGHT=24,DEPTH_MIN=-8,DEPTH_RANGE=96,ACTOR_DEPTH_STRIDE=1;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
export function plateRect(cam,w,h){
 const x=(.5+cam.vp[12]*.5)*w,y=(.5-cam.vp[13]*.5)*h,s=w/(2*cam.W);
 return {x:x-WIDTH*s*.5,y:y-HEIGHT*s*.5,w:WIDTH*s,h:HEIGHT*s,s};
}
export function worldDepth(p,m){return 70*(m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14]);}
export function spriteRow(walking,phase){
 if(!walking)return 0;
 const stride=Math.sin(phase);
 return Math.abs(stride)<.22?0:stride>0?1:2;
}
export function yawFrame(dir,n){return (Math.round(dir*n/(2*Math.PI))%n+n)%n;}
function img(path){return new Promise((ok,fail)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>fail(Error('Failed to load '+path));i.src=path;});}
function context(c,w,h){c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:true});}
export class PlateRenderer {
 static async make(canvas,name='office'){
  const base='./assets/cinematic/';
  const [still,depth,meta]=await Promise.all([img(base+name+'.webp'),img(base+(name==='office'?'depth.png':name+'-depth.png')),fetch(base+'cast.json?v=2.2.1').then(r=>{if(!r.ok)throw Error('Cast manifest unavailable');return r.json();})]);
  const actor=await Promise.all(meta.files.map(p=>img(base+p)));
  const walking=await Promise.all((meta.walkFiles??[]).map(p=>img(base+p).catch(()=>null)));
  return new PlateRenderer(canvas,still,depth,meta,actor,walking,name);
 }
 constructor(canvas,still,depth,meta,actor,walking=[],name='office'){
  Object.assign(this,{canvas,meta,actor,walking});
  this.castReactionPose=new CastReactionPose();
  this.castReactionAtlases=new ReactionAtlases(meta.reactionFiles,n=>img('./assets/cinematic/'+n));
  this.ctx=canvas.getContext('2d',{alpha:false});
  this.mode='Cinematic · traced room, live glass and volume';
  this.plans=new Map([[name,Promise.resolve(this.decodePlate(still,depth))]]);
  this.sprite=document.createElement('canvas');this.sp=this.sprite.getContext('2d',{willReadFrequently:true});
  this.puffs=new Map();this.lightMemo=new Map();this.glass=[];this.density=new DensityLayer();
 }
 decodePlate(still,depth){
  if(still.width!==depth.width||still.height!==depth.height)throw Error('Floor beauty and depth dimensions differ');
  const dw=depth.width,dh=depth.height,c=document.createElement('canvas'),ctx=context(c,dw,dh);
  ctx.drawImage(depth,0,0);
  const rgba=ctx.getImageData(0,0,dw,dh).data;
  const linear=new Uint16Array(dw*dh);
  for(let i=0;i<linear.length;i++)linear[i]=rgba[i*4]*256+rgba[i*4+1];
  const sample=document.createElement('canvas'),refW=360,refH=240,sc=context(sample,refW,refH);
  sc.imageSmoothingQuality='high';sc.drawImage(still,0,0,refW,refH);
  const grade=sc.getImageData(0,0,refW,refH).data;
  return {still,dw,dh,depth:linear,glare:this.bakeGlare(still),grade,refW,refH};
 }
 loadFloor(name='office'){
  if(this.plans.has(name)){
   const existing=this.plans.get(name);this.plans.delete(name);this.plans.set(name,existing);return existing;
  }
  if(!this.plans.has(name)){
   const base='./assets/cinematic/'+name;
   const job=Promise.all([img(base+'.webp'),img(base+'-depth.png')]).then(p=>this.decodePlate(...p)).catch(e=>{this.plans.delete(name);throw e;});
   this.plans.set(name,job);
   while(this.plans.size>3)this.plans.delete(this.plans.keys().next().value);
  }
  return this.plans.get(name);
 }
 async useFloor(name='office'){
  const plan=await this.loadFloor(name);
  this.castReactionPose.clear();this.castReactionAtlases.floorChanged();
  Object.assign(this,plan);this.plateName=name;this.rig=LIGHT_RIGS[name]??LIGHT_RIGS.office;
  if(!plan.composited&&!name.startsWith('era-')&&name!=='recovery'){
   // The lens and empty-room haze layers don't change with actors. Merge
   // them once at native plate resolution, not as full-window draws per frame.
   const cv=document.createElement('canvas');cv.width=this.dw;cv.height=this.dh;
   const c=cv.getContext('2d',{alpha:false}),haze=this.bakeAtmosphere();
   c.drawImage(plan.still,0,0);
   c.imageSmoothingQuality='high';c.globalCompositeOperation='screen';
   c.drawImage(haze,0,0,this.dw,this.dh);
   c.globalAlpha=.31;c.drawImage(plan.glare,0,0,this.dw,this.dh);
   plan.still=cv;plan.glare=null;plan.composited=true;
  }
  this.still=plan.still;this.fixedCam=camera(1.5,true,{zoom:(14.35/1.5)/12});this.density=new DensityLayer();this.activeVolumeDepth=null;
 }
 bakeAtmosphere(){
  const w=300,h=200,cv=document.createElement('canvas'),g=context(cv,w,h),m=g.createImageData(w,h);
  const cam=camera(1.5,true,{zoom:(14.35/1.5)/12});
  const d=-cam.vp[14]*70,p=[0,0,0],r={x:0,y:0,w,h};
  for(let j=0,k=0;j<h;j++)for(let i=0;i<w;i++,k+=4){
   const x=((i+.5)/w-.5)*36,y=(.5-(j+.5)/h)*24;
   for(let f=0;f<3;f++)p[f]=cam.r[f]*x+cam.u[f]*y+cam.f[f]*d;
   const glow=glassShaft(p,cam.f,this.depthAt(i+.5,j+.5,r),this.rig);
   if(glow<.0025)continue;
   m.data[k]=245;m.data[k+1]=this.rig===LIGHT_RIGS.floor2?200:222;m.data[k+2]=this.rig===LIGHT_RIGS.floor2?149:182;
   m.data[k+3]=Math.round(235*glow);
  }
  g.putImageData(m,0,0);return cv;
 }

 setLighting(world){
  this.glass=world.A.filter(b=>b[5]>.3&&Math.min(b[4],b[6])<.15).map(paneFromBox);
  this.occluders=casterWalls(world);
  if(world.lightRig){
   const {positions,warm}=world.lightRig;
   this.rig={...LIGHT_RIGS.office,sun:warm.map((v,i)=>v*[.125,.093,.075][i])};
   this.lamps=positions.map(([x,y,z])=>({x,y,z,radius:.95,power:6.1,range:6,rgb:warm,type:'area'}));
  }else this.lamps=fittingLights(this.rig??LIGHT_RIGS.office);
  this.floorReflect=world.floorReflect??(world.id?.startsWith('era-')?.35:1);
  this.lightMemo.clear();
 }
 bakeGlare(still){
  const c=document.createElement('canvas'),w=Math.ceil(still.width/8),h=Math.ceil(still.height/8),ctx=context(c,w,h);
  ctx.imageSmoothingQuality='high';ctx.drawImage(still,0,0,w,h);
  const im=ctx.getImageData(0,0,w,h),p=im.data;
  for(let i=0;i<p.length;i+=4){
   const q=(.2126*p[i]+.7152*p[i+1]+.0722*p[i+2])/255;
   const l=clamp((q-.63)/.35,0,1);
   p[i+3]=Math.round(230*l*l);
  }
  ctx.putImageData(im,0,0);
  const out=document.createElement('canvas'),g=context(out,w,h);
  g.filter='blur(2.6px)';g.drawImage(c,0,0);
  g.filter='blur(8px)';g.globalAlpha=.51;g.drawImage(c,0,0);
  return out;
 }
 floorBounce(x,z){
  const cam=this.fixedCam,W=this.refW,H=this.refH,inc=[0,0,0];
  if(!cam||!this.grade)return inc;
  const box={x:0,y:0,w:W,h:H},step=.48;
  let n=0;
  for(const [u,v] of [[.32,.18],[-step,0],[step,0],[0,-step],[0,step]]){
   const p=[x+u,.022,z+v],px=project(p,cam.vp,W,H);
   if(Math.abs(this.depthAt(px[0],px[1],box)-worldDepth(p,cam.vp))>.11)continue;
   const i=(Math.floor(px[1])*W+Math.floor(px[0]))*4;
   if(i<0||i+2>=this.grade.length)continue;
   for(let c=0;c<3;c++)inc[c]+=(this.grade[i+c]/255)**2;
   n++;
  }
  for(let c=0;c<3;c++)inc[c]=n?Math.min(.085,inc[c]*.29/n):0;
  return inc;
 }
 influence(x,z,y=1.10){
  // The cache is floor-local, at 22 cm centers; adjacent values blend to
  // avoid popping at position-cell boundaries.
  const step=.22,gx=x/step,gz=z/step,ix=Math.floor(gx),iz=Math.floor(gz);
  const p=gx-ix,q=gz-iz,r=[0,0,0,0],rig=this.rig??LIGHT_RIGS.office;
  const blockers=this.occluders??[];
  for(let dz=0;dz<2;dz++)for(let dx=0;dx<2;dx++){
   const u=ix+dx,v=iz+dz,k=(u+1000)*4096+v+1000+(y<.9?40000000:0);
   let l=this.lightMemo.get(k);
   if(!l){
    const a=[u*step,y,v*step],d=rig.sunDir;
    const sun=sourceVisibility(a,{x:a[0]+d[0],y:a[1]+d[1],z:a[2]+d[2],radius:.65},blockers);
    const spill=this.floorBounce(a[0],a[2]);
    l=[.76+sun*rig.sun[0]+spill[0],.78+sun*rig.sun[1]+spill[1],.80+sun*rig.sun[2]+spill[2],sun];
    for(const source of this.lamps??[]){
     const e=lampContribution(...a,source,blockers)*.15;
     for(let j=0;j<3;j++)l[j]+=e*source.rgb[j];
    }
    if(this.lightMemo.size>4096)this.lightMemo.clear();
    this.lightMemo.set(k,l);
   }
   const w=(dx?p:1-p)*(dz?q:1-q);
   for(let j=0;j<4;j++)r[j]+=l[j]*w;
  }
  return r;
 }

 puff(rgb){
  if(this.puffs.has(rgb))return this.puffs.get(rgb);
  const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),im=g.createImageData(64,64),tint=rgb.split(',').map(Number);
  for(let j=0;j<64;j++)for(let i=0;i<64;i++){
   const x=(i-31.5)/31.5,y=(j-31.5)/31.5,r=Math.hypot(x,y);
   const edge=.88+.047*Math.sin(x*12+y*8)+.052*Math.sin(y*13-x*4);
   const t=clamp(1-r/edge,0,1);
   const den=t*t*(3-2*t)*(.82+.18*Math.cos(7*x+10*y));
   const k=4*(64*j+i),shade=.84+.16*(1-y)*.5;
   for(let a=0;a<3;a++)im.data[k+a]=shade*tint[a];
   im.data[k+3]=255*den;
  }
  g.putImageData(im,0,0);this.puffs.set(rgb,c);return c;
 }
 depthAt(x,y,r){
  const i=Math.floor((x-r.x)*this.dw/r.w),j=Math.floor((y-r.y)*this.dh/r.h);
  if(i<0||j<0||i>=this.dw||j>=this.dh)return Infinity;
  const d=this.depth[j*this.dw+i];
  return DEPTH_MIN+d*DEPTH_RANGE/65534;
 }
 drawActor(cam,r,a,w,h,reflection=null,ablate=false){
  const {frameWidth:fw,frameHeight:fh,footX,footY,pixelsPerMetre:ppm,columns,mirror}=this.meta;
  const [fx,fy]=project([a.x,0,a.z],cam.vp,w,h),scale=r.s/ppm,sw=Math.max(1,Math.round(scale*fw)),sh=Math.max(1,Math.round(scale*fh));
  const left=Math.round(fx-(mirror?fw-footX:footX)*sw/fw),top=Math.round(fy-(reflection?.ground?fh-footY:footY)*sh/fh);
  if(left>=w||top>=h||left+sw<0||top+sh<0)return;
  const d0=worldDepth([a.x,0,a.z],cam.vp);
  const lit=reflection?.lighting??this.influence(a.x,a.z,a.seated?.72:1.10);
  if(!reflection)this.actorShadow(cam,r,a,lit,w,h,fx,fy,d0);
  const sp=this.sp;
  if(this.sprite.width!==sw||this.sprite.height!==sh){this.sprite.width=sw;this.sprite.height=sh;}
  sp.setTransform(1,0,0,1,0,0);sp.clearRect(0,0,sw,sh);
  const ground=reflection?.ground;
  if(ground){
   // Virtual standing image reflected below the contact. Its receiving
   // granite surface is checked per ray, including occlusion by furniture.
   sp.setTransform(mirror?-1:1,0,0,-1,mirror?sw:0,sh);
  }else if(Boolean(mirror)!==Boolean(reflection))sp.setTransform(-1,0,0,1,sw,0);
  const walk=a.walking&&!a.seated?this.walking[a.cast]:null;
  const reaction=walk?null:this.castReactionAtlases.read(a.cast,a.reactionRow);
  const row=reaction?a.reactionRow:walk?strideFrame(a.walk||0,this.meta.walkRows):a.seated&&this.meta.rows>3?3:spriteRow(a.walking,a.walk||0);
  const column=yawFrame(a.dir,columns);
  sp.drawImage(reaction??walk??this.actor[a.cast]??this.actor[0],column*fw,row*fh,fw,fh,0,0,sw,sh);
  const im=sp.getImageData(0,0,sw,sh),pix=im.data,u=cam.u[1],linearX=this.dw/r.w;
  const plane=reflection?.plane,pane=reflection?.pane;
  const overlay=ablate?sp.createImageData(sw,sh):null;
  let covered=0,total=0;
  const screen=plane?screenUnits(cam,w,h,r.s,left+.5,top+.5):null;
  const inv=1/r.s;
  const samples=new Int32Array(sw);
  for(let i=0;i<sw;i++){const s=Math.floor((left+i-r.x)*linearX);samples[i]=s>=0&&s<this.dw?s:-1;}
  for(let j=0;j<sh;j++){
   const sy=top+j+.5,iy=Math.floor((sy-r.y)*this.dh/r.h);
   const elev=(fy-sy)/(r.s*u),elevation=clamp(elev,0,1.9);
   const z=d0+cam.f[1]*(ground?clamp(elev,-1.9,0):elevation)-.11;
   for(let i=0;i<sw;i++){
    const p=4*(j*sw+i);if(!pix[p+3])continue;
    const ix=samples[i];
    const d=ix>=0&&iy>=0&&iy<this.dh?DEPTH_MIN+this.depth[iy*this.dw+ix]*DEPTH_RANGE/65534:Infinity;
    if(plane){
     const sx=screen[0]+i*inv,sy=screen[1]-j*inv;
     const near=atCoefficients(plane.depth,sx,sy);
     if(ground){
      const wx=atCoefficients(plane.across,sx,sy),wz=atCoefficients(plane.height,sx,sy);
      const fall=clamp((elev+1.3)/1.3,0,1);
      const edge=clamp(Math.min(10.8-Math.abs(wx),wz+1.12,2.14-wz)/.23,0,1);
      if(Math.abs(d-near)>.10||!edge||!fall){pix[p+3]=0;continue;}
      pix[p+3]*=reflection.strength*edge*fall*fall;
      pix[p]*=lit[0]*.78;pix[p+1]*=lit[1]*.85;pix[p+2]*=lit[2]*.90;
      continue;
     }
     if(near+.035>=z||d+.015<near){pix[p+3]=0;continue;}
     const q=atCoefficients(plane.across,sx,sy),e=atCoefficients(plane.height,sx,sy);
     const edge=Math.min(q-pane.lo,pane.hi-q,e-pane.base,pane.top-e);
     if(edge<=0){pix[p+3]=0;continue;}
     const R=reflection.strength*clamp(edge/.13,0,1);
     pix[p+3]*=R;
     pix[p]*=lit[0]*.67;pix[p+1]*=lit[1]*.80;pix[p+2]*=lit[2]*.85;
    }else{
     const gap=d-z;
     if(overlay&&left+i>=0&&left+i<w&&top+j>=0&&top+j<h){
      const alpha=pix[p+3], strength=ablationOpacity(gap);
      if(alpha>118){total++;if(strength)covered++;}
      if(strength){
       // Reveal only this opaque-depth-occluded portion of the tracked actor.
       // Tint clearly identifies the silhouette as an overlay, not missing geometry.
       const h=overlay.data,luma=(pix[p]*.26+pix[p+1]*.62+pix[p+2]*.12)/255;
       h[p]=57+98*luma;h[p+1]=163+86*luma;h[p+2]=155+91*luma;h[p+3]=alpha*strength;
      }
     }
     if(gap<-.06){pix[p+3]=0;continue;}
     if(gap<.025)pix[p+3]*=clamp((gap+.06)/.085,0,1);
     if(this.actorDepth&&pix[p+3]>118){
      const sx=left+i,py=top+j;
      if(sx>=0&&py>=0&&sx<w&&py<h){
       const q=Math.floor(py/ACTOR_DEPTH_STRIDE)*this.actorStride+Math.floor(sx/ACTOR_DEPTH_STRIDE);
       this.actorDepth[q]=Math.min(this.actorDepth[q],z);
      }
     }
     const bounce=.88+.12*elevation;
     pix[p]*=lit[0]*bounce;pix[p+1]*=lit[1]*bounce;pix[p+2]*=lit[2]*bounce;
    }
   }
  }
  sp.putImageData(im,0,0);this.ctx.drawImage(this.sprite,left,top);
  if(overlay&&ablationActive(covered,total))this.focalOverlay={image:overlay,left,top};
 }
 actorShadow(cam,r,a,lit,w,h,fx,fy,depth){
  // A compact ambient contact core plus a directional soft footprint.
  // Each lobe must still hit the opaque floor, not dress the wall in AO.
  if(Math.abs(this.depthAt(fx,fy,r)-depth)>.23)return;
  const toLight=this.rig?.sunDir??[-8.8,6.4,-12.3];
  const lobes=[[0,0,.35,.43],[0,0,.57,.18]];
  if(lit[3]>.17)for(let i=1;i<=4;i++){
   const t=i*.14*(a.seated?.62:1);
   lobes.push([-toLight[0]*t/Math.max(2,toLight[1]),-toLight[2]*t/Math.max(2,toLight[1]),.285+i*.036,lit[3]*(.22-.024*i)]);
  }
  const c=this.ctx;
  for(const [dx,dz,span,opacity] of lobes){
   const wp=[a.x+dx,.018,a.z+dz], [x,y]=project(wp,cam.vp,w,h);
   if(Math.abs(this.depthAt(x,y,r)-worldDepth(wp,cam.vp))>.16)continue;
   const rad=r.s*span;
   c.save();c.translate(x,y);c.scale(1,.51);
   const g=c.createRadialGradient(0,0,0,0,0,rad);
   g.addColorStop(0,'rgba(13,15,23,'+opacity+')');g.addColorStop(.53,'rgba(14,16,25,'+opacity*.43+')');g.addColorStop(1,'rgba(15,17,24,0)');
   c.fillStyle=g;c.fillRect(-rad,-rad,rad*2,rad*2);c.restore();
  }
 }
 floorReflections(cam,r,actors,w,h){
  const pane={axis:1,coord:.021,across:0},plane=planeProjector(cam,pane);
  if(!plane)return;
  // For a horizontal receiver, store Z in the second affine entry.
  plane.height=planeProjector(cam,{...pane,across:2}).across;
  for(const a of actors){
   if(a.seated||a.z<-2.7||a.z>3.35)continue;
   this.drawActor(cam,r,a,w,h,{pane,plane,ground:true,strength:.145*(this.floorReflect??1),lighting:this.influence(a.x,a.z)});
  }
 }
 liveReflections(cam,r,actors,w,h){
  for(const pane of this.glass){
   const axis=pane.axis,view=cam.eye[axis]-pane.coord,plane=planeProjector(cam,pane);
   if(!plane)continue;
   const facing=Math.abs(cam.f[axis]),fresnel=.04+.96*(1-facing)**5;
   for(const a of actors){
    const p=[a.x,0,a.z],side=p[axis]-pane.coord, along=p[pane.across],d=Math.abs(side);
    if(view*side<=0||d>3.9||along<pane.lo-1.5||along>pane.hi+1.5)continue;
    const virtual=p.slice();virtual[axis]=pane.coord-side;
    const fade=(1-d/4)**1.5;
    const strength=Math.min(.42,(fresnel*1.2+.16)*fade);
    if(strength<.018)continue;
    this.drawActor(cam,r,{...a,x:virtual[0],z:virtual[2],dir:reflectYaw(a.dir,axis)},w,h,{pane,plane,strength,lighting:this.influence(a.x,a.z,a.seated?.72:1.10)});
   }
  }
 }
 render(cam,opaque,fx,actors,volume,focalCast=null){
  this.focalOverlay=null;
  const {width:w,height:h}=this.canvas,c=this.ctx,r=plateRect(cam,w,h);
  c.fillStyle='#141923';c.fillRect(0,0,w,h);
  c.imageSmoothingQuality='high';c.drawImage(this.still,r.x,r.y,r.w,r.h);
  const castTime=volume?((volume.time??0)+(volume.acc??0)):Math.max(0,...actors.map(a=>a.noseAt??0));
  this.castReactionPose.sample(actors,castTime,volume);
  this.floorReflections(cam,r,actors,w,h);
  this.liveReflections(cam,r,actors,w,h);
  const effects=[], animateVolume=!!volume?.mass?.length;
  if(animateVolume&&volume.emitted>0){
   const nx=Math.ceil(w/ACTOR_DEPTH_STRIDE),size=nx*Math.ceil(h/ACTOR_DEPTH_STRIDE);
   // Don't overwrite a depth buffer while an incremental ray job is
   // sampling it. The two buffers avoid copying live depth every frame.
   if(this.actorStores?.[0].length!==size)this.actorStores=[new Float32Array(size),new Float32Array(size)];
   const reserved=this.density.job?this.activeVolumeDepth:null;
   this.actorDepth=this.actorStores.find(q=>q!==reserved);
   this.actorDepth.fill(Infinity);this.actorStride=nx;
  }else this.actorDepth=null;
  for(const b of fx){
   if(b[7]!==1&&b[7]!==3&&b[11]>.55&&b[1]>.15)continue;
  if(b[7]===1){if(!animateVolume)effects.push(b);}else this.effect(cam,r,b,w,h);
  }
  for(const actor of [...actors].sort((a,b)=>worldDepth([b.x,0,b.z],cam.vp)-worldDepth([a.x,0,a.z],cam.vp)))this.drawActor(cam,r,actor,w,h,null,actor.cast===focalCast);
  for(const b of opaque)this.effect(cam,r,b,w,h,true);
  effects.sort((a,b)=>worldDepth(b,cam.vp)-worldDepth(a,cam.vp));
  for(const b of effects)this.effect(cam,r,b,w,h);
  if(animateVolume){
   const depth=this.actorDepth,stride=this.actorStride;
   if(!this.density.job)this.activeVolumeDepth=depth;
   this.density.draw(c,cam,r,volume,(x,y,rect)=>{
    const dz=depth?.[Math.floor(y/ACTOR_DEPTH_STRIDE)*stride+Math.floor(x/ACTOR_DEPTH_STRIDE)]??Infinity;
    return Math.min(dz,this.depthAt(x,y,rect));
   },w,h);
  }
  if(this.focalOverlay){
   const {image,left,top}=this.focalOverlay,sp=this.sp;
   // Draw at presentation time only; never write the x-ray into scene depth.
   if(this.sprite.width!==image.width||this.sprite.height!==image.height){
    this.sprite.width=image.width;this.sprite.height=image.height;
   }
   sp.putImageData(image,0,0);c.drawImage(this.sprite,left,top);
  }
 }
 glassWall(cam,r,b,w,h){
  const c=this.ctx,axis=b[4]<b[6]?0:2,wide=axis===0?2:0,sw=b[wide+4],y0=.08,y1=2.78;
  const P=(v,y)=>{const q=[b[0],y,b[2]];q[wide]+=v;return project(q,cam.vp,w,h);};
  // Grade and clip each narrow bay independently so existing furniture hides
  // the lower rails at shared depth boundaries.
  const bays=Math.max(1,Math.ceil(sw*2/1.28)),isDoor=Boolean(b[12]);
  c.save();c.lineCap='round';c.lineJoin='round';
  for(let i=0;i<bays;i++){
   const a=-sw+2*sw*i/bays,z=-sw+2*sw*(i+1)/bays;
   const top=[P(a,y1),P(z,y1)],base=[P(a,y0),P(z,y0)],center=P((a+z)*.5,1.43);
   if(this.depthAt(center[0],center[1],r)+.16<center[2]*70)continue;
   const grad=c.createLinearGradient(center[0],top[0][1],center[0],base[1][1]+1);
   grad.addColorStop(0,isDoor?'rgba(114,175,182,.30)':'rgba(110,155,161,.22)');
   grad.addColorStop(.52,'rgba(67,99,111,.055)');
   grad.addColorStop(1,'rgba(46,69,82,.26)');
   c.beginPath();[top[0],top[1],base[1],base[0]].forEach((p,j)=>j?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));
   c.closePath();c.fillStyle=grad;c.fill();
   c.strokeStyle='rgba(31,48,57,.84)';c.lineWidth=Math.max(.8,r.s*.034);c.stroke();
   c.beginPath();c.moveTo(top[0][0],top[0][1]-.55);c.lineTo(top[1][0],top[1][1]-.55);
   c.strokeStyle='rgba(179,213,218,.67)';c.lineWidth=Math.max(.6,r.s*.012);c.stroke();
   const mid=[P(a,1.13),P(z,1.13)];
   c.beginPath();c.moveTo(mid[0][0],mid[0][1]);c.lineTo(mid[1][0],mid[1][1]);
   c.strokeStyle='rgba(164,202,204,.25)';c.lineWidth=Math.max(.6,r.s*.037);c.stroke();
   if(isDoor){
    const d=P(a+.11,1.0),e=P(a+.11,1.34);
    c.beginPath();c.moveTo(d[0],d[1]);c.lineTo(e[0],e[1]);c.strokeStyle='#b4c7bc';c.lineWidth=Math.max(.9,r.s*.041);c.stroke();
   }
  }
  c.restore();
 }
 device(cam,r,b,w,h){
  const ctx=this.ctx,[sx,sy]=project(b,cam.vp,w,h),dep=worldDepth(b,cam.vp);
  if(this.depthAt(sx,sy,r)+.21<dep)return;
  const on=b[12],tick=b[13],carry=b[14],fan=b[7]===4;
  const ux=Math.cos(b[3]),uz=-Math.sin(b[3]),dx=Math.sin(b[3]),dz=Math.cos(b[3]);
  const P=(x,y,z)=>project([b[0]+ux*x+dx*z,b[1]+y,b[2]+uz*x+dz*z],cam.vp,w,h);
  const line=(pts,color,width=.015)=>{
   ctx.beginPath();pts.forEach((p,j)=>j?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));
   ctx.lineWidth=Math.max(.8,width*r.s);ctx.strokeStyle=color;ctx.stroke();
  };
  const poly=(pts,color)=>{
   ctx.beginPath();pts.forEach((p,j)=>j?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));
   ctx.closePath();ctx.fillStyle=color;ctx.fill();
  };
  const box=(rw,y0,y1,rd)=>{
   const faces=[[[0,1,2,3],'#718c8d'],[[4,5,1,0],'#55676a'],[[5,6,2,1],'#4b5b64'],[[6,7,3,2],'#49595c'],[[7,4,0,3],'#5e7374']];
   const pts=[];
   for(const y of [y1,y0])for(const [x,z] of [[-rw,-rd],[rw,-rd],[rw,rd],[-rw,rd]])pts.push(P(x,y,z));
   for(const [ix,k] of faces.sort(([a],[b])=>b.reduce((q,i)=>q+pts[i][2],0)-a.reduce((q,i)=>q+pts[i][2],0)))poly(ix.map(i=>pts[i]),k);
  };
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  if(!carry){
   const ground=[b[0],.019,b[2]], [gx,gy]=project(ground,cam.vp,w,h), d=worldDepth(ground,cam.vp),rad=r.s*.38;
   if(Math.abs(this.depthAt(gx,gy,r)-d)<.16){
    ctx.save();ctx.translate(gx,gy);ctx.scale(1,.52);
    const ao=ctx.createRadialGradient(0,0,0,0,0,rad);
    ao.addColorStop(0,'rgba(12,17,22,.51)');ao.addColorStop(.61,'rgba(15,21,28,.18)');ao.addColorStop(1,'rgba(15,21,28,0)');
    ctx.fillStyle=ao;ctx.fillRect(-rad,-rad,rad*2,rad*2);ctx.restore();
   }
  }
  if(fan){
   const base=carry?-.25:-.42,y=.17;
   box(.19,base-.055,base,.155);
   line([P(0,base,0),P(0,y,0)],'#647a80',.047);
   const ring=Array.from({length:29},(_,i)=>{const a=i*Math.PI/14;return P(Math.cos(a)*.20,y+Math.sin(a)*.20,.044);});
   poly(ring,'#25343f');line(ring,'#b2c5c4',.018);
   for(let i=0;i<4;i++){
    const a=i*Math.PI/2+(on?tick*24:0.37);
    const tip=P(Math.cos(a)*.15,y+Math.sin(a)*.15,.052),p=P(Math.cos(a+.62)*.126,y+Math.sin(a+.62)*.126,.052);
    poly([P(0,y,.053),tip,p],'#a6bed0');
   }
   for(let j=-2;j<=2;j++){
    const xx=j*.066,h=Math.sqrt(.19*.19-xx*xx);
    line([P(xx,y-h,.061),P(xx,y+h,.061)],'rgba(123,157,170,.72)',.011);
   }
   const o=P(0,y,.065);ctx.beginPath();ctx.arc(o[0],o[1],Math.max(1,r.s*.039),0,2*Math.PI);
   ctx.fillStyle=on?'#91e6d0':'#7b9396';ctx.fill();
  }else{
   box(.205,-.455,.25,.185);
   for(let i=0;i<6;i++){const yy=.17-i*.065;line([P(-.153,yy,.187),P(.153,yy,.187)],'#243647',.018);}
   const o=P(.11,.286,.095);ctx.beginPath();ctx.arc(o[0],o[1],Math.max(1,r.s*.025),0,2*Math.PI);
   ctx.fillStyle=on?'#d8eaa2':'#53656b';ctx.fill();
  }
  ctx.restore();
 }
 effect(cam,r,b,w,h,object=false){
  if(b[7]===8){this.glassWall(cam,r,b,w,h);return;}
  if(object&&(b[7]===4||b[7]===5)){this.device(cam,r,b,w,h);return;}
  const [x,y]=project(b,cam.vp,w,h),d=worldDepth(b,cam.vp);
  if(this.depthAt(x,y,r)+.27<d)return;
  const c=this.ctx, rgb=b.slice(8,11).map(v=>Math.round(v*255)).join(',');
  if(b[7]===7){
   c.save();c.fillStyle='rgba('+rgb+','+b[11]+')';c.beginPath();c.ellipse(x,y,Math.max(1,r.s*.042),Math.max(.7,r.s*.022),-.42,0,2*Math.PI);c.fill();c.restore();return;
  }
  if(b[7]===1){
   const radius=r.s*b[4]*1.42, t=b[16]??0, seed=(b[15]??0)*2.39996;
   const vx=b[12]??.25,vy=b[13]??.14,vz=b[14]??0;
   const speed=Math.min(2,Math.hypot(vx,vy,vz));
   const [ax,ay]=project([b[0]+vx,b[1]+vy,b[2]+vz],cam.vp,w,h);
   const angle=Math.atan2(ay-y,ax-x), stretch=1+speed*.46;
   const drift=Math.sin(seed+t*1.8)*radius*.20;
   c.save();c.translate(x,y);c.rotate(angle);c.globalAlpha=b[11]*.70;
   c.drawImage(this.puff(rgb),-radius*stretch,-radius*.73+drift,radius*stretch*2,radius*1.46);
   // The small downstream curl follows the same face velocity used to carry
   // the field; its subtle time variation is visual only.
   if(speed>.28){
    c.globalAlpha=b[11]*Math.min(.37,speed*.28);
    c.drawImage(this.puff(rgb),-radius*1.0,-radius*.44-drift,radius*2.12*stretch,radius*.88);
   }
   c.restore();return;
  }
  const a=[x-r.s*b[4],y-r.s*b[5]],z=[x+r.s*b[4],y+r.s*b[5]];
  if(object){
   const ground=[b[0],.019,b[2]], [gx,gy]=project(ground,cam.vp,w,h),dep=worldDepth(ground,cam.vp);
   if(Math.abs(this.depthAt(gx,gy,r)-dep)<.17){
    const rad=r.s*.54;c.save();c.globalCompositeOperation='screen';
    c.translate(gx,gy);c.scale(1,.46);
    const spill=c.createRadialGradient(0,0,0,0,0,rad);
    spill.addColorStop(0,'rgba('+rgb+',.31)');spill.addColorStop(.42,'rgba('+rgb+',.13)');spill.addColorStop(1,'rgba('+rgb+',0)');
    c.fillStyle=spill;c.fillRect(-rad,-rad,2*rad,2*rad);c.restore();
   }
   const f=(p)=>project([b[0]+p[0],b[1]+p[1],b[2]+p[2]],cam.vp,w,h);
   const q=[];
   for(let i=0;i<4;i++){const phi=b[3]+i*Math.PI/2;q.push(f([Math.cos(phi)*.125,0,Math.sin(phi)*.125]));}
   const top=f([0,.19,0]),tail=f([0,-.14,0]),faces=[],tint=b.slice(8,11);
   for(let i=0;i<4;i++){
    const j=(i+1)%4,glint=Math.cos(b[3]+(i+.5)*Math.PI/2+.78)*.5+.5;
    faces.push([top,q[i],q[j],.41+.51*glint],[tail,q[j],q[i],.20+.44*glint]);
   }
   faces.sort((a,b)=>(b[0][2]+b[1][2]+b[2][2])-(a[0][2]+a[1][2]+a[2][2]));
   c.save();
   for(const [a,b,z,v] of faces){
    const t=tint.map(k=>Math.round(255*clamp(k*v+(v>.7?.22:.04),0,1)));
    c.fillStyle='rgb('+t.join(',')+')';
    c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.lineTo(z[0],z[1]);c.closePath();c.fill();
   }
   c.strokeStyle='rgba(244,248,224,.51)';c.lineWidth=Math.max(.6,r.s*.009);
   c.beginPath();c.moveTo(top[0],top[1]);c.lineTo(x,y);c.stroke();
   c.restore();return;
  }
  if(b[5]>.055)return;
  // Ground markers are flat on the isometric plane, not screen-space rectangles.
  const s=Math.sin(b[3]),k=Math.cos(b[3]);
  const pts=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>project([b[0]+k*i*b[4]+s*j*b[6],b[1]+b[5],b[2]-s*i*b[4]+k*j*b[6]],cam.vp,w,h));
  c.beginPath();pts.forEach(([px,py],i)=>i?c.lineTo(px,py):c.moveTo(px,py));c.closePath();
  c.fillStyle='rgba('+rgb+','+b[11]*.62+')';c.fill();
 }
}
