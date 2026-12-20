import {smellTolerance} from './perception.js';
/** Read the same exposure threshold as OfficeSim, never suspicion or proximity. */
export function impactMeter(npc, jamRemaining=0){
  if(!npc||npc.mode==='out')return {visible:false,ratio:0,state:'out',label:'Evacuated'};
  const threshold=smellTolerance(npc,jamRemaining>0);
  const exposure=Number.isFinite(npc.exposure)?npc.exposure:0;
  const ratio=npc.mode==='flee'?1:Math.max(0,Math.min(1,exposure/threshold));
  if(npc.mode==='flee')return {visible:true,ratio,state:'flee',label:'Evacuating'};
  if(npc.mode==='check')return {visible:true,ratio,state:'check',label:'Investigating'};
  if(npc.whiffT>0&&ratio<.19)return {visible:true,ratio,state:'whiff',label:'Caught a whiff'};
  if(ratio>0)return {visible:true,ratio,state:'exposed',label:'Odor exposure'};
  return {visible:true,ratio,state:'clear',label:'No odor exposure'};
}
