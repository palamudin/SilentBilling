export const hintKey='sbb.controls.v1';
export function readHints(storage){
 try{
  const p=JSON.parse(storage?.getItem(hintKey)||'{}');
  return {release:p?.release===true,boost:p?.boost===true};
 }catch{return {release:false,boost:false};}
}
export function learnHint(state,storage,key){
 if((key!=='release'&&key!=='boost')||state[key])return false;
 state[key]=true;
 try{storage?.setItem(hintKey,JSON.stringify(state));}catch{}
 return true;
}
function box(x,lo,hi,z,w,d){return Array.from({length:8},(_,i)=>[x+(i&1?1:-1)*w*.5,i&2?lo:hi,z+(i&4?1:-1)*d*.5]);}
export function outlineFor(sim,target){
 if(sim.phase!=='run'||!target)return null;
 if(target.kind==='door'){
  const d=sim.door, x=d.x,z=d.z+.045,a=d.w*.5;
  return {points:[[x-a,.07,z],[x+a,.07,z],[x+a,2.78,z],[x-a,2.78,z]],anchor:[x,2.88,z]};
 }
 if(target.kind==='device'){
  const d=sim.deviceNear();
  if(!d)return null;
  if(d.kind==='fan'){
   const h=d.heading*Math.PI/2,u=Math.cos(h),v=-Math.sin(h),points=box(d.x,.00,.09,d.z,.40,.40);
   for(let i=0;i<16;i++){
    const a=i*Math.PI/8;
    points.push([d.x+u*.213*Math.cos(a),.64+.213*Math.sin(a),d.z+v*.213*Math.cos(a)]);
   }
   return {points,anchor:[d.x,.99,d.z]};
  }
  return {points:box(d.x,.00,.77,d.z,.44,.40),anchor:[d.x,.88,d.z]};
 }
 if(target.kind==='damper'){
  const d=sim.air.vent;
  return {points:box(d.x,.025,.085,d.z,1.77,1.08),anchor:[d.x,.22,d.z]};
 }
 return null;
}
export function pickupNear(sim){
 if(sim.phase!=='run'||sim.stored)return null;
 let k=null,m=1.21;
 for(const p of sim.pickups){
  const d=Math.hypot(sim.p.x-p.x,sim.p.z-p.z);
  if(!p.gone&&d<m&&sim.line(sim.p.x,sim.p.z,p.x,p.z,false)){k=p;m=d;}
 }
 return k;
}
export function hull(points){
 const s=points.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 if(s.length<3)return s;
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const half=q=>{const r=[];for(const a of q){while(r.length>1&&cross(r.at(-2),r.at(-1),a)<=0)r.pop();r.push(a);}r.pop();return r;};
 return half(s).concat(half(s.reverse()));
}
