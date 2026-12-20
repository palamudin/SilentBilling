// Original orthographic scene-linear path tracer. The per-bounce studio
// diagnosis is inspired by EnglandRPG's lighting studio; no upstream shader
// or third-party game art is copied. This is WebGPU compute, not Vulkan RT.
export const pathWGSL = /* wgsl */`
const PI:f32=3.14159265359;
const EPS:f32=.0015;
const INF:f32=1.e8;
const MAX_LIGHTS:u32=9u;
struct Camera {
 screen:vec4f, origin:vec4f, right:vec4f, up:vec4f, forward:vec4f,
 info:vec4f, volume:vec4f, tuning:vec4f, fieldOrigin:vec4f, fieldStep:vec4f,
};
struct Node {lo:vec4f,hi:vec4f};
struct Prim {a:vec4f,b:vec4f,c:vec4f,d:vec4f,e:vec4f,f:vec4f,g:vec4f};
struct Hit {t:f32, ix:i32, dyn:u32, n:vec3f, uv:vec2f};
struct Ray {p:vec3f, v:vec3f, inv:vec3f};
struct Light {p:vec3f,u:vec3f,v:vec3f,n:vec3f,rad:vec3f};
struct Surface {albedo:vec3f, rough:f32, metal:f32, glass:f32, emission:vec3f, ior:f32};
struct Bands {direct:vec3f, indirect:vec3f, emission:vec3f};
@group(0) @binding(0) var<uniform> cam:Camera;
@group(0) @binding(1) var<storage,read> sn:array<Node>;
@group(0) @binding(2) var<storage,read> sp:array<Prim>;
@group(0) @binding(3) var<storage,read> dn:array<Node>;
@group(0) @binding(4) var<storage,read> dp:array<Prim>;
@group(0) @binding(5) var<storage,read_write> radiance:array<vec4f>;
@group(0) @binding(6) var<storage,read_write> geometry:array<vec4f>;
@group(0) @binding(7) var<storage,read> field:array<f32>;
@group(0) @binding(8) var painted:texture_2d_array<f32>;
@group(0) @binding(9) var painting:sampler;
var<private> rng:u32;
fn rand()->f32 {
 rng=rng*747796405u+2891336453u;
 let word=((rng>>((rng>>28u)+4u))^rng)*277803737u;
 return f32(((word>>22u)^word)>>8u)*.000000059604644775;
}
fn ray(pos:vec3f,dir:vec3f)->Ray {
 let v=select(dir,select(vec3f(1.e-7),vec3f(-1.e-7),dir<vec3f(0.)),abs(dir)<vec3f(1.e-7));
 return Ray(pos,dir,1./v);
}
fn nearNode(r:Ray,n:Node,limit:f32)->f32 {
 let x=(n.lo.xyz-r.p)*r.inv;
 let y=(n.hi.xyz-r.p)*r.inv;
 let a=min(x,y);let b=max(x,y);
 let entry=max(a.x,max(a.y,a.z));
 let leave=min(b.x,min(b.y,b.z));
 return select(INF,max(0.,entry),leave>=max(0.,entry)&&entry<limit);
}
fn node(i:u32,dyn:u32)->Node {if(dyn==1u){return dn[i];}return sn[i];}
fn primitive(i:u32,dyn:u32)->Prim {if(dyn==1u){return dp[i];}return sp[i];}
fn rotY(v:vec3f,a:f32)->vec3f {
 let sa=sin(a);let ca=cos(a);
 return vec3f(v.x*ca+v.z*sa,v.y,-v.x*sa+v.z*ca);
}
fn intersect(r:Ray,p:Prim,closest:f32)->Hit {
 var h=Hit(closest,-1,0u,vec3f(0.),vec2f(0.));
 if(p.a.w==0.) {
   let inv=ray(rotY(r.p-p.a.xyz,-p.b.w),rotY(r.v,-p.b.w));
   let x=(-p.b.xyz-inv.p)*inv.inv;let y=(p.b.xyz-inv.p)*inv.inv;
   let a=min(x,y);let b=max(x,y);
   let en=max(a.x,max(a.y,a.z));let far=min(b.x,min(b.y,b.z));
   let inside=en<=EPS;
   let t=select(en,far,inside);
   if(far>=en&&t>EPS&&t<closest) {
    let vals=select(a,b,inside);
    let ni=select(select(vec3f(0.,0.,1.),vec3f(0.,1.,0.),abs(vals.y-t)<.00005),vec3f(1.,0.,0.),abs(vals.x-t)<.00005);
    let orient=select(-1.,1.,inside);
    h.t=t;h.ix=0;h.n=rotY(ni*sign(inv.v)*orient,p.b.w);
   }
 } else {
   let perm=cross(r.v,p.c.xyz);let det=dot(p.b.xyz,perm);
   if(abs(det)<.000001){return h;}
   let rel=r.p-p.a.xyz;let wi=dot(rel,perm)/det;
   if(wi<0.||wi>1.){return h;}
   let q=cross(rel,p.b.xyz);let wj=dot(r.v,q)/det;
   if(wj<0.||wi+wj>1.){return h;}
   let t=dot(p.c.xyz,q)/det;
   if(t<=EPS||t>=closest){return h;}
   let norm=normalize(p.e.xyz*(1.-wi-wj)+p.f.xyz*wi+p.g.xyz*wj);
   h.t=t;h.ix=0;h.n=norm;h.uv=vec2f(wi,wj);
 }
 return h;
}
fn miss(limit:f32)->Hit {return Hit(limit,-1,0u,vec3f(0.),vec2f(0.));}
fn tree(r:Ray,limit:f32,dyn:u32)->Hit {
 var hit=miss(limit);
 if(select(cam.info.x,cam.info.y,dyn==1u)<.5){return hit;}
 var stack:array<u32,42>;
 var n:u32=1u;
 stack[0]=0u;
 loop {
   if(n==0u){break;}
   n-=1u;
   let i=stack[n];let b=node(i,dyn);
   if(nearNode(r,b,hit.t)>=hit.t){continue;}
   if(b.lo.w<0.) {
    let first=u32(-b.lo.w-1.);let count=u32(b.hi.w);
    for(var j:u32=0u;j<count;j++){
      let candidate=intersect(r,primitive(first+j,dyn),hit.t);
      if(candidate.ix>=0){hit=candidate;hit.ix=i32(first+j);hit.dyn=dyn;}
    }
   } else {
     let x=u32(b.lo.w);let y=u32(b.hi.w);
     let nx=nearNode(r,node(x,dyn),hit.t);let ny=nearNode(r,node(y,dyn),hit.t);
     if(max(nx,ny)<hit.t){stack[n]=select(x,y,nx<ny);n+=1u;}
     if(min(nx,ny)<hit.t){stack[n]=select(y,x,nx<ny);n+=1u;}
   }
 }
 return hit;
}
fn first(r:Ray,limit:f32)->Hit {
 let a=tree(r,limit,0u);
 let b=tree(r,a.t,1u);
 if(b.ix>=0){return b;}
 return a;
}
fn uvUnpack(x:f32)->vec2f {
 let n=u32(x);return vec2f(f32(n&4095u),f32(n>>12u))*.00390625-8.;
}
fn surf(h:Hit,x:vec3f)->Surface {
 let p=primitive(u32(h.ix),h.dyn);
 if(p.a.w==1.) {
   let uv=uvUnpack(p.f.w)*(1.-h.uv.x-h.uv.y)+uvUnpack(p.g.w)*h.uv.x+uvUnpack(p.e.w)*h.uv.y;
   var k=p.d.xyz;
   if(p.c.w>=0.){k*=textureSampleLevel(painted,painting,uv,i32(p.c.w),0.).rgb;}
   return Surface(k,p.b.w,p.d.w,0.,vec3f(0.),1.45);
 }
 var k=p.c.xyz;
 let y=p.a.y;
 if(p.e.x>0.) {
   let stone=textureSampleLevel(painted,painting,x.xz*.62,i32(p.e.x)-1,0.);
   return Surface(stone.rgb,clamp(stone.a,.09,1.),.06,0.,vec3f(0.),1.5);
 }
 if(y<.04&&p.b.x>.30&&p.b.z>.25) {
   let weave=sin(x.x*145.+sin(x.z*7.))*sin(x.z*154.);
   let meander=.945+.055*sin(x.x*5.13+x.z*11.81+sin(x.x*31.))*cos(x.z*3.18);
   k*=meander*(.965+.035*weave);
 }
 var emit=p.c.xyz*p.d.z;
 // Emissive panels can be disabled without mutating color or geometry.
 if(cam.tuning.w<.5){emit=vec3f(0.);}
 return Surface(k,p.c.w,p.d.x,p.d.y,emit,p.d.w);
}
fn light(i:u32)->Light {
 if(i<4u){
   let x=-9.18+f32(i)*4.6;
   return Light(vec3f(x,2.702,-6.61),vec3f(1.20,0.,0.),vec3f(0.,0.,.081),vec3f(0.,-1.,0.),vec3f(14.,11.4,7.9));
 }
 if(i<7u){
   let x=-6.7+f32(i-4u)*6.75;
   return Light(vec3f(x,4.18,-.9),vec3f(1.25,0.,0.),vec3f(0.,0.,.45),vec3f(0.,-1.,0.),vec3f(8.6,7.1,5.2));
 }
 if(i==7u){
   return Light(vec3f(-11.3,2.02,-.9),vec3f(0.,0.,3.8),vec3f(0.,1.16,0.),vec3f(1.,0.,0.),vec3f(3.2,4.35,6.1));
 }
 return Light(vec3f(10.82,2.65,3.1),vec3f(.54,0.,0.),vec3f(0.,0.,.51),vec3f(0.,-1.,0.),vec3f(2.45,6.0,4.65));
}
fn vis(pos:vec3f,dir:vec3f,lim:f32)->vec3f {
 var p=pos;var left=lim;var T=vec3f(1.);
 for(var i=0;i<5;i++){
   let l=first(ray(p,dir),left);
   if(l.ix<0){return T;}
   let s=primitive(u32(l.ix),l.dyn);
   if(s.a.w!=0.||s.d.y<.5){return vec3f(0.);}
   T*=pow(s.c.xyz,vec3f(.5))*.95;
   let step=l.t+EPS*2.;
   p+=dir*step;left-=step;
 }
 return vec3f(0.);
}
fn fresnel(f0:vec3f,d:f32)->vec3f {return f0+(1.-f0)*pow(clamp(1.-d,0.,1.),5.);}
fn direct(x:vec3f,N:vec3f,V:vec3f,S:Surface)->vec3f {
 if(cam.tuning.w<.5){return vec3f(0.);}
 let k=min(MAX_LIGHTS-1u,u32(rand()*f32(MAX_LIGHTS)));
 if((u32(cam.info.w)&(1u<<k))==0u){return vec3f(0.);}
 let l=light(k);
 let Q=l.p+l.u*(rand()*2.-1.)+l.v*(rand()*2.-1.);
 let diff=Q-x;let sqr=dot(diff,diff);let L=diff*inverseSqrt(sqr);
 let nl=dot(N,L);let ln=dot(l.n,-L);
 if(nl<=0.||ln<=0.){return vec3f(0.);}
 let T=vis(x+N*EPS*1.3,L,sqrt(sqr)-EPS*2.0);
 if(max(T.x,max(T.y,T.z))<=0.0){return vec3f(0.);}
 let area=4.*length(cross(l.u,l.v));
 let H=normalize(V+L);
 let nv=max(dot(N,V),.001);
 let nh=max(dot(N,H),0.);
 let alpha=S.rough*S.rough;let a2=alpha*alpha;let xh=nh*nh*(a2-1.)+1.;
 let D=a2/max(.000001,PI*xh*xh);
 let gg=(S.rough+1.)*(S.rough+1.)*.125;
 let G=(nv/(nv*(1.-gg)+gg))*(nl/(nl*(1.-gg)+gg));
 let F=fresnel(mix(vec3f(.04),S.albedo,S.metal),max(dot(H,V),0.));
 let f=(1.-F)*S.albedo*((1.-S.metal)/PI)+(D*G/max(.002,4.*nv*nl))*F;
 return min(vec3f(28.),f*T*l.rad*(nl*ln*area*f32(MAX_LIGHTS)/max(.03,sqr)));
}
fn hemisphere(N:vec3f)->vec3f {
 let t=normalize(cross(select(vec3f(0.,1.,0.),vec3f(1.,0.,0.),abs(N.y)>.97),N));
 let b=cross(N,t);let angle=rand()*2.*PI;let r=sqrt(rand());
 return normalize(N*sqrt(1.-r*r)+(t*cos(angle)+b*sin(angle))*r);
}
fn env(dir:vec3f)->vec3f {
 let h=clamp(dir.y*.5+.5,0.,1.);
 return mix(vec3f(.025,.028,.030),vec3f(.31,.43,.60),pow(h,1.9))*cam.tuning.z;
}
fn primary(uv:vec2f)->Ray {
 let q=uv*2.-1.;
 let pos=cam.origin.xyz+cam.right.xyz*((q.x-cam.up.w)*cam.origin.w)+cam.up.xyz*(q.y*cam.right.w);
 return ray(pos,cam.forward.xyz);
}
fn trace(start:Ray)->Bands {
 var r=start;var accum=Bands(vec3f(0.),vec3f(0.),vec3f(0.));var T=vec3f(1.);
 var vertices=0u;var specular=true;
 var interior=0u;
 for(var i:u32=0u;i<max(1u,u32(cam.info.z));i++){
  let hit=first(r,65.);
  if(hit.ix<0){
   if(i>0u){accum.indirect+=T*env(r.v);}
   else{accum.direct+=vec3f(.019,.035,.043)*(1.12-.22*length(r.p.xz)*.021);}
   break;
  }
  let p=r.p+r.v*hit.t;let N=select(hit.n,-hit.n,dot(hit.n,r.v)>0.);
  let S=surf(hit,p);
  if(S.glass>.5) {
    let front=dot(hit.n,r.v)<0.;
    let eta=select(S.ior,1./S.ior,front);
    let cosine=max(0.,dot(-r.v,N));
    let F=.041+.959*pow(1.-cosine,5.);
    var dir=refract(r.v,N,eta);
    if(dot(dir,dir)<.01||rand()<F){dir=reflect(r.v,N);}
    else {T*=pow(S.albedo,vec3f(.5));interior=select(0u,1u,front);}
    r=ray(p+dir*(EPS*2.0),normalize(dir));
    continue;
  }
  let obj=primitive(u32(hit.ix),hit.dyn);
  let inLightList=obj.a.w==0.&&obj.d.z>2.;
  // Area strips are sampled by direct(); monitors are outside that list.
  if(vertices==0u){accum.emission+=T*S.emission;}
  else if(specular||!inLightList){accum.indirect+=T*S.emission;}
  let rad=direct(p,N,-r.v,S);
  if(vertices==0u){accum.direct+=T*rad;}else{accum.indirect+=T*rad;}
  let fs=fresnel(mix(vec3f(.039),S.albedo,S.metal),max(dot(N,-r.v),0.));
  let prob=clamp(max(max(fs.x,fs.y),fs.z)*.7+.04,.065,.92);
  var dir=vec3f(0.,1.,0.);
  if(rand()<prob) {
   let mirror=reflect(r.v,N);
   dir=normalize(mix(mirror,hemisphere(mirror),S.rough*S.rough*.87));
   if(dot(dir,N)<.001){dir=mirror;}
   T*=fs/prob;specular=S.rough<.135;
  } else {
   dir=hemisphere(N);T*=S.albedo*(1.-fs)*(1.-S.metal)/(1.-prob);specular=false;
  }
  r=ray(p+N*EPS*1.33,dir);vertices++;
  if(vertices>2u){
   let survive=clamp(max(max(T.r,T.g),T.b),.12,.94);
   if(rand()>survive){break;}T/=survive;
  }
 }
 return accum;
}
@compute @workgroup_size(8,8)
fn step(@builtin(global_invocation_id) gid:vec3u) {
 let W=u32(cam.screen.x);let H=u32(cam.screen.y);
 if(gid.x>=W||gid.y>=H){return;}
 let i=gid.y*W+gid.x;
 let sample=u32(cam.screen.z);let layerId=u32(cam.screen.w);
 rng=i*2654435761u+(sample+u32(cam.tuning.y))*3812015801u+1723u;
 let q=(vec2f(gid.xy)+vec2f(rand(),rand()))/cam.screen.xy;
 let start=primary(vec2f(q.x,1.-q.y));
 let guide=first(start,65.);
 let normal=select(guide.n,-guide.n,dot(guide.n,start.v)>0.);
 geometry[i]=vec4f(normal,guide.t);
 let T=trace(start);
 var v=T.direct+T.indirect+T.emission;
 if(layerId==1u){v=T.direct;}
 if(layerId==2u){v=T.indirect;}
 if(layerId==3u){v=T.emission;}
 v=clamp(v,vec3f(0.),vec3f(32.));
 if(sample>0u){v=mix(radiance[i].rgb,v,1./f32(sample+1u));}
 radiance[i]=vec4f(v,1.);
}
struct Full { @builtin(position) p:vec4f, @location(0) uv:vec2f };
@vertex fn triangle(@builtin(vertex_index) i:u32)->Full {
 let x=f32((i<<1u)&2u);let y=f32(i&2u);
 return Full(vec4f(x*2.-1.,1.-y*2.,0.,1.),vec2f(x,y));
}
fn pixel(i:vec2i)->u32 {
 let s=vec2i(cam.screen.xy);
 let p=clamp(i,vec2i(0),s-1);
 return u32(p.x+p.y*s.x);
}
fn lookupDensity(x:vec3f)->f32 {
 let q=(x-cam.fieldOrigin.xyz)/cam.fieldStep.xyz;
 let dim=vec3i(cam.volume.yzw);
 let idx=vec3i(floor(q));
 if(any(idx<vec3i(0))||any(idx>=dim-1)){return 0.;}
 let s=fract(q);let w=u32((idx.z*dim.y+idx.y)*dim.x+idx.x);
 let row=u32(dim.x);let slice=u32(dim.x*dim.y);
 let lo=mix(mix(field[w],field[w+1u],s.x),mix(field[w+row],field[w+row+1u],s.x),s.y);
 let hi=mix(mix(field[w+slice],field[w+slice+1u],s.x),mix(field[w+slice+row],field[w+slice+row+1u],s.x),s.y);
 return mix(lo,hi,s.z);
}
fn plume(r:Ray,depth:f32,col:vec3f)->vec3f {
 if(cam.volume.x<.5){return col;}
 // Restrict primary-ray integration to the occupied height range. Scent is
 // volume extinction + local scatter; it is not a geometry or lighting stamp.
 let inT=(cam.fieldOrigin.y+cam.fieldStep.y*(cam.volume.z-1.)-r.p.y)/r.v.y;let outT=(cam.fieldOrigin.y-r.p.y)/r.v.y;
 let tMax=min(depth,outT);let start=max(0.,inT);
 if(start>=tMax){return col;}
 let dt=(tMax-start)/14.;var T=1.;var fog=vec3f(0.);
 for(var k=0;k<14;k++){
   let p=r.p+(start+(f32(k)+.5)*dt)*r.v;
   let grain=.88+.12*sin(p.x*37.+sin(p.z*16.)+p.y*12.);
   let den=lookupDensity(p)*grain;
   let ext=exp(-den*dt*.93);
   let green=(.63+.37*clamp(p.y*.8,0.,1.))*vec3f(.27,1.04,.10);
   fog+=T*green*(1.-ext);T*=ext;
 }
 return col*T+fog;
}
fn aces(x:vec3f)->vec3f {
 return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),vec3f(0.),vec3f(1.));
}
@fragment fn present(v:Full)->@location(0) vec4f {
 let dims=cam.screen.xy;
 let at=v.uv*dims-.5;
 let center=vec2i(floor(at+.5));
 let g=geometry[pixel(center)];
 let count=cam.screen.z+1.;
 let scale=select(1,2,count<5.);
 var sum=vec3f(0.);var weights=0.;
 for(var j=-1;j<=1;j++){
  for(var i=-1;i<=1;i++){
   let off=vec2i(i,j)*scale;
   let q=pixel(center+off);let m=geometry[q];
   let z=pow(max(0.,dot(m.xyz,g.xyz)),10.)*exp(-abs(m.w-g.w)*4.);
   let sky=select(z,1.,g.w>64.9&&m.w>64.9);
   let a=select((.36+.64*select(0.,1.,i==0||j==0))*sky*max(.065,1.-count*.017),1.,i==0&&j==0);
   sum+=radiance[q].rgb*a;weights+=a;
  }
 }
 let c=plume(primary(vec2f(v.uv.x,1.-v.uv.y)),g.w,sum/max(weights,.00001));
 let rgb=pow(aces(c*cam.tuning.x),vec3f(.454545));
 let q=v.uv-.5;
 return vec4f(rgb*(1.-.21*dot(q,q)),1.);
}
`;
