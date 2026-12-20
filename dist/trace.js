import {pathWGSL} from './trace-shader.js';
import {traceField,traceStride,boxRecord,triangleRecords,buildBVH,splatField} from './trace-bvh.js';

const TEX_DIM=256, TEX_LAYERS=24, STONE_LAYER=TEX_LAYERS-1;
const modKey=mode=>({beauty:0,direct:1,indirect:2,emission:3})[mode]??0;
const usageBase=()=>GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST;
const textureUsage=()=>GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT;
const issue=(device,label,buffer,src)=>{if(src.byteLength>buffer.size)throw Error(label+' GPU buffer too small');device.queue.writeBuffer(buffer,0,src);};
const ceil64=n=>Math.max(64,Math.ceil(n/64)*64);
function syncBuffer(device,cur,src,label,usage=usageBase()){
 if(!cur||cur.size<src.byteLength){
   cur?.destroy();cur=device.createBuffer({size:ceil64(src.byteLength),usage,label});
 }
 issue(device,label,cur,src);
 return cur;
}
function concatenateTrees(a,b){
 if(!a.count)return b;if(!b.count)return a;
 const nodes=new Float32Array(8+a.nodes.length+b.nodes.length),prim=new Float32Array(a.prim.length+b.prim.length);
 const jump=1+a.nodes.length/8;
 for(let i=0;i<3;i++){nodes[i]=Math.min(a.nodes[i],b.nodes[i]);nodes[4+i]=Math.max(a.nodes[4+i],b.nodes[4+i]);}
 nodes[3]=1;nodes[7]=jump;nodes.set(a.nodes,8);nodes.set(b.nodes,jump*8);
 for(let i=1;i<nodes.length/8;i++){
  const delta=i<jump?1:jump;
  if(nodes[i*8+3]>=0){nodes[i*8+3]+=delta;nodes[i*8+7]+=delta;}
  else if(i>=jump)nodes[i*8+3]-=a.count;
 }
 prim.set(a.prim,0);prim.set(b.prim,a.prim.length);
 return {nodes,prim,count:a.count+b.count,depth:Math.max(a.depth,b.depth)+1};
}
export class TraceRenderer {
 static async make(canvas){
  if(!globalThis.navigator?.gpu)throw Error('Path tracing requires WebGPU');
  const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
  if(!adapter)throw Error('No WebGPU adapter for the path tracer');
  const device=await adapter.requestDevice();
  const context=canvas.getContext('webgpu');
  if(!context){device.destroy();throw Error('Path tracer open requires a fresh canvas');}
  const format=navigator.gpu.getPreferredCanvasFormat();
  context.configure({device,format,alphaMode:'opaque'});
  const r=new TraceRenderer(canvas,device,context,format);
  try {await r.init();return r;} catch(e){r.dispose();throw e;}
 }
 constructor(canvas,device,context,format){
   Object.assign(this,{canvas,device,context,format});
   this.mode='Path traced GI · WebGPU';
   this.diagnostic='beauty';this.exposure=1.22;
   this.emissionEnabled=true;this.environment=1;this.lightMask=511;this.seed=218;
   this.convergedSamples=96;this.longEdge=896;
   this.bounces=6;this.smoothing=true;this.frameKey='';
   this.staticBoxes=[];this.geometry=[];this.actorGeometry=[];this.images=new Map();
   this.samples=0;this.frame=0;this.pending=0;this.still=false;this.gpuStatus='starting';
   this.field=new Float32Array(traceField.size.reduce((a,b)=>a*b,1));
   this.pack=new Float32Array(40);this.volumeRef=null;this.fieldInfo=traceField;
 }
 get stats(){
  return {samples:this.samples,bounces:this.bounces,staticPrimitives:this.sc?.count??0,dynamicPrimitives:this.dc?.count??0,actorTriangles:this.actor?.count??0,
    resolution:[this.w??0,this.h??0],queued:this.pending,mode:this.diagnostic,backend:this.gpuStatus,stoneLoaded:!!this.stoneLoaded};
 }
 async init(){
  const d=this.device,s=GPUShaderStage,fu=s.FRAGMENT|s.COMPUTE;
  this.module=d.createShaderModule({code:pathWGSL,label:'Office multi-bounce path tracing'});
  const report=await this.module.getCompilationInfo();
  if(report.messages.some(x=>x.type==='error'))throw Error(report.messages.filter(x=>x.type==='error').map(x=>x.message).join('\n'));
  this.frameBuffer=d.createBuffer({size:160,label:'Office path camera',usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  this.fieldBuffer=d.createBuffer({size:this.field.byteLength,label:'Current scent optical density',usage:usageBase()});
  this.paint=d.createTexture({size:[TEX_DIM,TEX_DIM,TEX_LAYERS],format:'rgba8unorm-srgb',label:'Linear-sampled asset paints',usage:textureUsage()});
  this.paintView=this.paint.createView({dimension:'2d-array'});
  this.paintSampler=d.createSampler({magFilter:'linear',minFilter:'linear',addressModeU:'repeat',addressModeV:'repeat'});
  const entries=[{binding:0,visibility:fu,buffer:{type:'uniform'}}];
  for(let i=1;i<=7;i++){
   const vis=i<5?s.COMPUTE:i===7?s.FRAGMENT:fu;
   entries.push({binding:i,visibility:vis,buffer:{type:i===5||i===6?'storage':'read-only-storage'}});
  }
  entries.push({binding:8,visibility:s.COMPUTE,texture:{sampleType:'float',viewDimension:'2d-array'}},{binding:9,visibility:s.COMPUTE,sampler:{type:'filtering'}});
  this.layout=d.createBindGroupLayout({entries,label:'Office path tracing resources'});
  const layout=d.createPipelineLayout({bindGroupLayouts:[this.layout]});
  this.trace=await d.createComputePipelineAsync({layout,compute:{module:this.module,entryPoint:'step'},label:'Office 1 spp path integration'});
  this.present=await d.createRenderPipelineAsync({layout,vertex:{module:this.module,entryPoint:'triangle'},fragment:{module:this.module,entryPoint:'present',targets:[{format:this.format}]},primitive:{topology:'triangle-list'}});
  this.gpuStatus='ready';
  d.lost.then(e=>{if(this.gpuStatus!=='disposed')this.gpuStatus='lost: '+e.message;});
  if(typeof globalThis.OffscreenCanvas!=='undefined'&&typeof globalThis.createImageBitmap==='function'){
   this.loadMatterMaterial().catch(e=>{console.warn('Matter Lab floor material not loaded',e);});
  }
 }
 async loadMatterMaterial(){
   const load=async name=>{
    const r=await fetch('assets/matterlab/'+name+'.png');
    if(!r.ok)throw Error('MatterLab '+name+' '+r.status);
    return createImageBitmap(await r.blob());
   };
   const [col,rough]=await Promise.all([load('Basecolor'),load('Roughness')]);
   try{
    if(this.gpuStatus==='disposed')return;
    const t=new OffscreenCanvas(TEX_DIM,TEX_DIM),ctx=t.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(col,0,0,TEX_DIM,TEX_DIM);
    const rgb=ctx.getImageData(0,0,TEX_DIM,TEX_DIM);
    ctx.drawImage(rough,0,0,TEX_DIM,TEX_DIM);
    const r=ctx.getImageData(0,0,TEX_DIM,TEX_DIM).data;
    for(let i=0;i<r.length;i+=4)rgb.data[i+3]=r[i];
    this.device.queue.writeTexture({texture:this.paint,origin:{x:0,y:0,z:STONE_LAYER}},rgb.data,
      {bytesPerRow:TEX_DIM*4,rowsPerImage:TEX_DIM},[TEX_DIM,TEX_DIM,1]);
    this.stoneLoaded=true;this.staticChanged=true;this.reset();
   }finally{col.close();rough.close();}
 }
 setScene(boxes){this.staticBoxes=boxes.slice();this.staticChanged=true;this.reset();}
 replaceGeometry(primitives){this.geometry=primitives.slice();this.staticChanged=true;this.reset();}
 addGeometry(primitives){this.geometry.push(...primitives);this.staticChanged=true;this.reset();}
 setActorGeometry(primitives=[]){this.actorGeometry=primitives.slice();this.actorChanged=true;this.reset();}
 setVolume(volume){
   if(volume===this.volumeRef)return;
   this.volumeRef=volume;this.nativeVolumeClock=undefined;
   this.fieldInfo=traceField;
   if(!volume?.mass||!Array.isArray(volume.cells)||volume.mass.length!==volume.cells.length||!volume.cells[0]||!volume.cells[1])return;
   // RoomVolume is ordered x-fastest, then z, then height. We retain the
   // solver's exact cell centers and spacing, reordering only for GPU reads.
   const o=volume.cells[0].slice();let w=1;
   while(w<volume.cells.length&&volume.cells[w][2]===o[2]&&volume.cells[w][1]===o[1])w++;
   let z=1;while(z*w<volume.cells.length&&volume.cells[z*w][1]===o[1])z++;
   const y=volume.cells.length/(w*z);
   if(!Number.isInteger(y)||y<2||w<2||z<2)return;
   const cel=[volume.cells[1][0]-o[0],volume.cells[w*z][1]-o[1],volume.cells[w][2]-o[2]];
   if(cel.some(c=>!Number.isFinite(c)||c<=0)||volume.mass.length>this.field.length)return;
   this.fieldInfo={size:[w,y,z],origin:o,cell:cel,native:true};
 }
 updateNativeField(){
   const v=this.volumeRef,f=this.fieldInfo;
   if(!f.native||!v)return false;
   if(this.nativeVolumeClock===v.time&&this.nativeMass===v.mass)return this.nativeVolumePresent;
   this.nativeVolumeClock=v.time;this.nativeMass=v.mass;
   let any=false;
   const [W,H,D]=f.size,scale=.91/(f.cell[0]*f.cell[1]*f.cell[2]);
   for(let y=0;y<H;y++)for(let z=0;z<D;z++)for(let x=0;x<W;x++){
     const mass=v.mass[(y*D+z)*W+x];if(mass>.0005)any=true;
     this.field[(z*H+y)*W+x]=Math.max(0,mass)*scale;
   }
   this.nativeVolumePresent=any;
   if(any)issue(this.device,'Direct RoomVolume mass field',this.fieldBuffer,this.field.subarray(0,W*H*D));
   return any;
 }
 reset(){this.samples=0;this.frameKey='';}
 setStill(enabled){this.still=!!enabled;this.reset();}
 dispose(){
   if(this.gpuStatus==='disposed')return;
   this.gpuStatus='disposed';try{this.context?.unconfigure?.();}catch{}
   this.device.destroy();
 }
 mapImages(primitives){
  if(typeof globalThis.OffscreenCanvas==='undefined')return;
  const canvas=new OffscreenCanvas(TEX_DIM,TEX_DIM),c=canvas.getContext('2d');
  for(const p of primitives){
   if(!p.image||this.images.has(p.image)||this.images.size>=STONE_LAYER)continue;
   const used=new Set(this.images.values());
   let layer=0;while(used.has(layer))layer++;
   c.clearRect(0,0,TEX_DIM,TEX_DIM);c.drawImage(p.image,0,0,TEX_DIM,TEX_DIM);
   const data=c.getImageData(0,0,TEX_DIM,TEX_DIM).data;
   this.device.queue.writeTexture({texture:this.paint,origin:{x:0,y:0,z:layer}},data,{bytesPerRow:TEX_DIM*4,rowsPerImage:TEX_DIM},[TEX_DIM,TEX_DIM,1]);
   this.images.set(p.image,layer);
  }
 }
 updateStatic(){
  const d=this.device;
  if(this.staticChanged||!this.base){
   this.mapImages(this.geometry);
   const boxes=this.staticBoxes.map(b=>{
    const p=boxRecord(b);
    if(p&&this.stoneLoaded&&b[0]>7.4&&b[2]>3.6&&b[1]<=.014&&b[1]>0&&b[4]>.4&&b[6]>.38){
      p.q[16]=STONE_LAYER+1;
    }
    return p;
   }).filter(Boolean);
   this.base=buildBVH([...boxes,...triangleRecords(this.geometry,this.images)]);
   this.staticChanged=false;
  }
  if(this.actorChanged||!this.actor){
    const keep=new Set([...this.geometry,...this.actorGeometry].map(x=>x.image));
    for(const image of this.images.keys())if(!keep.has(image))this.images.delete(image);
    this.mapImages(this.actorGeometry);
    this.actor=buildBVH(triangleRecords(this.actorGeometry,this.images));
    this.actorChanged=false;
  }
  this.sc=concatenateTrees(this.base,this.actor);
  if(this.sc.depth>40)throw Error('Office static BVH exceeds shader traversal stack');
  this.staticNodes=syncBuffer(d,this.staticNodes,this.sc.nodes,'Static office BVH');
  this.staticPrim=syncBuffer(d,this.staticPrim,this.sc.prim,'Static office materials and triangles');
  this.bind=null;this.samples=0;
 }
 updateDynamic(actors,tr){
  const items=[];
  let hash=2166136261;
  const proc=(b,isGlass)=>{
    const q=boxRecord(b,isGlass);if(!q)return;
    items.push(q);
    for(let i=0;i<7;i++)hash=Math.imul(hash^Math.round(b[i]*(i===3?14:32)),16777619)|0;
    for(let i=8;i<11;i++)hash=Math.imul(hash^Math.round(b[i]*255),16777619)|0;
  };
  for(const b of actors)proc(b,false);
  for(const b of tr)if(b[7]!==1&&b[5]>=.2&&b[11]<.31)proc(b,true);
  const key=(hash>>>0)+':'+items.length;
  if(this.dynamicKey===key&&this.dc)return false;
  this.dc=buildBVH(items);
  if(this.dc.depth>40)throw Error('Office dynamic BVH exceeds shader traversal stack');
  const dn=syncBuffer(this.device,this.dynamicNodes,this.dc.nodes,'Dynamic office BVH');
  const dp=syncBuffer(this.device,this.dynamicPrim,this.dc.prim,'Dynamic office actors');
  if(dn!==this.dynamicNodes||dp!==this.dynamicPrim)this.bind=null;
  this.dynamicNodes=dn;this.dynamicPrim=dp;this.dynamicKey=key;this.samples=0;
  return true;
 }
 allocateFrame(long){
   const cw=Math.max(4,this.canvas.width),ch=Math.max(4,this.canvas.height);
   const scale=Math.min(1,long/Math.max(cw,ch));
   const w=Math.max(4,Math.round(cw*scale));const h=Math.max(4,Math.round(ch*scale));
   if(this.w===w&&this.h===h)return;
   this.w=w;this.h=h;
   this.radianceBuffer?.destroy();this.geometryBuffer?.destroy();
   this.radianceBuffer=this.device.createBuffer({size:w*h*16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC,label:'Progressive scene-linear RGB'});
   this.geometryBuffer=this.device.createBuffer({size:w*h*16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC,label:'Primary world normal/depth'});
   this.bind=null;this.samples=0;
 }
 bindings(){
   if(this.bind)return this.bind;
   const B=[this.frameBuffer,this.staticNodes,this.staticPrim,this.dynamicNodes,this.dynamicPrim,this.radianceBuffer,this.geometryBuffer,this.fieldBuffer];
   this.bind=this.device.createBindGroup({layout:this.layout,entries:B.map((buffer,binding)=>({binding,resource:{buffer}})).concat([{binding:8,resource:this.paintView},{binding:9,resource:this.paintSampler}])});
   return this.bind;
 }
 render(cam,actors=[],tr=[]){
  if(this.gpuStatus!=='ready'||this.pending>=2)return;
  const d=this.device;
  if(this.staticChanged||this.actorChanged||!this.sc)this.updateStatic();
  const moved=this.updateDynamic(actors,tr);
  const camKey=[...cam.vp].map(x=>x.toFixed(5)).join(',')+'|'+this.diagnostic+this.bounces+this.environment+this.emissionEnabled+this.lightMask+this.seed;
  if(camKey!==this.frameKey){this.samples=0;this.frameKey=camKey;}
  if(moved)this.settle=0;
  else this.settle=(this.settle??0)+1;
  const long=this.still||this.settle>30?this.longEdge:Math.min(610,this.longEdge);
  this.allocateFrame(long);
  const native=!!this.fieldInfo.native;
  const hasVolume=this.diagnostic==='beauty'&&(native?this.updateNativeField():tr.some(b=>b[7]===1&&b[11]>.001));
  if(!native&&hasVolume&&(!this.hadVolume||(!this.still&&this.frame%2===0)||(this.still&&this.samples===0))){
   issue(d,'Preview scent splat field',this.fieldBuffer,splatField(tr,this.field));
  }
  this.hadVolume=hasVolume;
  const trc=this.samples<this.convergedSamples;
  const view=this.pack;
  view.set([this.w,this.h,trc?this.samples:Math.max(0,this.samples-1),modKey(this.diagnostic)],0);
  view.set([...cam.eye,cam.W],4);view.set([...cam.r,cam.H],8);
  view.set([...cam.u,cam.vp[12]],12);view.set([...cam.f,0],16);
  view.set([this.sc.count,this.dc.count,this.bounces,this.lightMask],20);
  view.set([hasVolume?1:0,...this.fieldInfo.size],24);
  view.set([this.exposure,this.seed,this.environment,this.emissionEnabled?1:0],28);
  view.set([...this.fieldInfo.origin,0],32);view.set([...this.fieldInfo.cell,0],36);
  issue(d,'Path camera',this.frameBuffer,view);
  const enc=d.createCommandEncoder({label:'Office path tracing frame'});
  const bind=this.bindings();
  if(trc){
   const comp=enc.beginComputePass();comp.setPipeline(this.trace);comp.setBindGroup(0,bind);comp.dispatchWorkgroups(Math.ceil(this.w/8),Math.ceil(this.h/8));comp.end();this.samples++;
  }
  const draw=enc.beginRenderPass({colorAttachments:[{view:this.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store',clearValue:{r:.015,g:.024,b:.028,a:1}}]});
  draw.setPipeline(this.present);draw.setBindGroup(0,bind);draw.draw(3);draw.end();
  d.queue.submit([enc.finish()]);this.frame++;this.pending++;
  d.queue.onSubmittedWorkDone().then(()=>this.pending--,()=>this.pending--);
 }
}
export {concatenateTrees};
