// Relative fictitious tracer tuned for play. Do not interpret these as
// physical concentrations or human thresholds. Odor does not identify a source.
export const NOSE_INTERVAL=.10;
export const smellTolerance=(n,jammed)=>n.tool==='mask'&&!jammed?.82:.64;
export function noticeStep(n,raw,dt,jammed=false){
 const signal=Math.max(0,raw)*(jammed?1.05:n.tool==='mask'?.66:1);
 const old=n.smellSignal??0;
 const filtered=old+(signal-old)*(1-Math.exp(-dt/(signal>old?.18:.76)));
 const detected=filtered>=.041;
 const previous=n.pulsePresent??false;
 const pulse=previous?signal>.030:signal>=.052;
 const first=pulse&&!previous;
 const whiffs=(n.whiffs??0)*Math.exp(-dt/.95)+(first?1:0);
 n.pulsePresent=pulse;n.smellSignal=filtered;n.smellPresent=detected;n.whiffs=whiffs;
 n.whiffT=Math.max(0,(n.whiffT??0)-dt);
 if(detected)n.whiffT=1.15;
 const up=Math.max(0,filtered-.046)*1.72;
 const duty=detected?Math.min(.09,Math.max(0,whiffs-.30)*.020):0;
 const recover=filtered<.034?.116:filtered<.046?.025:0;
 n.exposure=Math.max(0,n.exposure+(up+duty-recover)*dt);
 return {signal,filtered,detected,first};
}
export function senseAt(n,vol,contributors=null){
 // Nearby samples are inside the immediate breathing region. Their line to
 // the nose is checked so a close wall or closed door cannot shortcut air.
 const y=n.mode==='desk'?(n.noseY??1.2):(n.standNoseY??1.47),d=n.dir||0;
 const p=[n.x,y,n.z],dx=Math.sin(d),dz=Math.cos(d);
 const probes=[[n.x+dx*.18,y,n.z+dz*.18],
  [n.x+dz*.17,y-.12,n.z-dx*.17],[n.x-dz*.17,y-.12,n.z+dx*.17]];
 const samples=contributors?[]:null,baseParts=contributors?new Map():null;
 const base=vol.at(n.x,n.z,y,baseParts);if(samples)samples.push(baseParts);
 let top=base, sum=base,count=1,topPart=baseParts;
 for(const q of probes){
  if(vol.blocked(p,q))continue;
  const parts=contributors?new Map():null,v=vol.at(q[0],q[2],q[1],parts);if(samples)samples.push(parts);
  if(v>top){top=v;topPart=parts;}sum+=v;count++;
 }
 if(contributors){
  for(const parts of samples)for(const [id,value] of parts)contributors.set(id,(contributors.get(id)??0)+2.65*.38/count*value);
  for(const [id,value] of topPart)contributors.set(id,(contributors.get(id)??0)+2.65*.62*value);
 }
 return 2.65*(.62*top+.38*sum/count);
}

// Keep provenance on the same causal exposure history; smell detection and
// evacuation thresholds remain entirely independent of bonus bookkeeping.
export function attributeExposure(n,oldExposure,oldSignal,raw,dt,jammed){
 const signal=Math.max(0,raw)*(jammed?1.05:n.tool==='mask'?.66:1),g=1-Math.exp(-dt/(signal>oldSignal?.18:.76));
 const multiplier=raw>0?signal/raw:0;
 const filter=n.tagFilter??=new Map(),credit=n.tagCredit??=new Map(), latest=n.noseParts;
 const ids=new Set([...filter.keys(),...(latest?.keys()??[])]);
 for(const id of ids){
   const f=(filter.get(id)??0)*(1-g)+(latest?.get(id)??0)*multiplier*g;
   if(f>1e-9)filter.set(id,f);else filter.delete(id);
 }
 const delta=n.exposure-oldExposure;
 if(delta>0&&n.smellSignal>0){
   for(const [id,f] of filter)credit.set(id,(credit.get(id)??0)+delta*f/n.smellSignal);
 }else if(delta<0&&oldExposure>0){
   for(const [id,c] of credit){const next=c*n.exposure/oldExposure;if(next>1e-8)credit.set(id,next);else credit.delete(id);}
 }
}
export function dominantRelease(n){
 let id=null,best=.66*n.exposure; // mixed/unknown sources cannot award a false combo
 for(const [key,value] of n.tagCredit??[])if(value>best){id=key;best=value;}
 return id;
}
