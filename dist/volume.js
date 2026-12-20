// Play-space finite-volume tracer for a fictional office. All rates in game units.
// This is conservative passive transport on a prescribed 3D velocity field,
// not CFD or a model of health effects.
import {airGrid} from './stench.js';
import {deviceAir} from './shift.js';
import {crossing} from './rooms.js';
const {W,H,CELL,X0,Z0}=airGrid;
const L=8,DY=.35,F=W*H,N=F*L,DT=.1;
const clip=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const volumeIndex=(i,k)=>i+k*F;
const planeIndex=(x,z)=>Math.floor((z-Z0)/CELL)*W+Math.floor((x-X0)/CELL);
const center=i=>[X0+(i%W+.5)*CELL, (Math.floor(i/F)+.5)*DY, Z0+(Math.floor(i/W)%H+.5)*CELL];
const ceil=2.8,nose=1.2,sourceY=.85;
const diffusion=k=>k===1?.27:.13;
const faceScale=[CELL,DY,CELL];
const warmRise=.10/DY;
// Reversible slow pockets in porous game surfaces; units are per game second.
const sorption=Object.freeze({
 carpet:[.050,.012],fabric:[.072,.011],wood:[.031,.017],stone:[.012,.022],
 glass:[0,0],metal:[0,0]
});
const wakeTime=.56, wakeMax=1.02, wakeGain=.79, CFL=.84;
export const CELL_M3=CELL*CELL*DY;
function band(c){
  if(Number.isFinite(c.height))return [0,c.height];
  if(Math.min(c.w,c.d)<.25)return [0,c.cover?1.58:2.15];
  if(c.d<.85&&c.w>1.3)return [.56,1.00]; // desk tops leave a path underneath
  if(c.w<.5&&c.d<.5)return [0,.48];
  return [0,1.03];
}
export class RoomVolume{
 constructor(world,flow,surface,settings){
  this.flow=flow;this.surface=surface;this.settings=settings;this.open=false;this.devices=[];this.airDirty=false;
  this.annex=world.id==='studio';this.room=world.room;this.aperture=world.room?.door;
  this.inlet=world.air?.supply||{x:-6.8,z:.05};
  this.outlet=world.air?.exhaust||{x:8.9,z:.12};
  this.mass=new Float64Array(N);this.delta=new Float64Array(N);this.warm=new Float64Array(N);this.warmDelta=new Float64Array(N);this.sources=[];
  this.pending=new Float64Array(N);this.touched=[];this.pendingDose=0;this.stencilCache=null;
  this.previousMass=new Float64Array(N);this.pore=new Float64Array(F);this.returned=0;
  this.movers=[];this.wake=new Float32Array(N*3);this.wakeTarget=new Float32Array(N*3);
  this.outBase=new Float32Array(N);this.outWake=new Float32Array(N);this.wakeScale=0;this.wakePeak=0;
  this.acc=0;this.time=0;this.emitted=0;this.cleared=0;this.cleaned=0;this.markerCache=null;
  this.solids=(world.colliders||[]).map(c=>({...c,span:band(c)}));
  this.cells=Array.from({length:N},(_,i)=>center(i));
  this.free=Uint8Array.from(this.cells,([x,y,z])=>+!this.inside(x,y,z));
  const freeCells=this.free.reduce((n,f)=>n+f,0);
  const r=this.room;
  const overlap=(x,lo,hi)=>Math.max(0,Math.min(hi,x+CELL*.5)-Math.max(lo,x-CELL*.5));
  const enclosedFree=r?this.cells.reduce((n,[x,y,z],i)=>n+(this.free[i]?overlap(x,r.x0,r.x1)*overlap(z,r.z0,r.z1)*DY:0),0):0;
  this.capacity=Object.freeze({gross:N*CELL_M3,free:freeCells*CELL_M3,
    enclosedGross:this.room?.metres??0,enclosedFree});
  const a=[],b=[],axis=[];
  for(let i=0;i<N;i++)if(this.free[i]){
    for(const [k,j] of [[0,i%W<W-1?i+1:-1],[1,i+F<N?i+F:-1],[2,Math.floor(i/W)%H<H-1?i+W:-1]]){
      if(j<0||!this.free[j]||this.blocked(this.cells[i],this.cells[j]))continue;
      a.push(i);b.push(j);axis.push(k);
    }
  }
  this.a=Uint32Array.from(a);this.b=Uint32Array.from(b);this.axis=Uint8Array.from(axis);
  this.gate=Uint8Array.from(a,(i,e)=>+Boolean(this.aperture&&crossing(this.cells[i],this.cells[b[e]],this.aperture)));
  this.rate=new Float32Array(a.length);this.wakeRate=new Float32Array(a.length);this.loss=new Float32Array(N);this.scrub=new Float32Array(N);this.axisCount=[0,0,0];
  for(const k of axis)this.axisCount[k]++;
  // Link every material cell to one adjacent free air control volume, never
  // to distant air. A pane or desk marker may be centered inside its mesh.
  this.receivers=Int32Array.from(surface.cells,c=>{
    const iy=clip(Math.floor((c.y+.18)/DY),0,L-1), src=volumeIndex(c.id,iy);
    if(this.free[src])return src;
    let target=-1,best=Infinity;
    for(const j of [src+F,src-F,src%W<W-1?src+1:-1,src%W>0?src-1:-1,Math.floor(src/W)%H<H-1?src+W:-1,Math.floor(src/W)%H>0?src-W:-1]){
      if(j<0||j>=N||!this.free[j])continue;
      const [x,y,z]=this.cells[j],d=(x-c.x)**2+(z-c.z)**2+.9*(y-c.y)**2;
      if(d<best){best=d;target=j;}
    }
    return target;
  });
  this.filmEdges=[];
  for(const c of surface.cells)for(const j of [c.id%W<W-1?c.id+1:-1,c.id+W<F?c.id+W:-1]){
    const d=surface.cells[j],i=this.receivers[c.id],k=this.receivers[j];
    if(d&&d.material===c.material&&i>=0&&k>=0&&!this.blocked(this.cells[i],this.cells[k]))
      this.filmEdges.push([c.id,j,c.profile.spread]);
  }
  this.rebuild(false);
 }
 inside(x,y,z){return this.solids.some(c=>y>c.span[0]&&y<c.span[1]&&Math.abs(x-c.x)<c.w/2&&Math.abs(z-c.z)<c.d/2);}
 blocked(a,b){
   if(this.door&&!this.door.open&&crossing(a,b,this.door))return true;
   return this.solids.some(c=>{
     let lo=.00001,hi=.99999;
     for(const [d,low,high] of [[0,c.x-c.w/2,c.x+c.w/2],[1,c.span[0],c.span[1]],[2,c.z-c.d/2,c.z+c.d/2]]){
       const v=b[d]-a[d];
       if(Math.abs(v)<1e-8){if(a[d]<low||a[d]>high)return false;continue;}
       let l=(low-a[d])/v,h=(high-a[d])/v;if(l>h)[l,h]=[h,l];
       lo=Math.max(lo,l);hi=Math.min(hi,h);if(lo>hi)return false;
     }
     return true;
   });
 }
 inRoom(x,z){
   const r=this.room;
   return !!r&&x>r.x0&&x<r.x1&&z>r.z0&&z<r.z1;
 }
 velocity(x,y,z,open){
   let [fx,fz]=this.flow(x,z);
   const room=this.room;
   if(this.inRoom(x,z)){
    // A small room is not the main supply jet at lower gain. Use a
    // recirculating horizontal current tangent to its walls, derived
    // from sin(pi*u)*sin(pi*v); the actual door faces still gate exchange.
    const rw=room.x1-room.x0, rd=room.z1-room.z0;
    const u=Math.PI*(x-room.x0)/rw,v=Math.PI*(z-room.z0)/rd;
    const speed=.21*(.62+.38*y/ceil),extent=Math.min(rw,rd);
    return [speed*extent/rd*Math.sin(u)*Math.cos(v),
      -speed*extent/rw*Math.cos(u)*Math.sin(v),.039*Math.sin(Math.PI*y/ceil)*Math.cos(v)];
   }

   const inlet=Math.exp(-((x-this.inlet.x)**2+(z-this.inlet.z)**2)/2.25);
   const returnFlow=open?0:Math.exp(-((x-this.outlet.x)**2+(z-this.outlet.z)**2)/4.0);
   const middle=Math.sin(z*.7);
   return [fx*(.61+.26*y/ceil)+inlet*.14,fz*(.62+.35*y/ceil)+.064*middle,
     .11+.075*Math.sin(x*.25+z*.12)-inlet*(.15+.45*y/ceil)+returnFlow*(this.annex?.23+.58*y/ceil:.16+.49*y/ceil)];
 }
 rebuild(open){
   this.open=open;
   this.airDirty=false;
   const running=this.devices.filter(d=>d.on&&!d.carried);
   const clear=(a,b)=>!this.blocked(a,b);
   const vel=this.cells.map(([x,y,z],i)=>{
    const v=this.velocity(x,y,z,open);
    if(running.length&&this.free[i]){
     const [a,b,c,k]=deviceAir(running,x,y,z,clear);v[0]+=a;v[1]+=b;v[2]+=c;this.scrub[i]=k;
    }else this.scrub[i]=0;
    return v;
   });
   this.outBase.fill(0);
   for(let i=0;i<this.a.length;i++){
      const k=this.axis[i],at=k===1?2:k===2?1:0;
      const a=this.a[i],b=this.b[i];
      this.rate[i]=(vel[a][at]+vel[b][at])*.5/faceScale[k];
      const v=this.rate[i],d=diffusion(k);
      this.outBase[a]+=DT*(d+Math.max(0,v+(k===1?warmRise:0)));
      this.outBase[b]+=DT*(d+Math.max(0,-v));
   }
   for(let i=0;i<N;i++){
      const [x,y,z]=this.cells[i];
      const r2=(x-this.outlet.x)**2+(z-this.outlet.z)**2;
      this.loss[i]=.019+(!open?(this.annex?1.12:.90)*Math.exp(-r2/(this.annex?3.8:3.15))*clip((y-1.25)/1.28,0,1)**2:0);
   }
 }
 setMovers(movers=[]){
   // Input is actual bounded collision-resolved motion, not desired movement.
   this.movers=[];
   for(const m of movers){
     if(this.movers.length===24)break;
     if(!m||![m.x,m.z,m.vx,m.vz].every(Number.isFinite))continue;
     const speed=Math.hypot(m.vx,m.vz);
     if(speed<.055)continue;
     const rx=m.vx/speed, rz=m.vz/speed;
     this.movers.push({x:m.x,z:m.z,rx,rz,speed:Math.min(4.5,speed)});
   }
 }
 updateWake(){
   this.wakeScale=0;
   if(!this.movers.length&&this.wakePeak<1e-4)return;
   const ww=this.wake,target=this.wakeTarget,retention=Math.exp(-DT/wakeTime);
   target.fill(0);
   for(const m of this.movers){
     const u0=clip(Math.floor((m.x-X0-2.5)/CELL),0,W-1),u1=clip(Math.floor((m.x-X0+2.5)/CELL),0,W-1);
     const v0=clip(Math.floor((m.z-Z0-2.5)/CELL),0,H-1),v1=clip(Math.floor((m.z-Z0+2.5)/CELL),0,H-1);
     const origin=[m.x,.96,m.z];
     for(let k=0;k<L;k++)for(let v=v0;v<=v1;v++)for(let u=u0;u<=u1;u++){
       const i=k*F+v*W+u;
       if(!this.free[i])continue;
       const c=this.cells[i],[x,y,z]=c,dx=x-m.x,dz=z-m.z;
       const ahead=dx*m.rx+dz*m.rz,side=dz*m.rx-dx*m.rz;
       if(ahead>1.15||ahead<-2.35||Math.abs(side)>1.35)continue;
       const r2=(ahead+.52)**2/.96+side*side/.43+(y-.99)**2/.55;
       if(r2>3.8||this.blocked(origin,c))continue;
       const w=m.speed*wakeGain*Math.exp(-r2);
       // Push along travel and curl sideways behind the mover.
       const cross=w*.49*clip(-ahead/.9)*Math.sin(side*2.8);
       const b=i*3;
       target[b]+=m.rx*w-m.rz*cross;
       target[b+1]+=m.rz*w+m.rx*cross;
       target[b+2]+=w*.16*(.37-y/ceil);
     }
   }
   let peak=0;
   for(let i=0;i<ww.length;i+=3){
     const x=ww[i]*retention+target[i]*(1-retention),z=ww[i+1]*retention+target[i+1]*(1-retention);
     const m=Math.hypot(x,z),s=Math.min(1,wakeMax/Math.max(1e-6,m));
     ww[i]=x*s;ww[i+1]=z*s;ww[i+2]=clip(ww[i+2]*retention+target[i+2]*(1-retention),-.10,.10);
     peak=Math.max(peak,m*s,Math.abs(ww[i+2]));
   }
   this.wakePeak=peak;
   this.outWake.fill(0);
   for(let e=0;e<this.a.length;e++){
     const i=this.a[e],j=this.b[e],k=this.axis[e], at=k===1?2:k===2?1:0;
     const v=(ww[i*3+at]+ww[j*3+at])*.5/faceScale[k];
     this.wakeRate[e]=v;
     if(v>0)this.outWake[i]+=DT*v;else this.outWake[j]-=DT*v;
   }
   // Positivity guard: bound additional outgoing fractions with the
   // same symmetric signed flux at each face. No limit can create mass.
   let s=1;
   for(let i=0;i<N;i++)if(this.outWake[i]>0)
     s=Math.min(s,Math.max(0,CFL-this.outBase[i])/this.outWake[i]);
   this.wakeScale=s;
 }
 sourceStencil(x,z){
   const i=planeIndex(x,z);
   if(i<0||i>=F)return false;
   const s=[],weights=[];
   const u=i%W,v=i/W|0;
   let total=0;
   for(let k=1;k<=3;k++)for(let rz=Math.max(0,v-1);rz<=Math.min(H-1,v+1);rz++)for(let rx=Math.max(0,u-1);rx<=Math.min(W-1,u+1);rx++){
     const j=volumeIndex(rz*W+rx,k);
     if(!this.free[j]||this.blocked([x,sourceY,z],this.cells[j]))continue;
     const [cx,cy,cz]=this.cells[j],r2=(cx-x)**2/.46+(cy-sourceY)**2/.082+(cz-z)**2/.46;
     const w=Math.exp(-r2);total+=w;s.push(j);weights.push(w);
   }
   return total<EPSILON?null:{s,w:weights.map(w=>w/total)};
 }
 sourceTag(id){
   if(!Number.isSafeInteger(id)||id<1)return null;
   const tags=this.tags??=new Map();
   if(tags.has(id))return tags.get(id);
   if(tags.size>=18)return null; // untagged mass cannot earn a combo; never substitute a new identity
   const n=this.surface.cells.length;
   const t={id,m:new Float64Array(N),d:new Float64Array(N),f:new Float64Array(n),fd:new Float64Array(n),p:new Float64Array(n),pending:new Map()};
   tags.set(id,t);return t;
 }
 release(x,z,strength=1,duration=.55,id){
   if(this.sources.length>=18)return false;
   const packet=this.sourceStencil(x,z);
   if(!packet)return false;
   this.sources.push({duration,remaining:duration,dose:7.3*strength,tag:this.sourceTag(id),...packet});
   return true;
 }
 emit(x,z,dose,id){
   // The live control writes amount directly into a shared source ledger for
   // the next fixed solver tick. No per-input pulse objects or timers.
   if(!(dose>0)||!Number.isFinite(dose))return false;
   let packet=this.stencilCache;
   if(!packet||Math.abs(packet.x-x)+Math.abs(packet.z-z)>.075){
     const stencil=this.sourceStencil(x,z);
     if(!stencil)return false;
     this.stencilCache=packet={...stencil,x,z};
   }
   const P=this.pending,tag=this.sourceTag(id);
   for(let j=0;j<packet.s.length;j++){
     const i=packet.s[j];
     if(!P[i])this.touched.push(i);
     const q=dose*packet.w[j];P[i]+=q;
     if(tag)tag.pending.set(i,(tag.pending.get(i)??0)+q);
   }
   this.pendingDose+=dose;
   return true;
 }
 advance(dt,open=false){
   this.acc+=Math.min(.2,Math.max(0,dt));
   if(this.open!==open||this.airDirty)this.rebuild(open);
   while(this.acc+1e-9>=DT){
     this.acc-=DT;this.time+=DT;
     this.step();
   }
 }
 step(){
   this.updateWake();
   if(!this.sources.length&&this.emitted<1e-12&&this.pendingDose<=0)return;
   const M=this.mass,D=this.delta,T=this.warm,TD=this.warmDelta,A=this.a,B=this.b;
   this.markerCache=null;this.previousMass.set(M);
   for(const j of this.touched){const q=this.pending[j];M[j]+=q;T[j]+=q;this.pending[j]=0;}
   const tags=this.tags?[...this.tags.values()]:[];
   for(const t of tags){for(const [i,q] of t.pending)t.m[i]+=q;t.pending.clear();t.d.fill(0);}
   this.emitted+=this.pendingDose;this.pendingDose=0;this.touched.length=0;
   for(const s of this.sources){
     const n=Math.min(DT,s.remaining),dose=s.dose*n/s.duration;
     for(let j=0;j<s.s.length;j++){const q=dose*s.w[j];M[s.s[j]]+=q;T[s.s[j]]+=q;if(s.tag)s.tag.m[s.s[j]]+=q;}
     s.remaining-=n;this.emitted+=dose;
   }
   this.sources=this.sources.filter(p=>p.remaining>1e-9);
   D.fill(0);TD.fill(0);
   for(let e=0;e<A.length;e++){
     if(this.door&&!this.door.open&&this.gate[e])continue;
     const i=A[e],j=B[e], p=M[i],q=M[j];
     if(p+q<1e-15)continue;
     const k=this.axis[e],dif=diffusion(k);
     // A second normalized passive tracer warms the release at birth and
     // cools while it spreads. Its local fraction drives a bounded upward drift.
     const ta=T[i],tb=T[j],ratio=(ta+tb)/Math.max(.025,p+q);
     const v=this.rate[e]+(k===1?warmRise*clip(ratio):0)+this.wakeScale*this.wakeRate[e];
     // Shared face, identical amount leaves the donor and enters its
     // neighbor. All fluxes sample M (the previous step) and accumulate in D.
     const net=DT*((v>0?p:q)*v+(p-q)*dif);
     D[i]-=net;D[j]+=net;
     const left=DT*(Math.max(0,v)+dif),right=DT*(Math.max(0,-v)+dif);
     for(const t of tags){
       const tagged=t.m[i]*left-t.m[j]*right;
       t.d[i]-=tagged;t.d[j]+=tagged;
     }
     const heat=DT*((v>0?ta:tb)*v+(ta-tb)*dif);TD[i]-=heat;TD[j]+=heat;
   }
   const settings=this.settings,rate=.019/Math.max(.25,settings.plumeLife*settings.airLife);
   let cleared=0;
   for(let i=0;i<N;i++){
     const prev=M[i]+D[i];
     const survive=Math.exp(-DT*(rate+(this.loss[i]-.019)*settings.exhaustGain+this.scrub[i]));
     const next=Math.max(0,prev)*survive;
     for(const t of tags)t.m[i]=Math.max(0,t.m[i]+t.d[i])*survive;
     M[i]=next;cleared+=prev-next;
     T[i]=Math.min(next,Math.max(0,T[i]+TD[i])*Math.exp(-DT*.49));
   }
   this.cleared+=cleared;
   this.exchange(tags);
   for(const t of tags){
     if(this.sources.some(p=>p.tag===t))continue;
     let total=0;
     for(const q of t.m)total+=q;
     for(const q of t.f)total+=q;
     for(const q of t.p)total+=q;
     if(total<1e-5)this.tags.delete(t.id);
   }
 }
 exchange(tags=[]){
   const F=this.surface.film,M=this.mass,st=this.settings,D=this.surface.delta;
   // The same old-film pair transfer used by Matter Lab's flow.js and by
   // the compatibility lane, now only between compatible receiver surfaces.
   D.fill(0);
   for(const t of tags)t.fd.fill(0);
   for(const [i,j,rate] of this.filmEdges){
     const a=F[i*4],b=F[j*4],q=a-b;
     if(Math.abs(q)<1e-10)continue;
     const amount=Math.sign(q)*Math.min(.154*(q>0?a:b),Math.abs(q)*DT*rate);
     D[i]-=amount;D[j]+=amount;
     const donor=amount>0?i:j,total=amount>0?a:b;
     for(const t of tags){
       const move=amount*t.f[donor]/total;
       t.fd[i]-=move;t.fd[j]+=move;
     }
   }
   for(const c of this.surface.cells){
     const i=c.id,j=this.receivers[i], k=i*4;
     if(j<0)continue;
     const prev=Math.max(0,F[k]+D[i]), air=M[j];
     const deep=this.pore[i];
     if(prev+air+deep<1e-12)continue;
     const p=c.profile,[inward,outward]=sorption[c.material]??[0,0];
     const uptake=Math.min(air,Math.max(0,p.capacity-prev),air*p.uptake*st.filmGain*DT*(1-clip(prev/p.capacity)));
     const loss=prev*(1-Math.exp(-DT*p.off/st.filmLife));
     const back=loss*p.air, cap=1.25*p.capacity;
     const soak=st.filmGain>0?Math.min(prev-loss,prev*inward*DT*Math.max(0,1-deep/cap)):0;
     const seep=deep*(1-Math.exp(-DT*outward/st.filmLife));
     this.pore[i]=deep+soak-seep;
     F[k]=prev+uptake-loss-soak+seep;
     F[k+1]=back/DT; this.returned+=back; // marker/display only; the exposure channel is M
     const [vx,vz]=this.flow(c.x,c.z);F[k+2]=vx;F[k+3]=vz;
     M[j]=air-uptake+back;
     for(const t of tags){
       const film=Math.max(0,t.f[i]+t.fd[i]),f=prev>0?film/prev:0,a=air>0?t.m[j]/air:0,d=deep>0?t.p[i]/deep:0;
       t.m[j]=Math.max(0,t.m[j]-a*uptake+f*back);
       t.f[i]=Math.max(0,film+a*uptake-f*(loss+soak)+d*seep);
       t.p[i]=Math.max(0,t.p[i]+f*soak-d*seep);
     }
     if(uptake>0)this.warm[j]*=1-uptake/air;
     this.cleared+=loss-back;
     if(F[k]>1e-6||F[k+1]>1e-6||this.pore[i]>1e-6)this.surface.active.add(i);else this.surface.active.delete(i);
   }
 }
 at(x,z,y=nose,contributors=null){
   const fx=(x-X0)/CELL-.5,fz=(z-Z0)/CELL-.5,fy=y/DY-.5;
   const ix=Math.floor(fx),iz=Math.floor(fz),iy=Math.floor(fy), p=fx-ix,r=fz-iz,q=fy-iy;
   let a=0;
   for(let v=0;v<2;v++)for(let u=0;u<2;u++)for(let k=0;k<2;k++){
     const U=ix+u,V=iz+v,K=iy+k;
     if(U<0||U>=W||V<0||V>=H||K<0||K>=L)continue;
     const j=volumeIndex(V*W+U,K);
     if(!this.free[j]||this.blocked([x,y,z],this.cells[j]))continue;
     const w=(u?p:1-p)*(v?r:1-r)*(k?q:1-q);
     a+=this.mass[j]*(u?p:1-p)*(v?r:1-r)*(k?q:1-q);
     if(contributors&&this.tags)for(const [id,t] of this.tags){
       const c=t.m[j]*w;
       if(c>0)contributors.set(id,(contributors.get(id)??0)+c);
     }
   }
   return a;
 }
 airAt(x,z,y=nose){
   const ix=clip(Math.floor((x-X0)/CELL),0,W-1),iz=clip(Math.floor((z-Z0)/CELL),0,H-1),
     k=clip(Math.floor(y/DY),0,L-1),i=volumeIndex(iz*W+ix,k);
   if(!this.free[i])return [0,0,0];
   const sum=[0,0,0],count=[0,0,0];
   for(let e=0;e<this.a.length;e++){
    const a=this.a[e],b=this.b[e];
    if(a!==i&&b!==i)continue;
    const d=this.axis[e],t=d===1?2:d===2?1:0;
    const ratio=(this.warm[a]+this.warm[b])/Math.max(.025,this.mass[a]+this.mass[b]);
    const v=this.door&&!this.door.open&&this.gate[e]?0:this.rate[e]+(d===1?warmRise*clip(ratio):0)+this.wakeScale*this.wakeRate[e];
    sum[t]+=v*faceScale[d];count[t]++;
   }
   return sum.map((a,j)=>a/Math.max(1,count[j]));
 }
 suppress(x,z,r,fan=false){
   const M=this.mass,F=this.surface.film;this.markerCache=null;
   let lost=0;
   for(let i=0;i<N;i++){
     if(M[i]<1e-8)continue;
     const [cx,cy,cz]=this.cells[i],d=Math.hypot(cx-x,cy-nose,cz-z);
     if(d>=r||this.blocked([x,nose,z],this.cells[i]))continue;
     const k=(1-d/r)*(fan?.49:.58),q=M[i]*k;M[i]-=q;this.warm[i]*=1-k;if(this.tags)for(const t of this.tags.values())t.m[i]*=1-k;lost+=q;
   }
   for(const i of this.surface.active){
     const c=this.surface.cells[i],d=Math.hypot(c.x-x,c.y-nose,c.z-z);
     if(d>=r||this.receivers[i]<0||this.blocked([x,nose,z],this.cells[this.receivers[i]]))continue;
     const j=i*4,q=F[j]*(1-d/r)*(fan?.04:c.profile.uptake>.16?.13:.34);
     const prev=F[j];F[j]-=q;if(prev>0&&this.tags)for(const t of this.tags.values())t.f[i]*=F[j]/prev;lost+=prev-F[j];
   }
   this.cleaned+=lost;
 }
 markers(limit=180,interpolate=true){
   // Interpolate displayed concentration between fixed solver samples.
   // Markers are visualization only; exposure and the ledger read mass.
   const t=interpolate?clip(this.acc/DT):1;
   if(this.markerCache?.t===t)return this.markerCache.result.slice(0,limit);
   const result=[],Wk=this.wake;
   for(let i=0;i<N;i++){
     const amount=this.previousMass[i]+(this.mass[i]-this.previousMass[i])*t;
     if(amount<.010)continue;
     const [x,y,z]=this.cells[i],k=i*3;
     result.push({id:i,x,y,z,amount,level:clip((amount/.62)**.70),
       wakeX:Wk[k],wakeY:Wk[k+2],wakeZ:Wk[k+1]});
   }
   result.sort((a,b)=>b.amount-a.amount||a.id-b.id);
   this.markerCache={t,result};return result.slice(0,limit);
 }
 stats(){
   let air=0,film=0,pore=0,active=0,weightedX=0,weightedY=0,weightedZ=0,min=0;
   for(let i=0;i<N;i++){
     const m=this.mass[i];air+=m;min=Math.min(min,m);
     if(m>.00001){active++;const [x,y,z]=this.cells[i];weightedX+=x*m;weightedY+=y*m;weightedZ+=z*m;}
   }
   for(let i=0;i<F;i++){film+=this.surface.film[i*4];pore+=this.pore[i];}
   return {cells:N,capacity:this.capacity,active,emitted:this.emitted,queued:this.pendingDose,air,film:film+pore,surfaceFilm:film,pore,returned:this.returned,cleared:this.cleared,cleaned:this.cleaned,
     balance:this.emitted-air-film-pore-this.cleared-this.cleaned,minimum:min,wakePeak:this.wakePeak,wakeScale:this.wakeScale,
     center:air>0?[weightedX/air,weightedY/air,weightedZ/air]:[0,0,0]};
 }
}
const EPSILON=1e-12;
