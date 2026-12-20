// Optional combo sidecar for active game saves. Numerical tag mass uses
// portable little-endian f32, independent of the main simulation save.
function pack(a){
 const data=new Uint8Array(4*a.length),v=new DataView(data.buffer);
 for(let i=0;i<a.length;i++)v.setFloat32(4*i,a[i],true);
 let s='';for(let i=0;i<data.length;i+=4096)s+=String.fromCharCode(...data.subarray(i,i+4096));
 return btoa(s);
}
function unpack(s,a){
 if(typeof s!=='string'||s.length!==4*Math.ceil(a.length*4/3))return false;
 const bytes=atob(s);if(bytes.length!==a.length*4)return false;
 const v=new DataView(Uint8Array.from(bytes,c=>c.charCodeAt(0)).buffer);
 for(let i=0;i<a.length;i++){
   const q=v.getFloat32(4*i,true);if(!Number.isFinite(q)||q<0)return false;a[i]=q;
 }
 return true;
}
const mapEntries=m=>Array.from(m??[]);
const num=(x,max=Number.MAX_SAFE_INTEGER)=>Number.isFinite(x)&&x>=0&&x<=max?x:0;
const getMap=(rows,cap=18)=>new Map((Array.isArray(rows)?rows.slice(0,cap):[]).filter(v=>Array.isArray(v)&&Number.isSafeInteger(v[0])&&v[0]>=0&&Number.isFinite(v[1])&&v[1]>=0));
export function saveCombo(sim){
 const v=sim.volume,tags=[];
 for(const [id,t] of v?.tags??[])
  tags.push({id,m:pack(t.m),f:pack(t.f),p:pack(t.p),pending:mapEntries(t.pending)});
 return {v:1,id:sim.releaseId,points:sim.comboPoints,best:sim.bestCombo,combos:mapEntries(sim.combos),
   sourceIds:v?.sources.map(s=>s.tag?.id??null)??[],tags,
   staff:sim.staff.map(n=>({by:n.evacuatedBy??null,counted:!!n.comboCounted,raw:mapEntries(n.noseParts),filter:mapEntries(n.tagFilter),credit:mapEntries(n.tagCredit)}))};
}
export function restoreCombo(sim,state){
 if(state?.v!==1)return false;
 sim.releaseId=Math.floor(num(state.id));sim.comboPoints=Math.floor(num(state.points));sim.bestCombo=Math.floor(num(state.best,sim.staff.length));
 sim.combos=getMap(state.combos,sim.staff.length);
 const v=sim.volume;
 if(v){
  v.tags=new Map();
  for(const q of Array.isArray(state.tags)?state.tags.slice(0,18):[]){
   if(!q||!Number.isSafeInteger(q.id)||q.id<1)continue;
   const t=v.sourceTag(q.id);
   try{
     if(!unpack(q.m,t.m)||!unpack(q.f,t.f)||!unpack(q.p,t.p)){v.tags.delete(q.id);continue;}
     t.pending=new Map([...getMap(q.pending,t.m.length)].filter(([i])=>i<t.m.length));
   }catch{v.tags.delete(q.id);}
  }
  for(const [i,s] of v.sources.entries())s.tag=v.tags.get(state.sourceIds?.[i])??null;
 }
 for(const [i,n] of sim.staff.entries()){
  const q=state.staff?.[i];if(!q)continue;
  n.evacuatedBy=Number.isSafeInteger(q.by)&&q.by>0?q.by:null;n.comboCounted=!!q.counted;
  n.noseParts=getMap(q.raw);n.tagFilter=getMap(q.filter);n.tagCredit=getMap(q.credit,256);
 }
 return true;
}
