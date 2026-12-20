// Seven-vertex box and index order adapted from palamudin/Resident3d 80287a5
// src/index.html: ultraRenderWGSL. MIT notice bundled. Anisotropic axes and
// motion data are office extensions; this is not the full benchmark renderer.
export const hexIndices = new Uint16Array([1,5,0,1,0,4,2,4,0,2,0,6,3,6,0,3,0,5]);
const normalize = a=>{let l=Math.hypot(...a)||1;return a.map(x=>x/l)}, cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]], dot=(a,b)=>a.reduce((t,x,i)=>t+x*b[i],0);
export function camera(aspect,play=true,framing=null){
  const eye=[17.1,23.8,24.4],target=[0,0,0],f=normalize(eye.map((x,i)=>target[i]-x)), r=normalize(cross(f,[0,1,0])), u=cross(r,f);
  const zoom=framing?.zoom??1, center=framing?.center??target;
  const H=Math.max(9,14.35/aspect)/zoom, W=H*aspect, sx=1/W, sy=1/H, sz=1/70, shift=(play?0:(aspect>1.15?.23:0))-dot(r,center)*sx;
  const vp=new Float32Array([r[0]*sx,u[0]*sy,f[0]*sz,0,r[1]*sx,u[1]*sy,f[1]*sz,0,r[2]*sx,u[2]*sy,f[2]*sz,0,shift,-dot(u,center)*sy,-dot(f,eye)*sz,1]);
  return {eye,vp, f, r, u, W,H};
}
export function project(v,m,w,h) {
  const x=m[0]*v[0]+m[4]*v[1]+m[8]*v[2]+m[12], y=m[1]*v[0]+m[5]*v[1]+m[9]*v[2]+m[13], z=m[2]*v[0]+m[6]*v[1]+m[10]*v[2]+m[14];
  return [(x*.5+.5)*w,(.5-y*.5)*h,z];
}
const SH=`
struct Camera { vp:mat4x4f, eye:vec4f, light:vec4f };
struct Box { a:vec4f,b:vec4f,c:vec4f };
struct Output { @builtin(position) p:vec4f,@location(0) color:vec4f,@location(1) world:vec3f,@location(2) normal:vec3f };
@group(0) @binding(0) var<uniform> c:Camera;
@group(0) @binding(1) var<storage,read> boxes:array<Box>;
@vertex fn box(@builtin(vertex_index) vi:u32,@builtin(instance_index) ii:u32)->Output {
 let B=boxes[ii];
 let X=vec3f(cos(B.a.w),0.0,-sin(B.a.w))*B.b.x;
 let Y=vec3f(0.0,B.b.y,0.0);
 let Z=vec3f(sin(B.a.w),0.0,cos(B.a.w))*B.b.z;
 let d=c.eye.xyz-B.a.xyz;
 let s=vec3f(select(-1.0,1.0,dot(X,d)>0.0),select(-1.0,1.0,dot(Y,d)>0.0),select(-1.0,1.0,dot(Z,d)>0.0));
 let k=vec3f(select(-1.0,1.0,((0x33u>>vi)&1u)==1u),select(-1.0,1.0,((0x55u>>vi)&1u)==1u),select(-1.0,1.0,((0x69u>>vi)&1u)==1u))*s;
 let v=B.a.xyz+k.x*X+k.y*Y+k.z*Z;
 var o:Output;
 o.p=c.vp*vec4f(v,1.0);o.color=B.c;o.world=v;
 o.normal=normalize(select(select(s.z*Z,s.y*Y,vi==2u),s.x*X,vi==1u));
 return o;
}
struct BoxOut { @builtin(position) p:vec4f,@location(0) color:vec4f,@location(1) world:vec3f,@location(2) @interpolate(flat) normal:vec3f };
@vertex fn boxFlat(@builtin(vertex_index) vi:u32,@builtin(instance_index) ii:u32)->BoxOut {
 let v=box(vi,ii);
 return BoxOut(v.p,v.color,v.world,v.normal);
}
fn lighting(n:vec3f,w:vec3f,k:vec3f,kind:f32)->vec3f {
 let N=normalize(n);
 let sky=max(0.0,N.y);
 let win=max(dot(N,normalize(vec3f(-.45,.90,-.35))),0.0);
 let lit=k*(.41+.30*sky+.43*win)+vec3f(.017,.030,.032)*(sky+.3);
 let pool=max(0.,1.-distance(w.xz,vec2f(5.,-2.4))/6.);
 var result=mix(lit,k,clamp(kind,0.,1.));
 result+=vec3f(.046,.055,.021)*pool*(.42+sky*.58);
 if(kind<0.) {
  let h=sin(w.x*180.3+w.z*129.8);
  result*=.98+.02*h;
 }
 return result;
}
@fragment fn pixels(v:BoxOut)->@location(0) vec4f {
 let k=v.color.rgb;let alpha=v.color.a;
 let L=lighting(v.normal,v.world,k,select(0.,1.,alpha<.9));
 return vec4f(L,alpha);
}
struct CloudOut { @builtin(position) p:vec4f,@location(0) uv:vec2f,@location(1) c:vec4f,@location(2) anchor:vec3f };
@vertex fn plume(@builtin(vertex_index) i:u32,@builtin(instance_index) ii:u32)->CloudOut {
 let B=boxes[ii]; var uv=vec2f(-1.,-1.);
 switch i { case 1u,4u: { uv=vec2f(1.,-1.); } case 2u,3u: { uv=vec2f(-1.,1.); } case 5u: { uv=vec2f(1.,1.); } default: {} }
 let h=normalize(vec3f(c.vp[0].x,c.vp[1].x,c.vp[2].x));
 let y=normalize(vec3f(c.vp[0].y,c.vp[1].y,c.vp[2].y));
 let point=B.a.xyz + h*uv.x*B.b.x*1.5+y*uv.y*B.b.x*1.12;
 return CloudOut(c.vp*vec4f(point,1.),uv,B.c,B.a.xyz);
}
@fragment fn plumePixel(v:CloudOut)->@location(0) vec4f {
 let r=length(v.uv);
 let seed=v.anchor.x*3.64+v.anchor.z*5.11+v.anchor.y*2.63;
 let edge=.91+.055*sin(v.uv.x*13.+v.uv.y*6.0+seed)+.044*sin(v.uv.y*19.-v.uv.x*7.-seed*.61);
 let d=clamp(1.-r/edge,0.,1.);
 let smoke=smoothstep(0.,.67,d)*(.80+.20*sin(v.uv.y*13.+v.uv.x*6.4+seed));
 return vec4f(v.c.rgb*(.81+.19*smoothstep(-.62,.37,v.uv.y)),v.c.a*smoke);
}
struct PropsIn { @location(0) p:vec3f,@location(1) n:vec3f,@location(2) tex:vec2f,@location(3) rgb:vec3f };
struct PropsOut { @builtin(position) p:vec4f,@location(0) world:vec3f,@location(1) n:vec3f,@location(2) tex:vec2f,@location(3) rgb:vec3f };
@group(1)@binding(0)var prop: texture_2d<f32>;
@group(1)@binding(1)var linearSampler: sampler;
@vertex fn pv(v:PropsIn)->PropsOut {
 return PropsOut(c.vp*vec4f(v.p,1.),v.p,v.n,v.tex,v.rgb);
}
@fragment fn pf(v:PropsOut)->@location(0)vec4f {
 return vec4f(lighting(v.n,v.world,textureSample(prop,linearSampler,v.tex).rgb*v.rgb,0.),1.);
}
`.replace('@vertex fn box(', 'fn box(').replaceAll('@builtin(vertex_index) vi:u32,@builtin(instance_index) ii:u32)->Output','vi:u32,ii:u32)->Output');
const LIMIT=32768;
export class GpuRenderer {
  static async make(canvas) {
    if(!navigator.gpu) throw Error('No WebGPU');
    let adapter=await navigator.gpu.requestAdapter();
    if(!adapter) throw Error('No WebGPU adapter');
    const device=await adapter.requestDevice();
    const ctx=canvas.getContext('webgpu'), fmt=navigator.gpu.getPreferredCanvasFormat();
    if(!ctx)throw Error('Could not configure WebGPU canvas');
    ctx.configure({device,format:fmt,alphaMode:'opaque'});
    let r=new GpuRenderer(canvas,device,ctx,fmt);
    try { await r.init(); } catch(e) { device.destroy(); throw e; }
    return r;
  }
  constructor(canvas,d,ctx,fmt){Object.assign(this,{canvas,d,ctx,fmt});this.mode='Residen3d Ultra · WebGPU';}
  async init(){
    const d=this.d, src=d.createShaderModule({label:'Residen3d office colour and hull',code:SH});
    let errors=(await src.getCompilationInfo()).messages.filter(x=>x.type==='error');
    if(errors.length)throw Error(errors.map(x=>x.message).join(' '));
    const U=GPUBufferUsage;
    this.view=d.createBuffer({size:96,usage:U.UNIFORM|U.COPY_DST});
    this.index=d.createBuffer({size:36,usage:U.INDEX|U.COPY_DST});
    d.queue.writeBuffer(this.index,0,hexIndices);
    const stages=GPUShaderStage;
    this.bindLayout=d.createBindGroupLayout({entries:[{binding:0,visibility:stages.VERTEX|stages.FRAGMENT,buffer:{}},{binding:1,visibility:stages.VERTEX,buffer:{type:'read-only-storage'}}]});
    this.meshViewLayout=d.createBindGroupLayout({entries:[{binding:0,visibility:stages.VERTEX|stages.FRAGMENT,buffer:{}}]});
    this.matLayout=d.createBindGroupLayout({entries:[{binding:0,visibility:stages.FRAGMENT,texture:{}},{binding:1,visibility:stages.FRAGMENT,sampler:{}}]});
    this.meshView=d.createBindGroup({layout:this.meshViewLayout,entries:[{binding:0,resource:{buffer:this.view}}]});
    this.opaque=await d.createRenderPipelineAsync({layout:d.createPipelineLayout({bindGroupLayouts:[this.bindLayout]}),vertex:{module:src,entryPoint:'boxFlat'},fragment:{module:src,entryPoint:'pixels',targets:[{format:this.fmt}]},primitive:{topology:'triangle-list'},depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less-equal'}});
    const blending={color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha',operation:'add'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'}};
    this.vfx=await d.createRenderPipelineAsync({layout:d.createPipelineLayout({bindGroupLayouts:[this.bindLayout]}),vertex:{module:src,entryPoint:'boxFlat'},fragment:{module:src,entryPoint:'pixels',targets:[{format:this.fmt,blend:blending}]},primitive:{topology:'triangle-list'},depthStencil:{format:'depth24plus',depthWriteEnabled:false,depthCompare:'less-equal'}});
    this.plumePipe=await d.createRenderPipelineAsync({layout:d.createPipelineLayout({bindGroupLayouts:[this.bindLayout]}),vertex:{module:src,entryPoint:'plume'},fragment:{module:src,entryPoint:'plumePixel',targets:[{format:this.fmt,blend:blending}]},primitive:{topology:'triangle-list'},depthStencil:{format:'depth24plus',depthWriteEnabled:false,depthCompare:'less-equal'}});
    this.meshPipe=await d.createRenderPipelineAsync({layout:d.createPipelineLayout({bindGroupLayouts:[this.meshViewLayout,this.matLayout]}),vertex:{module:src,entryPoint:'pv',buffers:[{arrayStride:44,attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'},{shaderLocation:2,offset:24,format:'float32x2'},{shaderLocation:3,offset:32,format:'float32x3'}]}]},fragment:{module:src,entryPoint:'pf',targets:[{format:this.fmt}]},primitive:{topology:'triangle-list'},depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less-equal'}});
    this.static=this.batch(),this.dynamic=this.batch(),this.transparent=this.batch(),this.plumes=this.batch();this.models=[];
    this.packet=new Float32Array(24);
  }
  batch(){const d=this.d,U=GPUBufferUsage;const b=d.createBuffer({size:LIMIT*48,usage:U.STORAGE|U.COPY_DST});return {b,n:0,bind:d.createBindGroup({layout:this.bindLayout,entries:[{binding:0,resource:{buffer:this.view}},{binding:1,resource:{buffer:b}}]})};}
  put(b,boxes){if(boxes.length>LIMIT)throw Error('Renderer box cap reached');const packed=new Float32Array(boxes.length*12);for(let i=0;i<boxes.length;i++)packed.set(boxes[i],i*12);if(packed.length)this.d.queue.writeBuffer(b.b,0,packed);b.n=boxes.length;}
  setScene(boxes){this.put(this.static,boxes);}
  rebuildGeometry(primitives){for(const m of this.models){m.b.destroy();m.texture.destroy();}this.models=[];this.addGeometry(primitives);}
  addGeometry(primitives){
    const d=this.d,U=GPUBufferUsage;
    for(const p of primitives){
      if(!p.v.length)continue;
      const b=d.createBuffer({size:p.v.byteLength,usage:U.VERTEX|U.COPY_DST});d.queue.writeBuffer(b,0,p.v);
      const texture=d.createTexture({size:[p.image?.width||1,p.image?.height||1],format:'rgba8unorm',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
      if(p.image)d.queue.copyExternalImageToTexture({source:p.image},{texture},[p.image.width,p.image.height]);
      else d.queue.writeTexture({texture},new Uint8Array([255,255,255,255]),{bytesPerRow:4},[1,1,1]);
      const material=d.createBindGroup({layout:this.matLayout,entries:[{binding:0,resource:texture.createView()},{binding:1,resource:d.createSampler({magFilter:'linear',minFilter:'linear'})}]});
      this.models.push({b,texture,n:p.v.length/11,material});
    }
  }
  render(cam,dynamic,tr) {
    const d=this.d,w=this.canvas.width,h=this.canvas.height;
    if(!this.depth||this.width!==w||this.height!==h){
      this.depth?.destroy();this.depth=d.createTexture({size:[w,h,1],format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT});this.width=w;this.height=h;
    }
    this.put(this.dynamic,dynamic);
    const sorted=tr.sort((a,b)=>dot(b.slice(0,3),cam.f)-dot(a.slice(0,3),cam.f));
    this.put(this.transparent,sorted.filter(a=>a[7]!==1));this.put(this.plumes,sorted.filter(a=>a[7]===1));
    this.packet.set(cam.vp);
    // For orthographic projection use the same Residen3d hull selectors
    // with a directional eye at infinity so near boxes can't flip faces.
    this.packet.set(cam.f.map(x=>-x*1000),16);this.packet.set([-.4,.9,-.4],20);
    const enc=d.createCommandEncoder();
    d.queue.writeBuffer(this.view,0,this.packet);
    const pass=enc.beginRenderPass({colorAttachments:[{view:this.ctx.getCurrentTexture().createView(),clearValue:{r:.045,g:.073,b:.077,a:1},loadOp:'clear',storeOp:'store'}],depthStencilAttachment:{view:this.depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}});
    pass.setIndexBuffer(this.index,'uint16');
    pass.setPipeline(this.opaque);
    for(let b of [this.static,this.dynamic]){pass.setBindGroup(0,b.bind);pass.drawIndexed(18,b.n);}
    if(this.models.length){pass.setPipeline(this.meshPipe);pass.setBindGroup(0,this.meshView);for(const m of this.models){pass.setBindGroup(1,m.material);pass.setVertexBuffer(0,m.b);pass.draw(m.n);}}
    pass.setPipeline(this.vfx);pass.setBindGroup(0,this.transparent.bind);pass.drawIndexed(18,this.transparent.n);
    pass.setPipeline(this.plumePipe);pass.setBindGroup(0,this.plumes.bind);pass.draw(6,this.plumes.n);
    pass.end();d.queue.submit([enc.finish()]);
  }
}
// Perspective-independent software fallback using the same 3D box geometry.
export class CanvasRenderer {
  constructor(canvas){this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false});if(!this.ctx)throw Error('Canvas unavailable');this.mode='3D canvas fallback';this.static=[];}
  setScene(b){this.static=b;}
  addGeometry(){}
  render(cam,dynamic,tr){
    const {ctx,canvas}=this,{width:w,height:h}=canvas;
    ctx.fillStyle='#101a1c';ctx.fillRect(0,0,w,h);
    const farther=(a,b)=>dot(b.slice(0,3),cam.f)-dot(a.slice(0,3),cam.f);
    const ground=this.static.filter(b=>b[1]<.075);
    // Layer the desk-sized platform and floor finishes before sorting props.
    // The distance of a giant slab's center is not its depth at a rear desk.
    ground.sort((a,b)=>a[1]-b[1]||farther(a,b));
    const all=[...ground,...[...this.static.filter(b=>b[1]>=.075),...dynamic,...tr].sort(farther)];
    for(const b of all){
      const X=[Math.cos(b[3])*b[4],0,-Math.sin(b[3])*b[4]],Y=[0,b[5],0],Z=[Math.sin(b[3])*b[6],0,Math.cos(b[3])*b[6]], axes=[X,Y,Z];
      if(b[7]===1){
        const [cx,cy]=project(b,cam.vp,w,h),r=b[4]*w/cam.W*.82;
        const puff=ctx.createRadialGradient(cx,cy,0,cx,cy,r);
        const rgb=b.slice(8,11).map(k=>Math.min(255,Math.floor(k*255))).join(',');
        puff.addColorStop(0,'rgba('+rgb+','+(b[11]*.91)+')');puff.addColorStop(.5,'rgba('+rgb+','+(b[11]*.52)+')');puff.addColorStop(1,'rgba('+rgb+',0)');
        ctx.fillStyle=puff;ctx.fillRect(cx-r,cy-r,r*2,r*2);continue;
      }
      const s=axes.map(A=>dot(cam.f,A)<0?1:-1),v=[];
      for(let i=0;i<7;i++){
        const sign=[0x33,0x55,0x69].map((k,j)=>((k>>i)&1?1:-1)*s[j]);
        v.push(project(b.slice(0,3).map((x,k)=>x+sign[0]*X[k]+sign[1]*Y[k]+sign[2]*Z[k]),cam.vp,w,h));
      }
      for(let j=0;j<3;j++) {
        const points=j===0?[1,5,0,4]:j===1?[2,4,0,6]:[3,6,0,5];
        const n=normalize(axes[j]).map(v=>v*s[j]);
        const lit=b[11]<.9?1:.41+.30*Math.max(n[1],0)+.43*Math.max(dot(n,[-.4,.85,-.33]),0);
        ctx.fillStyle='rgba('+b.slice(8,11).map(k=>Math.min(255,Math.floor(k*lit*255))).join(',')+','+b[11]+')';
        ctx.beginPath();ctx.moveTo(v[points[0]][0],v[points[0]][1]);for(const k of points.slice(1))ctx.lineTo(v[k][0],v[k][1]);ctx.closePath();ctx.fill();
      }
    }
  }
}
export async function loadResident(){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000);
  let instance;
  try{
    const response=await fetch('residen-sim.wasm',{signal:controller.signal});
    if(!response.ok)throw new Error('residen-sim.wasm returned HTTP '+response.status);
    ({instance}=await WebAssembly.instantiate(await response.arrayBuffer(),{}));
  }finally{clearTimeout(timer);}
  const e=instance.exports;
  return {planes(vp){ const m=e.memory.buffer;
    new Float32Array(m,e.vp_ptr(),16).set(vp);
    e.build_cmd_frame(0,0,0,0,0,0,0,1);
    return new Float32Array(m,e.cmd_ptr(),24);
  }};
}
