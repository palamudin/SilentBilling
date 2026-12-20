// One local campaign per browser. No user identity or server transfer.
import {saveCombo,restoreCombo} from './combo-save.js';
import {OFFICE_COUNT} from './building.js';
export const SAVE_KEY='silent-but-billable.campaign.v1';
export const TOTAL_FLOORS=OFFICE_COUNT;
const validIndex=n=>Number.isInteger(n)&&n>=0&&n<TOTAL_FLOORS;
const meals=new Set(['light','regular','heavy']);
const phases=new Set(['run','win','loss']);
const stages=new Set(['office','hallway']);
const num=(x,f=0)=>Number.isFinite(x)?x:f;
const count=(n,max=Number.MAX_SAFE_INTEGER)=>Math.min(max,Math.max(0,Math.floor(num(n))));
export const newCampaign=()=>({index:0,stage:'office',seed:0,score:0,cleared:0});
export const nextCampaign=(old,phase,attemptScore=0)=>{
 const s={...old};
 s.score=count(old.score)+count(attemptScore);
 if(phase==='loss')return {...s,stage:'hallway'};
 if(phase!=='win')return s;
 if(s.stage==='hallway')return {...s,stage:'office'};
 if(s.index===TOTAL_FLOORS-1)return {...newCampaign()};
 return {...s,index:s.index+1,cleared:Math.max(s.cleared,s.index+1)};
};
const simNums=['t','showAirUntil','quiet','hot','jam','ventCooldown','msgUntil','cool','departed'];
const volNums=['acc','time','emitted','cleared','cleaned','returned','pendingDose','wakePeak','wakeScale'];
const grids=['mass','previousMass','warm','pore','pending','wake','wakeRate'];
const copyNums=(src,keys)=>Object.fromEntries(keys.map(k=>[k,num(src[k])]));
const clone=x=>JSON.parse(JSON.stringify(x));
function pack(a){
 const bytes=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);
 let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(s);
}
function unpack(s,dest){
 if(typeof s!=='string'||s.length!==4*Math.ceil(dest.byteLength/3))throw Error('Grid size mismatch');
 const str=atob(s);if(str.length!==dest.byteLength)throw Error('Grid invalid');
 const bytes=new Uint8Array(dest.buffer,dest.byteOffset,dest.byteLength);
 for(let i=0;i<str.length;i++)bytes[i]=str.charCodeAt(i);
 if(dest.some(v=>!Number.isFinite(v)))throw Error('Grid non-finite');
}
export function captureCampaign(c,sim,view=0){
 if(!phases.has(sim.phase)||!sim.volume)return null;
 const v=sim.volume;
 return {
  version:1,index:c.index,stage:c.stage,seed:c.seed>>>0,
  score:count(c.score),cleared:Math.min(TOTAL_FLOORS,Math.max(c.cleared,c.index+(sim.phase==='win'&&c.stage==='office'?1:0))),
  lunch:sim.lunch.id,view,phase:sim.phase,layout:sim.geometry.id,
  sim:{...copyNums(sim,simNums),p:clone(sim.p),staff:clone(sim.staff),devices:clone(sim.devices),
   pickups:clone(sim.pickups),stored:sim.pickups.indexOf(sim.stored),carried:sim.devices.indexOf(sim.carried),
   doors:sim.door?.open??null,ventOpen:sim.ventOpen,msg:sim.msg,field:clone(sim.field),
   bonuses:saveCombo(sim),
  },
  air:{...copyNums(v,volNums),grids:Object.fromEntries(grids.map(k=>[k,pack(v[k])])),
   film:pack(sim.surface.film),active:[...sim.surface.active],touched:v.touched.slice(),sources:clone(v.sources.map(({tag,...source})=>source))},
 };
}
export function readCampaign(storage){
 try{
  const raw=storage?.getItem(SAVE_KEY);
  if(!raw||raw.length>2300000)return null;
  const r=JSON.parse(raw);
  if(r?.version!==1||!validIndex(r.index)||!stages.has(r.stage)||!phases.has(r.phase)||!meals.has(r.lunch)
     ||!Number.isInteger(r.seed)||!r.sim||!r.air||!r.air.grids)return null;
  return {...r,seed:r.seed>>>0,cleared:count(r.cleared,TOTAL_FLOORS),score:count(r.score),view:count(r.view,2)};
 }catch{return null;}
}
export function writeCampaign(storage,c,sim,view){
 try{
  if(!storage)return false;
  const snap=captureCampaign(c,sim,view);if(!snap)return false;
  const raw=JSON.stringify(snap);if(raw.length>2300000)return false;
  storage.setItem(SAVE_KEY,raw);return true;
 }catch{return false;}
}
const point=p=>p&&Number.isFinite(p.x)&&Math.abs(p.x)<12&&Number.isFinite(p.z)&&Math.abs(p.z)<8;
export function restoreCampaign(sim,snap){
 const a=snap?.sim,b=snap?.air;
 if(!a||!b||snap.layout!==sim.geometry.id||!point(a.p)||!(a.p.pressure>=0&&a.p.pressure<=100)
   ||a.staff?.length!==sim.staff.length||!a.staff.every((n,i)=>point(n)&&n.name===sim.staff[i].name&&Array.isArray(n.path)&&n.path.length<1500)
   ||a.devices?.length!==sim.devices.length||!a.devices.every(point)||a.pickups?.length!==sim.pickups.length||!a.pickups.every(point)
   ||!Array.isArray(a.field)||a.field.length>300)throw Error('Save does not match this floor');
 const v=sim.volume;
 for(const k of grids)unpack(b.grids[k],v[k]);
 unpack(b.film,sim.surface.film);
 for(const k of simNums)sim[k]=num(a[k]);
 for(const k of volNums)v[k]=num(b[k]);
 sim.p=a.p;sim.staff=a.staff;sim.devices=a.devices;sim.pickups=a.pickups;
 sim.stored=sim.pickups[a.stored]??null;sim.carried=sim.devices[a.carried]??null;
 sim.msg=typeof a.msg==='string'?a.msg.slice(0,200):'';sim.field=a.field;
 sim.ventOpen=Boolean(a.ventOpen);
 if(sim.door&&typeof a.doors==='boolean')sim.door.open=a.doors;
 v.devices=sim.devices;v.door=sim.door;
 v.touched=b.touched.filter(i=>Number.isInteger(i)&&i>=0&&i<v.mass.length);
 v.sources=b.sources.slice(0,18);
 sim.surface.active=new Set(b.active.filter(i=>Number.isInteger(i)&&i>=0&&i<sim.surface.film.length/4));
 v.rebuild(sim.ventOpen);
 if(a.bonuses)restoreCombo(sim,a.bonuses);
 sim.releaseHeld=false;sim.releaseTap=false;sim.releaseActive=false;sim.releaseState=null;
 sim.phase=snap.phase;
}
