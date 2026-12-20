import {makeFloor} from './floors.js';
import {box} from './world.js';

export const OFFICE_COUNT=101;
const WINGS=['North','Studio','Brand','Accounts','Legal','Research','Client','Archive','Training','Operations','Executive'];
const TEAMS=['Office','Annex','Services','Desk','Planning','Strategy','Support','Systems','Production','Suite'];
function valid(index){
 if(!Number.isInteger(index)||index<0||index>=OFFICE_COUNT)throw new RangeError('Office index must be 0–100');
 return index;
}
function hash(n){
 n=Math.imul(n^(n>>>16),0x21f0aaad);
 n=Math.imul(n^(n>>>15),0x735a2d97);
 return (n^(n>>>15))>>>0;
}
export function officeRoute(index){
 valid(index);
 const base=index%2,wing=WINGS[Math.floor(index/10)];
 const name=index===0?'North office':index===1?'Studio annex':index===100?'Executive floor':wing+' '+TEAMS[index%10];
 return {index,base,name,wing,id:'office-'+(index+1),plate:base?'floor2':'office',shiftSeed:index<2?index:hash(index+1729)};
}
export function makeOffice(index,models=false){
 const route=officeRoute(index), world=makeFloor(route.base,models);
 // Keep the authored set, plate, permanent vent grilles and desk silhouettes in sync.
 // Shift changes move functional gear, reassign its owners and change lookout headings.
 if(index>1){
  const val=i=>hash(route.shiftSeed+i*839);
  const staff=world.people, tools=staff.map(n=>n.tool), slots=world.powerups;
  const permute=(a,start)=>{
    a=a.slice();
    for(let j=a.length-1;j>0;j--){const k=val(start+j)%(j+1);[a[j],a[k]]=[a[k],a[j]];}
    return a;
  };
  const kit=permute(tools,0), stocked=permute(slots,13);
  world.people=staff.map((n,i)=>({...n,tool:kit[i],look:n.look+((val(31+i)%13)-6)*.13}));
  world.powerups=slots.map(({x,z},i)=>({...stocked[i],x,z}));
 }
 return {...world,route,shiftSeed:route.shiftSeed};
}

export function recoveryFloor(index){
 const route=officeRoute(index),S=[],A=[],colliders=[],models=[];
 const b=(x,y,z,w,h,d,c)=>box(x,y,z,w,h,d,c,0,1,S);
 const block=(x,z,w,d,height=1.48)=>colliders.push({x,z,w,d,height,cover:true});
 const accent=['#dca75b','#db866b','#68bab4','#a0acd4'][Math.floor(index/10)%4];
 const side=index%2?-1:1;
 const surface='#334449', rail='#819699';
 b(0,-.32,0,22.80,.55,14.65,'#142326');b(0,-.04,0,22.5,.08,14.32,surface);
 for(let j=-5;j<=5;j++)for(let k=-3;k<=3;k++){
  const v=(hash((j+12)*19+k+17)&7);
  b(j*2,.008,k*2,1.97,.016,1.97,v<4?'#44565a':'#495c60');
 }
 for(const z of [-1.56,1.56]){
  b(0,.024,z,20.8,.018,.049,accent);
  for(let x=-9.7;x<10;x+=.96)b(x,.026,z*.78,.27,.015,.023,'#a5b7b4');
 }
 // Wall openings are genuine paths; the low front wall is the cutaway edge.
 b(0,.16,7.12,22.37,.32,.28,'#405453');
 b(0,1.45,-7.11,22.36,2.90,.20,'#536367');
 b(-11.11,.22,0,.19,.44,14.4,'#435555');b(11.11,.22,0,.19,.44,14.4,'#435555');
 for(let i=0;i<5;i++){
  const x=-8.8+i*4.4;
  b(x,1.35,-6.96,1.95,2.68,.12,'#202e37');
  b(x-.98,1.38,-6.84,.08,2.77,.11,rail);b(x+.98,1.38,-6.84,.08,2.77,.11,rail);
  b(x,2.74,-6.84,2.03,.08,.11,rail);b(x,2.97,-6.86,.87,.07,.13,accent);
  b(x+.28,1.13,-6.83,.11,.07,.10,accent);b(x,1.38,-6.87,.035,2.68,.07,rail);
 }
 for(const [x,z,w,d] of [[-6,-2.78,3.2,.22],[.2,-2.78,4.2,.22],[6.15,-2.78,3.0,.22],[-7.85,2.95,3.8,.22],[-1.85,2.95,3.9,.22],[4.35,2.95,3.8,.22]]){
  b(x,.65,z,w,1.3,d,'#364a50');b(x,1.31,z,w+.06,.085,d+.07,rail);block(x,z,w,d,1.35);
 }
 for(const [x,z] of [[-8.05,4.15],[-1.70,4.15],[4.2,4.15]]){
  b(x,.44,z,1.75,.14,.61,'#b48a68');b(x,.20,z,1.57,.40,.39,'#293b3f');block(x,z,1.74,.59,.57);
 }
 for(const [x,z] of [[-9.35,-3.8],[9.5,-3.8],[8.4,4.4]]){
  b(x,.55,z,.70,1.1,.70,'#35464c');b(x,1.12,z,.72,.07,.72,'#809394');
  b(x,1.16,z,.57,.03,.57,'#5e493a');
  for(let j=0;j<7;j++){const a=j*2.4;box(x+.19*Math.sin(a),1.32+j*.075,z+.18*Math.cos(a),.20,.34,.20,j%2?'#619476':'#3e795f',a,1,S);}
  block(x,z,.7,.7,1.54);
 }
 const exit={x:10.55,z:1.05};
 const spawn={x:-9.94,z:.8*side,dir:Math.PI/2};
 b(exit.x,.033,exit.z,1.16,.036,1.32,'#6cb495');b(exit.x,.057,exit.z,.9,.018,1.15,'#2e5e57');
 b(10.88,1.05,.34,.14,2.1,.10,'#44766d');b(10.88,1.05,1.77,.14,2.1,.10,'#44766d');
 b(10.88,2.12,1.05,.14,.18,1.57,'#8de0ad');
 const define=(name,role,tool,x,z,hair,shirt,skin,look)=>({name,role,tool,x,z,hair,shirt,skin,look,pants:'#273744'});
 const people=[
  define('Dee','Lobby staff',null,-6.1,-.55*side,0,'#9d785c','#ad7357',1.65),
  define('Sam','Lift maintenance','fan',.7,4.25,3,'#518f94','#e2ab8a',-1.15),
  define('Robin','Night security','spray',5.7,-4.75,2,'#7e85a8','#98634d',.62),
 ];
 const powerups=[
  {name:'Quiet Deck',kind:'quiet',x:-7.7,z:1.05,color:'#69c8c7',hint:'Your next two releases are quiet.'},
  {name:'Filter Breaker',kind:'jam',x:3.0,z:-.58,color:'#c999f9',hint:'Disables fans, masks and spray for 13 seconds.'},
 ];
 const air={vent:{x:1.8,z:.36,r:1.23},supply:{x:-5.45,z:.16},exhaust:{x:8.1,z:1.23}};
 for(const [v,c] of [[air.supply,'#82bac5'],[air.vent,'#aff099'],[air.exhaust,'#c48b77']]){
  b(v.x,.032,v.z,1.06,.022,.65,'#274044');
  for(let j=-3;j<=3;j++)b(v.x+j*.135,.05,v.z,.040,.018,.54,c);
 }
 return {id:'recovery',route:{...route,name:'Lift Lobby · Floor '+(index+1)},S,A,colliders,models,filmModels:models,spawn,people,powerups,exit,air};
}
