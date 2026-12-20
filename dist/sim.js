import {NOSE_INTERVAL,smellTolerance,noticeStep,senseAt,attributeExposure,dominantRelease} from './perception.js';
import {AIR_RANGE,lunchFor,makeAirKit} from './shift.js';
import {RoomVolume} from './volume.js';
import {SurfaceFilm,tuneStench} from './stench.js';
import {people,powerups,vent,supply,exhaust,exit,makeWorld} from './world.js';
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)), len=(x,z)=>Math.hypot(x,z), lerp=(a,b,t)=>a+(b-a)*t;
const dt0=1/50;
export const RELEASE=Object.freeze({pressurePerSec:27/.55,dosePerPressure:7.3/27,rechargePerSec:8.3});
const routes=[[-9.4,.62],[-5.5,.62],[-1.62,.62],[3.28,.62],[6.40,.62],[9.65,1.4],[10.70,2.75]];
const mob=p=>({...p,hx:p.x,hz:p.z,exposure:0,fear:0,mode:'desk',timer:0,toolT:0,seen:0,walk:0,dir:p.look,path:[],pt:0});
export class Office {
 constructor(world=makeWorld(),onCue=()=>{},stench={}){this.stench=tuneStench(stench);this.legacyNose=stench.nose==='baseline';this.lunch=lunchFor(stench.lunch);this.shiftSeed=stench.shiftSeed??0;this.stenchSolver=stench.solver==='legacy'?'legacy':'volume';this.c=world.colliders;this.geometry=world;this.people=world.people??people;this.pickupsSource=world.powerups??powerups;this.exit=world.exit??exit;this.air=world.air??{vent,supply,exhaust};this.spawn=world.spawn??{x:-9.83,z:3.10,dir:1.55};this.surfaceLine=(a,b,c,d)=>this.line(a,b,c,d,false);this.surfaceFlow=(x,z)=>this.airflow(x,z);this.onCue=onCue;this.reset();}
 reset(){this.t=0;this.p={...this.spawn,pressure:97,suspicion:0,walk:0};this.staff=this.people.map(mob);this.pickups=this.pickupsSource.map(x=>({...x,gone:false}));this.field=[];this.releaseHeld=false;this.releaseActive=false;this.releaseQuiet=false;this.releaseSpent=false;this.releaseState=null;this.releaseTap=false;this.door=this.geometry.room?{...this.geometry.room.door}:null;
 this.devices=makeAirKit(this.geometry.id?.startsWith('era-')?'north':this.geometry.id,this.shiftSeed,(...a)=>this.walkable(...a));this.carried=null;this.showAirUntil=0;
 const tuning=this.lunchStench();
 this.surface=new SurfaceFilm(this.geometry,this.people,Object.values(this.air),tuning);
 this.volume=this.stenchSolver==='volume'?new RoomVolume(this.geometry,this.surfaceFlow,this.surface,tuning):null;
 if(this.volume){this.volume.devices=this.devices;this.volume.door=this.door;}this.stored=null;this.quiet=0;this.hot=0;this.jam=0;this.ventOpen=false;this.ventCooldown=0;this.msg='';this.msgUntil=0;this.cool=0;this.departed=0;this.releaseId=0;this.comboPoints=0;this.bestCombo=0;this.combos=new Map();this.phase='intro';this.events=[];}
 lunchStench(){
   return {...this.stench,airLife:this.stench.airLife*this.lunch.air,filmLife:this.stench.filmLife*this.lunch.film,
     plumeLife:this.stench.plumeLife};
 }
 configureStench(settings={}){
   this.stench=tuneStench(settings,this.stench);
   this.surface.settings=this.lunchStench();
   if(this.volume)this.volume.settings=this.surface.settings;
   if(settings.solver==='legacy'||settings.solver==='volume')this.stenchSolver=settings.solver;
   for(const e of this.field)e.life=e.baseLife*this.stench.plumeLife;
   return this.stench;
 }
 setReleaseHeld(value,{cancel=false}={}){
   const held=Boolean(value)&&this.phase==='run';
   if(held===this.releaseHeld){
     if(cancel){this.releaseTap=false;this.releaseActive=false;}
     return this.releaseHeld;
   }
   if(held){
     this.releaseState=null;this.releaseSpent=false;this.releaseTap=false;
   }else{
     // Preserve one simulation quantum when a legitimate tap begins and
     // ends between fixed ticks. Blur/cancel must never generate a release.
     this.releaseTap=!cancel&&!this.releaseState&&!this.releaseSpent&&this.p.pressure>0;
     this.releaseState=null;this.releaseActive=false;this.releaseSpent=false;
   }
   return this.releaseHeld=held;
 }
 releaseStep(dt){
   const p=this.p,allowed=this.releaseHeld||this.releaseTap;
   this.releaseActive=false;this.releaseQuiet=false;
   if(!allowed){
     p.pressure=Math.min(100,p.pressure+this.lunch.recharge*dt);return;
   }
   this.releaseTap=false;
   if(this.releaseSpent||p.pressure<=1e-9){this.releaseSpent=true;return;}
   const amount=Math.min(p.pressure,dt*100/this.lunch.seconds);
   if(amount<=0)return;
   const first=!this.releaseState;
   if(first){
     this.releaseState={id:++this.releaseId,quiet:this.quiet>0,hot:this.hot>0,witnesses:new Set(),noticed:false};
     this.quiet-=Number(this.releaseState.quiet);this.hot-=Number(this.releaseState.hot);
   }
   const R=this.releaseState;
   p.pressure=Math.max(0,p.pressure-amount);
   if(p.pressure<=1e-9){p.pressure=0;this.releaseSpent=Boolean(this.releaseHeld);}
   this.releaseActive=true;this.releaseQuiet=R.quiet;
   const boost=(R.hot?1.55:1.0)*this.lunch.dose;
   if(this.volume)this.volume.emit(p.x,p.z,RELEASE.dosePerPressure*amount*boost,R.id);
   else{
     const a=this.t*10.48,life=(R.hot?12.3:9.1)*Math.sqrt(this.lunch.air);
     this.field.push({x:p.x,z:p.z,vx:Math.cos(a)*.45,vz:Math.sin(a)*.45,s:8*(amount/27)*boost,age:0,j:this.t*30,baseLife:life,life:life*this.stench.plumeLife});
   }
   let spotted=0,heard=0;
   for(const n of this.staff){
     if(n.mode==='out'||n.mode==='flee'||R.witnesses.has(n))continue;
     if(this.canSee(n,p.x,p.z,R.quiet?3.75:5.7)){
       spotted++;n.mode='check';n.timer=3.1;n.seen=1;R.witnesses.add(n);
     }else if(!R.quiet&&n.mode==='desk'&&len(n.x-p.x,n.z-p.z)<1.4){heard++;R.witnesses.add(n);}
   }
   if(spotted||heard){
     p.suspicion+=(R.noticed?0:20)+13*spotted+9*heard;R.noticed=true;
   }
   if(first)this.event('fart',spotted?'Someone saw that. Move!':R.quiet?'Silent release.':R.hot?'Lunch Special deployed.':'Cloud released. Keep moving.',p.x,{quiet:R.quiet});
   if(!this.releaseHeld)this.releaseState=null;
 }
 event(kind,message,x=0,options={}){this.events.push({kind,t:this.t,message,...options});this.onCue(kind,clamp(x/11,-.8,.8),options);if(message){this.msg=message;this.msgUntil=this.t+3.2;}}
 start(lunch=this.lunch.id,seed=this.shiftSeed){this.lunch=lunchFor(lunch);this.shiftSeed=seed;this.reset();this.phase='run';this.event('click','Use sightlines and the air-return lanes.');}
 doorNear(){const d=this.door;return d&&Math.abs(this.p.x-d.x)<d.w*.5+.65&&Math.abs(this.p.z-d.z)<1.26?d:null;}
 doorHits(x,z,r){const d=this.door;return Boolean(d&&!d.open&&Math.abs(x-d.x)<d.w*.5+r&&Math.abs(z-d.z)<d.d*.5+r);}
 toggleDoor(){
  const d=this.doorNear();if(!d||this.phase!=='run')return false;
  if(d.open&&[this.p,...this.staff.filter(n=>n.mode!=='out')].some(n=>Math.abs(n.x-d.x)<d.w*.5+.25&&Math.abs(n.z-d.z)<.34)){
   this.event('click','Step clear of the doorway first.');return false;
  }
  d.open=!d.open;if(this.volume)this.volume.airDirty=true;
  this.event('vent',d.open?'Door open. The room can exchange air.':'Door closed. The cloud stays inside much longer.',d.x);return true;
 }
 walkable(x,z,r=.24,ignoreDoor=false){return x>=-10.72&&x<=10.72&&z>=-6.89&&z<=6.89&&(ignoreDoor||!this.doorHits(x,z,r))&&!this.c.some(b=>Math.abs(x-b.x)<b.w/2+r&&Math.abs(z-b.z)<b.d/2+r);}
 line(ax,az,bx,bz,vision=true){
   const dx=bx-ax,dz=bz-az,tol=1e-9;
   return !this.c.some(c=>{
     if(vision&&!c.cover)return false;
     let lo=0,hi=1;
     for (const [o,d,l,h] of [[ax,dx,c.x-c.w*.5,c.x+c.w*.5],[az,dz,c.z-c.d*.5,c.z+c.d*.5]]){
       if(Math.abs(d)<tol){if(o<l||o>h)return false;continue;}
       let a=(l-o)/d,b=(h-o)/d;if(a>b)[a,b]=[b,a];
       lo=Math.max(lo,a);hi=Math.min(hi,b);if(lo>hi)return false;
     }
     return hi>.035&&lo<.965;
   });
 }
 action(which){
   const {vent}=this.air;
   if(this.phase!=='run')return false;
   const p=this.p;
   if(which==='interact')return this.interact();
   if(which==='door')return this.toggleDoor();
   if(['air-toggle','air-rotate','air-carry'].includes(which))return this.changeAir(which);
   if(which==='boost'){
     if(this.stored){
       const x=this.stored; this.stored=null;
       if(x.kind==='quiet')this.quiet+=2;
       else if(x.kind==='jam')this.jam=13;
       else{this.hot+=2;p.pressure=100;}
       this.event('powerup',x.hint,p.x);return true;
     }
     if(len(p.x-vent.x,p.z-vent.z)<1.62){
       return this.toggleDamper();
     }
     this.event('click','Collect a power-up or reach the green damper.');
     return false;
   }
   // Retained for deterministic comparison fixtures; production controls use hold.
   if(which!=='fart'||this.cool>0||this.releaseHeld)return false;
   if(p.pressure<27){this.event('click','Not enough pressure. Give it a second.');return false;}
   const quiet=this.quiet>0, hot=this.hot>0;
   this.quiet-=Number(quiet);this.hot-=Number(hot);
   p.pressure-=27;this.cool=1.08;
   if(this.volume)this.volume.release(p.x,p.z,(hot?1.55:1)*this.lunch.dose,.55*this.lunch.seconds/(100/RELEASE.pressurePerSec),++this.releaseId);
   else for(let i=0;i<8;i++){
     const a=i*2.39996;
     this.field.push({x:p.x+Math.cos(a)*.2,z:p.z+Math.sin(a)*.2,vx:Math.cos(a)*(.29+.06*i),vz:Math.sin(a)*(.29+.06*i),s:hot?1.55:1.0,age:0,j:i+this.t*30,baseLife:hot?12.3:9.1,life:(hot?12.3:9.1)*this.stench.plumeLife});
   }
   const spotted=this.staff.filter(n=>n.mode!=='out'&&n.mode!=='flee'&&this.canSee(n,p.x,p.z,quiet?3.75:5.7));
   const heard=quiet?0:this.staff.filter(n=>n.mode==='desk'&&len(n.x-p.x,n.z-p.z)<1.4).length;
   if(spotted.length||heard){
     p.suspicion+=20+13*spotted.length+9*heard;
     for(const n of spotted){ n.mode='check';n.timer=3.1;n.seen=1; }
   }
   this.event('fart',spotted.length?'Someone saw that. Move!':quiet?'Silent release.':hot?'Lunch Special deployed.':'Cloud released. Keep moving.',p.x,{quiet});
   return true;
 }
 scoreEvacuation(n){
   if(n.comboCounted||n.mode!=='out')return 0;
   n.comboCounted=true;
   const id=n.evacuatedBy;if(id==null)return 0;
   const count=(this.combos.get(id)??0)+1;
   this.combos.set(id,count);this.bestCombo=Math.max(this.bestCombo,count);
   const bonus=count===2?100:count===3?200:0;
   if(bonus){
     this.comboPoints+=bonus;
     this.event('combo',count===2?'DOUBLE EVACUATION +100':'TRIPLE EVACUATION +200',n.x,{releaseId:id,count,bonus,total:this.comboPoints});
   }
   return bonus;
 }
 toggleDamper(){
   if(this.ventCooldown>0)return false;
   this.ventOpen=!this.ventOpen;this.ventCooldown=.6;
   this.event('vent',this.ventOpen?'Air return rerouted to desks.':'Air return routed to exhaust.',this.p.x);return true;
 }
 interactionTarget(){
   const p=this.p,d=this.doorNear(),e=this.deviceNear(),{vent}=this.air;
   let best=null,near=Infinity;
   if(d){
    const gap=Math.max(0,Math.abs(p.x-d.x)-d.w*.5);
    near=len(gap,p.z-d.z);
    best={kind:'door',label:d.open?'Close door':'Open door'};
   }
   if(e&&len(p.x-e.x,p.z-e.z)<near){
    near=len(p.x-e.x,p.z-e.z);best={kind:'device',label:e.label+(e.on?' off':' on')};
   }
   const v=len(p.x-vent.x,p.z-vent.z);
   if(v<1.62&&v<near&&this.line(p.x,p.z,vent.x,vent.z,false))best={kind:'damper',label:'Toggle damper'};
   return best;
 }
 interact(){
   if(this.phase!=='run')return false;
   const target=this.interactionTarget();
   if(target?.kind==='door')return this.toggleDoor();
   if(target?.kind==='device')return this.changeAir('air-toggle');
   if(target?.kind==='damper')return this.toggleDamper();
   this.event('click','Get closer to a door or switch.');return false;
 }
 deviceNear(kind=null){
   let best=null,dist=AIR_RANGE;
   for(const d of this.devices){
    if(d.carried||(kind&&d.kind!==kind))continue;
    const r=len(this.p.x-d.x,this.p.z-d.z);
    if(r<dist&&this.line(this.p.x,this.p.z,d.x,d.z,false)){best=d;dist=r;}
   }
   return best;
 }
 changeAir(which){
   const p=this.p;
   const d=(which==='air-carry'&&this.carried)||this.deviceNear(which==='air-toggle'?null:'fan');
   if(!d){this.event('click','Get closer to an air device.');return false;}
   let message='';
   if(which==='air-carry'){
    if(d.carried){
     const positions=[[1.0,0],[-1,0],[0,.85],[0,-.85]].map(([a,b])=>[p.x+a*Math.sin(p.dir)+b*Math.cos(p.dir),p.z+a*Math.cos(p.dir)-b*Math.sin(p.dir)]);
     const spot=positions.find(([x,z])=>this.walkable(x,z,.33)&&this.line(p.x,p.z,x,z,false)&&this.devices.every(o=>o===d||len(x-o.x,z-o.z)>.78));
     if(!spot){this.event('click','Need a clear spot for the fan.');return false;}
     [d.x,d.z]=spot;d.carried=false;this.carried=null;message='Fan placed. Switch it on or turn it.';
    }else{d.on=false;d.carried=true;this.carried=d;message='Fan picked up. G puts it down.';}
   }else if(which==='air-rotate'){
    d.heading=(d.heading+1)%4;message=d.on?'Fan aimed. Watch the new current.':'Fan turned. Switch it on to see the current.';
   }else{
    d.on=!d.on;
    message=d.label+(d.on?(d.kind==='filter'?' on. It draws in and clears the nearby cloud.':' on. It pushes the cloud without clearing it.'):' off.');
   }
   if(this.volume)this.volume.airDirty=true;
   this.showAirUntil=this.t+5;
   this.event('vent',message,p.x);return true;
 }
 canSee(n,x,z,range=5){const dx=x-n.x,dz=z-n.z,l=len(dx,dz);return l<range&&(l<.55||(Math.sin(n.dir)*dx+Math.cos(n.dir)*dz)>l*.50)&&this.line(n.x,n.z,x,z);}
 airflow(x,z){const {vent,supply,exhaust}=this.air;let k=Math.exp(-Math.pow(z/2.6,2)), vx=.21+.52*k, vz=Math.sin(x*.42)*.15;
   if(Math.abs(z-supply.z)<.75&&x<supply.x+1.5)vx+=.44;
   if(this.ventOpen&&Math.abs(z)<2.55&&x>-3.85&&x<8.2){ vx*=.48; vz+=Math.sin((x-vent.x)*1.03)*.94; }
   if(this.geometry.id==='studio')vz+=.18*Math.exp(-(((x+.9)/6)**2))*Math.cos((z-.35)*.45);
   if(x>exhaust.x-1.3&&!this.ventOpen){vx+=.44;vz-=z*.13;}
   return [vx,vz];
 }
 odor(x,z){
   if(this.volume)return this.volume.at(x,z)*2.65;
   let v=0;
   for(const e of this.field){
     let r=1.5+e.age*.086, d2=(x-e.x)**2+(z-e.z)**2;
     if(d2>=r*r||!this.line(e.x,e.z,x,z,false))continue;
     v+=e.s*(1-e.age/e.life)*Math.pow(1-d2/(r*r),1.45)*.175;
   }
   return v+this.surface.odor(x,z,this.surfaceLine);
 }
 plan(x,z){
   const {exit}=this;
   // Short 0.5 m grid BFS for evacuation, expanded obstacle margin; waypoints compressed by line of sight.
   const X=44,Z=28,of=(x,z)=>clamp(Math.floor((z+7)*2),0,Z-1)*X+clamp(Math.floor((x+11)*2),0,X-1), uv=i=>[(i%X)/2-10.75,Math.floor(i/X)/2-6.75];
   const start=of(x,z), end=of(exit.x-.3,exit.z), prev=new Int32Array(X*Z).fill(-1), queue=[start]; prev[start]=start;
   for(let head=0;head<queue.length&&prev[end]===-1;head++){
     let i=queue[head], [ax,az]=uv(i);
     for(const j of [i%X<X-1?i+1:-1,i%X>0?i-1:-1,i+X<X*Z?i+X:-1,i-X>=0?i-X:-1]){
       if(j<0||prev[j]>=0)continue;
       const [a,b]=uv(j);
       if(!this.walkable(a,b,.15,true)||!this.line(ax,az,a,b,false))continue;
       prev[j]=i;queue.push(j);
     }
   }
   if(prev[end]<0){
     let base=routes.reduce((a,b)=>len(x-a[0],z-a[1])<len(x-b[0],z-b[1])?a:b);
     return routes.slice(routes.indexOf(base));
   }
   const path=[];for(let i=end;i!==start;i=prev[i])path.push(uv(i));path.reverse();
   path.push([exit.x,exit.z]);return path;
 }
 advance(n,dx,dz,dt,r=.2){
   if(this.walkable(n.x+dx*dt,n.z,r))n.x+=dx*dt;
   if(this.walkable(n.x,n.z+dz*dt,r))n.z+=dz*dt;
 }
 tick(dt,input={x:0,z:0}){
   if(this.phase!=='run'||!Number.isFinite(dt)||dt<=0)return;
   dt=Math.min(dt,.05);this.t+=dt;this.cool=Math.max(0,this.cool-dt);this.ventCooldown=Math.max(0,this.ventCooldown-dt);this.jam=Math.max(0,this.jam-dt);
   const p=this.p,lenMove=len(input.x,input.z), px=p.x,pz=p.z,{exit}=this,{exhaust}=this.air;
   if(lenMove>.03){
      const dx=input.x/Math.max(1,lenMove),dz=input.z/Math.max(1,lenMove);
      p.dir=Math.atan2(dx,dz);const v=3.18;
      this.advance(p,dx*v,dz*v,dt);
   }
   const distance=len(p.x-px,p.z-pz);
   p.moving=distance>1e-5;p.walk+=distance*(2*Math.PI/2.0);
   this.releaseStep(dt);p.suspicion=Math.max(0,p.suspicion-4.1*dt);
   if(!this.stored)for(const item of this.pickups){
      if(item.gone||len(item.x-p.x,item.z-p.z)>.61)continue;
      item.gone=true;this.stored=item;this.event('powerup',item.name+' collected.',p.x);break;
   }
   for(const e of this.field){
     const [vx,vz]=this.airflow(e.x,e.z);
     const dx=(e.vx*Math.exp(-e.age*.29)+vx)*dt,dz=(e.vz*Math.exp(-e.age*.29)+vz)*dt;
     const ax=e.x+dx,bz=e.z+dz;
     if(ax>10.78||ax< -10.8||Math.abs(bz)>6.89)e.age+=dt*6;
     if(this.line(e.x,e.z,ax,e.z,false)&&this.walkable(ax,e.z,.012))e.x=ax;else e.vx*= -.38;
     if(this.line(e.x,e.z,e.x,bz,false)&&this.walkable(e.x,bz,.012))e.z=bz;else e.vz*= -.38;
     const mixing=clamp((len(vx,vz)-.25)/.65,0,1);
     const driftLoss=.68+.38*mixing*mixing*(3-2*mixing);
     // Closed return clears the air locally, rather than changing material lifetime.
     const draw=!this.ventOpen?clamp((e.x-(exhaust.x-1.25))/1.1,0,1)*clamp((2.5-Math.abs(e.z-exhaust.z))/.5,0,1):0;
     e.age+=dt*(driftLoss+1.3*this.stench.exhaustGain*draw);
   }
   this.field=this.field.filter(e=>e.age<e.life&&e.s>.025);
   if(this.volume){
     this.volume.setMovers([{x:p.x,z:p.z,vx:(p.x-px)/dt,vz:(p.z-pz)/dt},...this.staff.filter(n=>n.mode==='flee'&&n.motion).map(n=>n.motion)]);
     this.volume.advance(dt,this.ventOpen);
   }
   else this.surface.advance(dt,this.field,this.surfaceLine,this.surfaceFlow,this.ventOpen);
   for(const [j,n] of this.staff.entries()){
     if(n.mode==='out')continue;
     n.toolT=Math.max(0,n.toolT-dt);n.seen=Math.max(0,n.seen-dt);
     if(n.mode==='flee'){
       if(this.door&&!this.door.open&&Math.abs(n.x-this.door.x)<this.door.w*.5+.52&&Math.abs(n.z-this.door.z)<.77){
        this.door.open=true;if(this.volume)this.volume.airDirty=true;
       }
       let next=n.path[n.pt]||[exit.x,exit.z];
       let dx=next[0]-n.x,dz=next[1]-n.z,d=len(dx,dz);
       if(d<.27){n.pt++;next=n.path[n.pt]||[exit.x,exit.z];dx=next[0]-n.x;dz=next[1]-n.z;d=len(dx,dz);}
       if(len(exit.x-n.x,exit.z-n.z)<.48){n.mode='out';this.departed++;this.event('evacuate',n.name+' clocked out early.',n.x);this.scoreEvacuation(n);continue;}
       n.moving=false;n.motion=null;
       if(d>.01){const ox=n.x,oz=n.z;n.dir=Math.atan2(dx,dz);this.advance(n,dx*4.0/d,dz*4.0/d,dt,.13);
        const traveled=len(n.x-ox,n.z-oz);n.walk+=traveled*(2*Math.PI/2.0);n.moving=traveled>1e-5;
        n.motion={x:n.x,z:n.z,vx:(n.x-ox)/dt,vz:(n.z-oz)/dt};
        if(len(n.x-ox,n.z-oz)<.001){n.stuck=(n.stuck||0)+dt;if(n.stuck>.3){n.path=this.plan(n.x,n.z);n.pt=0;n.stuck=0;}}else n.stuck=0;
       }
       continue;
     }
     const jammed=this.jam>0;
     let o,threshold;
     if(this.legacyNose){
       o=this.odor(n.x,n.z);
       n.exposure=Math.max(0,n.exposure+(o*(jammed?1.10:n.tool==='mask'?.46:.91)-.067)*dt);
       threshold=n.tool==='mask'&&!jammed?1.13:.64;
     }else{
       if(this.t-(n.noseAt??-Infinity)>=NOSE_INTERVAL-1e-9){
         n.noseParts=this.volume?new Map():null;
         n.noseRaw=this.volume?senseAt(n,this.volume,n.noseParts):this.odor(n.x,n.z);
         n.noseAt=this.t;
       }
       const oldE=n.exposure,oldS=n.smellSignal??0;
       const s=noticeStep(n,n.noseRaw??0,dt,jammed);
       if(this.volume&&(n.noseParts?.size||n.tagFilter?.size||n.tagCredit?.size))
         attributeExposure(n,oldE,oldS,n.noseRaw??0,dt,jammed);
       o=s.filtered;threshold=smellTolerance(n,jammed);
     }
     if(o>(this.legacyNose?.22:.16)&&!jammed&&n.tool!=='mask'&&n.tool&&!n.toolT){
       const fan=n.tool==='fan';n.toolT=fan?3.8:4.6;
       this.event('spray',n.name+(fan?' turned on a desk fan.':' used odor spray.'),n.x);
       for(const e of this.field)if(len(e.x-n.x,e.z-n.z)<(fan?2.55:2.1)){e.s*=fan?.53:.42;if(fan)e.vx+=.8;}
       if(this.volume)this.volume.suppress(n.x,n.z,fan?2.55:2.1,fan);
       else this.surface.suppress(n.x,n.z,fan?2.55:2.1,fan,this.surfaceLine);
     }
     if(n.exposure>threshold){n.evacuatedBy=dominantRelease(n);n.mode='flee';n.path=this.plan(n.x,n.z);n.pt=0;this.event('evacuate',n.name+' is making for the exit.',n.x);continue;}
     if(n.mode==='check'){
       n.timer-=dt;n.dir=Math.atan2(p.x-n.x,p.z-n.z);
       if(this.canSee(n,p.x,p.z,5.2)&&n.seen>0)p.suspicion+=10*dt;
       if(n.timer<=0)n.mode='desk';
     }else{
       n.dir=n.look+Math.sin(this.t*.57+j*2.27)*.88;
     }
   }
   if(p.suspicion>=100){p.suspicion=100;this.phase='loss';this.setReleaseHeld(false,{cancel:true});this.event('caught','Someone filed an incident report.');}
   else if(this.departed>=this.staff.length){this.phase='win';this.setReleaseHeld(false,{cancel:true});this.event('win','The floor is clear.');}
 }
 stepFor(s,input){for(let t=0;t<s;t+=dt0)this.tick(dt0,input);}
}
