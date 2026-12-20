// Fictional tuning in game units. These values do not model a real food or gas.
export const LUNCHES=Object.freeze([
 {id:'light',name:'Light lunch',seconds:1.15,dose:.86,air:.29,film:.60,recharge:11.2,desc:'Quick burst · clears faster', detail:'1.15 s release. Lower dose, quick recharge, and less residue.'},
 {id:'regular',name:'Regular lunch',seconds:100/(27/.55),dose:1,air:1,film:1,recharge:8.3,desc:'Balanced · familiar',detail:'2.04 s release. The original pressure, dose, and linger.'},
 {id:'heavy',name:'Heavy lunch',seconds:3.30,dose:1.28,air:2.10,film:1.75,recharge:6.1,desc:'Slow release · sticks around',detail:'3.30 s release. Stronger dose, slower recharge, and longer-lived residue.'},
].map(Object.freeze));
export const lunchFor=id=>LUNCHES.find(l=>l.id===id)??LUNCHES[1];

const PLAN={
 north:{fan:[[-7.5,.38],[-4.8,.72],[-8.2,-.58],[-5.1,-1.34]],filter:[[5.4,.42],[6.1,-.38],[4.9,1.53],[7.3,1.17]]},
 studio:{fan:[[-7.2,-.44],[-5.2,.8],[-4.8,-.8],[-8.2,.62]],filter:[[5.2,.72],[7.7,.64],[5.9,-.49],[7.95,1.5]]}
};
export function makeAirKit(layout,seed,clear){
 if(!PLAN[layout])return [];
 const spots=PLAN[layout],out=[];
 let k=(Number(seed)>>>0)>>>0;
 for(const [i,kind] of ['fan','filter'].entries()){
  const pts=spots[kind],j=(k^(k>>>9)^(i*0x9747))>>>0;
  const pos=Array.from({length:pts.length},(_,i)=>pts[(j+i)%pts.length]).find(p=>clear(...p,.33));
  if(pos)out.push({id:kind,label:kind==='fan'?'Portable fan':'Air scrubber',kind,x:pos[0],z:pos[1],heading:1,on:false,carried:false});
  k=Math.imul(k^0x85eb,0x27d4eb2d)>>>0;
 }
 return out;
}
export const AIR_RANGE=1.55;
const axes=[[0,1],[1,0],[0,-1],[-1,0]];
export const airFacing=heading=>axes[(heading+4)%4];
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
// Returns x/z and vertical velocities and a local extraction rate. Solid
// simulation faces still gate all transport, and walls also block the device's reach.
export function deviceAir(devices,x,y,z,clear=()=>true){
 let vx=0,vz=0,up=0,loss=0;
 for(const d of devices){
  if(!d.on||d.carried)continue;
  const dx=x-d.x,dz=z-d.z,h=y-.72,dd=dx*dx+dz*dz;
  if(dd>25||Math.abs(h)>1.75)continue;
  if(d.kind==='fan'){
   const [rx,rz]=airFacing(d.heading),u=dx*rx+dz*rz,v=dx*rz-dz*rx;
   if(u<-.48||u>4.8||Math.abs(v)>1.6+.1*u)continue;
   if(!clear([d.x,.72,d.z],[x,y,z]))continue;
   const w=1.38*Math.exp(-v*v/(.29+Math.max(0,u)*.27)-h*h/.55)*clamp((4.8-u)/4.6,0,1);
   vx+=rx*w;vz+=rz*w;
  }else if(dd<7.2&&clear([d.x,.70,d.z],[x,y,z])){
   const w=Math.exp(-dd/2.20-h*h/.60);
   vx-=dx*.46*w;vz-=dz*.46*w;up+=(.68-y)*.21*w;loss+=.71*w;
  }
 }
 return [vx,vz,up,loss];
}
