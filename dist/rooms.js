// Apertures are on voxel faces. Full-height walls bound actual connected
// room volumes while their visually open ceiling remains a cutaway.
const HEIGHT=2.8, THICK=.13;
const specs={
 north:{id:'security-room',name:'Security office',x0:4.05,x1:9.95,z0:-7,z1:-2.80,door0:6.34,door1:7.89},
 studio:{id:'production-room',name:'Production booth',x0:4.66,x1:9.95,z0:-7,z1:-2.80,door0:8.00,door1:9.48}
};
const coll=(id,axis,line,lo,hi)=>{
 const width=hi-lo,mid=(lo+hi)*.5;
 return axis===2?{id,axis,line,lo,hi,x:mid,z:line,w:width,d:THICK,height:HEIGHT,cover:false}
  :{id,axis,line,lo,hi,x:line,z:mid,w:THICK,d:width,height:HEIGHT,cover:false};
};
export function roomFor(floor){
 const r=specs[floor];
 if(!r)return null;
 const w=[coll(r.id,0,r.x0,r.z0,r.z1),coll(r.id,0,r.x1,r.z0,r.z1),
  coll(r.id,2,r.z0,r.x0,r.x1),coll(r.id,2,r.z1,r.x0,r.door0),
  coll(r.id,2,r.z1,r.door1,r.x1)].filter(w=>w.hi-w.lo>.02);
 const door={...coll(r.id,2,r.z1,r.door0,r.door1),name:r.name,open:true};
 return {...r,w,door,height:HEIGHT,metres:(r.x1-r.x0)*(r.z1-r.z0)*HEIGHT};
}
export function crossing(a,b,w){
 const p=a[w.axis],q=b[w.axis],den=q-p;
 if(Math.abs(den)<1e-9)return false;
 const t=(w.line-p)/den;
 if(t<=.00001||t>=.99999)return false;
 const k=w.axis===2?0:2,c=a[k]+t*(b[k]-a[k]),y=a[1]+t*(b[1]-a[1]);
 return c>w.lo+1e-6&&c<w.hi-1e-6&&y>=0&&y<w.height;
}
