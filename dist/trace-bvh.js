// Shared browser/verification BVH and material packing for the office path tracer.
const FIELD_S=[56,9,36], ORIGIN=[-11.35,-.02,-7.35], CELL=[.405,.30,.415];
export const traceField={size:FIELD_S,origin:ORIGIN,cell:CELL};
export const traceStride=28;
export const lin=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
function record(tuple,lo,hi){return {q:tuple,lo,hi,cen:lo.map((x,i)=>(x+hi[i])*.5)};}
export function boxRecord(b,forceGlass=false){
 const [x,y,z,a,sx,sy,sz,mark,r,g,bl,alpha]=b;
 if(![x,y,z,a,sx,sy,sz,r,g,bl].every(Number.isFinite)||Math.min(sx,sy,sz)<=0)return null;
 const c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),ex=c*sx+s*sz,ez=s*sx+c*sz;
 const glass=forceGlass||(alpha<.9&&2*sy>.34&&alpha>=.08&&mark!==1);
 const design=r>g*1.19&&g>bl*1.14;
 const shining=r>.70&& g>.41&&bl<g*.87&& y>2.55&&sy<.16&& sx>.54;
 const screen=g>.54&&bl>.5&&sy>.17&&sz<.055;
 const polish=.14+Math.min(.80,sy*1.3+(sx<.12?.14:.26));
 const rgb=[lin(r),lin(g),lin(bl)].map(v=>Math.min(.93,Math.max(.013,v*1.18)));
 if(glass)for(let i=0;i<3;i++)rgb[i]=.82+rgb[i]*.15;
 const q=[x,y,z,0,sx,sy,sz,a,...rgb,glass?.045:design?.38:polish,glass?0:design?.065:.02,glass?1:0,shining?12.5:screen?.35:0,1.47,
   0,0,0,0,0,0,0,0,0,0,0,0];
 return record(q,[x-ex,y-sy,z-ez],[x+ex,y+sy,z+ez]);
}
export function triangleRecords(primitives,imageMap){
 const out=[];
 for(const p of primitives){
  // The input's 11-float stream is position, normal, UV, display RGB.
  const v=p.v, layer=imageMap.get(p.image)??-1;
  const metallic=Math.max(0,Math.min(1,p.metallic??.12)),rough=Math.max(.075,Math.min(1,p.roughness??.58));
  for(let i=0;i+32<v.length;i+=33){
   const a=[v[i],v[i+1],v[i+2]],b=[v[i+11],v[i+12],v[i+13]],c=[v[i+22],v[i+23],v[i+24]];
   const ab=b.map((x,k)=>x-a[k]),ac=c.map((x,k)=>x-a[k]);
   let n=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
   if(Math.hypot(...n)<1e-9)continue;
   const lit=[lin(v[i+8]),lin(v[i+9]),lin(v[i+10])];
   const q=[...a,1,...ab,rough,...ac,layer,...lit,metallic,
     v[i+3],v[i+4],v[i+5],p.emission??0,v[i+14],v[i+15],v[i+16],v[i+25],v[i+26],v[i+27],0,0];
   // The three normal triples are oct-pack-free at this scale. UV separate packing.
   // UVs lie in p.v TEXCOORD_0; pack as two normalized f16 values in each float word.
   q[23]=packUv(v[i+6],v[i+7]);q[27]=packUv(v[i+17],v[i+18]);q[19]=packUv(v[i+28],v[i+29]);
   if(!q.slice(0,19).every(Number.isFinite))continue;
   const lo=a.map((x,k)=>Math.min(x,b[k],c[k])-.0003),hi=a.map((x,k)=>Math.max(x,b[k],c[k])+.0003);
   out.push(record(q,lo,hi));
  }
 }
 return out;
}
// Retain signed/tiled UVs in the [-8, 8] domain at ~1/4096. Packed as a small
// exact f32 integer pair using 12 bits per component, precision 1/256 in ±8.
export function packUv(u,v){const q=x=>Math.max(0,Math.min(4095,Math.round((x+8)*256)));return q(u)+q(v)*4096;}
export function buildBVH(records){
 if(!records.length)return {nodes:new Float32Array(8),prim:new Float32Array(traceStride),count:0,depth:0};
 const nodes=[],sorted=[],leafSize=6;let depth=0;
 function recurse(l,d){
  const id=nodes.length/8;depth=Math.max(d,depth);
  let lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity],cl=[Infinity,Infinity,Infinity],ch=[-Infinity,-Infinity,-Infinity];
  for(const p of l)for(let k=0;k<3;k++){
   lo[k]=Math.min(lo[k],p.lo[k]);hi[k]=Math.max(hi[k],p.hi[k]);
   cl[k]=Math.min(cl[k],p.cen[k]);ch[k]=Math.max(ch[k],p.cen[k]);
  }
  nodes.push(...lo,0,...hi,0);
  if(l.length<=leafSize){
   const start=sorted.length;for(const p of l)sorted.push(p);
   nodes[8*id+3]=-start-1;nodes[8*id+7]=l.length;return id;
  }
  let a=0;
  for(let i=1;i<3;i++)if(ch[i]-cl[i]>ch[a]-cl[a])a=i;
  l.sort((p,q)=>p.cen[a]-q.cen[a]);
  const mid=l.length>>1,left=recurse(l.slice(0,mid),d+1),right=recurse(l.slice(mid),d+1);
  nodes[8*id+3]=left;nodes[8*id+7]=right;
  return id;
 }
 recurse(records.slice(),1);
 const prim=new Float32Array(sorted.length*traceStride);
 for(let i=0;i<sorted.length;i++)prim.set(sorted[i].q,i*traceStride);
 return {nodes:new Float32Array(nodes),prim,count:records.length,depth};
}
export function splatField(plumes,out=new Float32Array(FIELD_S.reduce((p,n)=>p*n,1))){
 out.fill(0);
 const [W,H,D]=FIELD_S,[cx,cy,cz]=CELL;
 for(const b of plumes){
   if(b[7]!==1||b[11]<=.001)continue;
   const x=(b[0]-ORIGIN[0])/cx,y=(b[1]-ORIGIN[1])/cy,z=(b[2]-ORIGIN[2])/cz;
   const r=Math.max(.31,b[4]*1.5), rx=r/cx,ry=r/cy,rz=r/cz;
   for(let k=Math.max(0,Math.floor(z-rz));k<=Math.min(D-1,Math.ceil(z+rz));k++)
   for(let j=Math.max(0,Math.floor(y-ry));j<=Math.min(H-1,Math.ceil(y+ry));j++)
   for(let i=Math.max(0,Math.floor(x-rx));i<=Math.min(W-1,Math.ceil(x+rx));i++){
      const s=((x-i)/rx)**2+((y-j)/ry)**2+((z-k)/rz)**2;
      if(s<1)out[(k*H+j)*W+i]+=(1-s)**2*b[11]*5.2;
   }
 }
 return out;
}
