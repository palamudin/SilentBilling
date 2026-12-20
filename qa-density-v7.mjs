import assert from 'node:assert/strict';
import {camera,project} from './dist/renderer.js';
import {airGrid} from './dist/stench.js';
import {packField,sample,rayStart,integrate,projectedCrop} from './dist/density-layer.js';

const {W,H,CELL,X0,Z0}=airGrid,B=W*H,DY=.35,L=8;
const src={mass:new Float64Array(B*L),previousMass:new Float64Array(B*L),acc:.05};
const pos=[X0+(15+.5)*CELL,(3+.5)*DY,Z0+(10+.5)*CELL];
const id=3*B+10*W+15;
src.mass[id]=1;
const blended=packField(src);
assert.equal(sample(blended,...pos),.5);
assert(Math.abs(sample(blended,pos[0]+CELL*.5,pos[1],pos[2])-.25)<1e-6);
assert.equal(sample(blended,pos[0]+3,pos[1],pos[2]),0);
assert.equal(packField({...src,acc:0}),null);
src.acc=.10;
const field=packField(src),w=1280,h=720,cam=camera(w/h,true,{center:[0,.5,0],zoom:1.43});
const [px,py,frac]=project(pos,cam.vp,w,h),depth=frac*70,ray=rayStart(cam,px,py,w,h);
assert(Math.hypot(...pos.map((v,i)=>ray[i]+depth*cam.f[i]-v))<4e-6);
const crop=projectedCrop(field,cam,w,h);
assert(crop.x<px&&crop.y<py&&crop.x+crop.w>px&&crop.y+crop.h>py);
assert(crop.w*crop.h<w*h/8);
const front=new Uint8ClampedArray(4),at=new Uint8ClampedArray(4),back=new Uint8ClampedArray(4);
assert.equal(integrate(field,ray,cam.f,depth-1.8,front),false);
assert(integrate(field,ray,cam.f,depth,at));
assert(integrate(field,ray,cam.f,depth+1.8,back));
assert.equal(front[3],0);assert(at[3]>8&&back[3]>at[3]);assert(back[1]>back[0]&&back[0]>back[2]);
const shifted=rayStart(cam,px+crop.w,py,w,h);
assert.equal(integrate(field,shifted,cam.f,Infinity,new Uint8ClampedArray(4)),false);
console.log('Live volume uses interpolated trilinear field, orthographic ray camera and solid-depth clipping:',{front:front[3],interior:at[3],behind:back[3],crop});
// Exercise the same sliced draw orchestration with an instrumented canvas.
const {DensityLayer}=await import('./dist/density-layer.js');
let posted=0,drawn=0;
const tiny={createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),putImageData(im){assert(im.data.some(x=>x>0));posted++;}};
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>tiny})};
const layer=new DensityLayer(),dest={save(){},restore(){},drawImage(...a){assert(a[3]>0&&a[4]>0);drawn++;}};
const rect={x:40,y:20,s:40};
for(let frame=0;frame<120&&!posted;frame++){layer.draw(dest,cam,rect,src,()=>Infinity,w,h,16.67*frame);}
assert(posted===1&&drawn>0);
layer.draw(dest,cam,rect,{mass:new Float64Array(B*L),acc:.1},()=>Infinity,w,h,3000);
assert.equal(layer.cached,null);
console.log('Sliced compositor commits a nonzero RGBA crop and drops stale fog on room reset.');
const {depthBreak,reconstruct,densityBudget}=await import('./dist/density-layer.js');
assert(depthBreak(15,16)&&depthBreak(15,Infinity)&&!depthBreak(15,15.1)&&!depthBreak(Infinity,Infinity));
const fog=new Uint8ClampedArray([0,0,0,0,100,170,40,200,0,0,0,0,100,170,40,200]);
const depths=new Float32Array([14,17,14,17]);
const p=new Uint8ClampedArray(4);
reconstruct(p,0,fog,depths,.7,.5,2,2,14);
assert.equal(p[3],0,'fog cannot smear over the near silhouette');
reconstruct(p,0,fog,depths,.3,.5,2,2,17);
assert.deepEqual([...p],[100,170,40,200],'background fog does not borrow near silhouette transparency');
let cut;
tiny.putImageData=im=>{cut=im;};
const next=new DensityLayer();
const clip=(sx,sy)=>sx<px+.35+(sy-py)*.35?depth-1.8:Infinity;
for(let frame=0;frame<120&&!cut;frame++)next.draw(dest,cam,rect,src,clip,w,h,16.67*frame);
assert(cut&&cut.width>80);
const {crop:rr}=next.cached;
let occluded=0, clear=0;
for(let v=0;v<cut.height;v++)for(let u=0;u<cut.width;u++){
 const x=rr.x+(u+.5)*rr.w/cut.width,y=rr.y+(v+.5)*rr.h/cut.height;
 if(Math.abs(y-py)>15||Math.abs(x-px)>12)continue;
 const a=cut.data[(v*cut.width+u)*4+3];
 if(clip(x,y)!==Infinity){assert.equal(a,0);occluded++;}
 else if(a>25)clear++;
}
assert(occluded>10&&clear>10);
assert.equal(cut.width,rr.w);assert.equal(cut.height,rr.h);
assert(next.lastStats.edgeRays>0&&next.lastStats.edgeRays<=densityBudget.edgeRays);
console.log('Diagonal foreground silhouette: zero leak;', {occluded,clear,highWidth:cut.width,highHeight:cut.height});

// Studio close-up: a one-screen-pixel chair leg in front of dense smoke.
// No overlay interpolation may carry fog across this opaque pixel.
let leg;
tiny.putImageData=im=>{leg=im;};
const detail=new DensityLayer(),col=Math.floor(px);
const thin=(sx,sy)=>Math.floor(sx)===col&&Math.abs(sy-py)<16?depth-1.8:Infinity;
for(let frame=0;frame<140&&!leg;frame++)detail.draw(dest,cam,rect,src,thin,w,h,16.67*frame);
assert(leg);
const rr2=detail.cached.crop;
const pixel=(x,y)=>leg.data[((y-rr2.y)*leg.width+x-rr2.x)*4+3];
let edges=0;
for(let y=Math.floor(py)-10;y<=Math.floor(py)+10;y++){
 assert.equal(pixel(col,y),0);
 if(pixel(col-1,y)>25&&pixel(col+1,y)>25)edges++;
}
assert.equal(edges,21);
console.log('One-pixel chair edge preserved across 21 close-up rows',detail.lastStats);
