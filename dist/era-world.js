import {box} from './world.js';

// All fixed geometry is authored in metres. A decade keeps one stable plate;
// office shifts within it reuse that architecture instead of lying about depth.
const deck=[
 // year, architecture, floor, partitions, trim, furniture, glazing, room x0/x1/z1, doorway center
 [1930,'Art Deco Records','#584743','#4e3730','#d3a56c','#9b613c','#a7b6a3',[-10.2,-4.2,-2.1,-6.05]],
 [1940,'Wartime Administration','#565243','#414e4b','#b6aa7d','#765941','#9fae9f',[4.1,10.2,-2.1,7.6]],
 [1950,'Midcentury Design Bureau','#726b55','#456f69','#dfbf86','#a66b43','#9fc2ba',[-3.4,3.0,-2.1,-.30]],
 [1960,'Space Age Research','#505969','#3f647c','#c9d8e3','#d39870','#a3cad5',[1.0,8.6,-2.8,3.7]],
 [1970,'Landscape Office','#625848','#77684c','#ca9b5f','#a36945','#b7ada1',[-10.1,-3.3,-3.5,-6.85]],
 [1980,'Trading Floor','#66576b','#454661','#e0b3ba','#623b4f','#b8a8ca',[4.0,10.3,-3.5,8.1]],
 [1990,'Network Operations','#536068','#364e62','#a7bcc7','#9d8d77','#90b9ce',[-6.5,-.30,-2.1,-3.35]],
 [2000,'Media Agency','#697169','#597179','#c7cfbb','#aaa089','#a3c5cb',[.3,7.9,-3.5,3.35]],
 [2010,'Startup Loft','#585f60','#38454c','#bc9778','#976e57','#85b4bc',[-10.2,-4.1,-2.8,-7.4]],
 [2020,'Hybrid Headquarters','#525e61','#3a565b','#a6c0b5','#9d8268','#9ec1cd',[3.7,10.2,-2.1,7.2]],
];
export const ERAS=Object.freeze(deck.map(([year,name],i)=>Object.freeze({year,decade:year,name,base:i,plate:'era-'+year})));
const hash=n=>{n=Math.imul((n^(n>>>16)),0x21f0aaad);n=Math.imul(n^(n>>>15),0x735a2d97);return (n^(n>>>15))>>>0;};
export function eraFor(index){
 if(!Number.isInteger(index)||index<0||index>100)throw new RangeError('Office index must be 0–100');
 return ERAS[Math.min(9,Math.floor(index/10))];
}
const decoAnnex=index=>index<10&&[2,5,8].includes(index);
export function eraRoute(index){
 const era=eraFor(index),year=index===100?2029:era.year+index%10;
 return {index,base:era.base,id:'office-'+(index+1),name:index===100?'Executive floor':(decoAnnex(index)?'Federal Typing Pool':era.name)+' · '+year,wing:era.name,year,plate:era.plate+(decoAnnex(index)?'-alt':''),shiftSeed:hash(index+1731)};
}
// Unique shape scripts (plan-defined central partitions, not random placement).
// Each pair of routes leaves adequate crossing width and the shared east exit.
const partitions=[
 [[-8.5,2.2,3.9,.18,1.42],[-6.65,3.6,.20,2.8,1.42],[2.3,2.2,4.0,.19,1.33],[4.2,3.5,.20,2.6,1.33]],
 [[-6.3,-1.68,5.0,.21,1.35],[-6.3,2.03,5.0,.21,1.35],[2.0,-1.75,4.1,.21,1.49],[2.0,2.04,4.1,.21,1.49]],
 [[-7.0,2.22,5.2,.16,1.27],[-9.5,3.05,.16,1.60,1.27],[6.2,2.22,5.6,.16,1.27],[8.9,3.05,.16,1.60,1.27]],
 [[-7.15,-1.65,3.6,.19,1.25],[-8.95,-2.65,.19,2.0,1.25],[-2.9,2.4,2.2,.22,1.33],[.9,3.3,.20,3.0,1.25],[6.9,2.2,3.7,.22,1.42]],
 [[-7.9,2.7,3.0,.22,1.2],[-2.4,3.8,3.0,.22,1.2],[2.7,2.65,3.0,.22,1.2],[7.25,3.65,2.8,.22,1.2]],
 [[-8.3,-1.7,3.1,.22,1.5],[-3.7,-1.7,3.1,.22,1.5],[.9,-1.7,3.1,.22,1.5],[-6,2.1,5.2,.22,1.4],[2.1,2.1,5.2,.22,1.4]],
 [[-9.7,2.7,.22,3.0,1.48],[-5.7,2.7,.22,3.0,1.48],[-1.7,2.7,.22,3.0,1.48],[2.3,2.7,.22,3.0,1.48],[6.3,2.7,.22,3.0,1.48]],
 [[-7.7,-1.75,4.7,.2,1.46],[-5.4,-2.9,.2,2.2,1.46],[-7.7,3.7,4.8,.2,1.23],[1.5,2.22,5.0,.2,1.25],[8.5,3.6,.2,2.4,1.36]],
 [[-8.0,2.38,4.4,.17,1.23],[-5.9,3.34,.17,1.85,1.23],[.2,-1.7,4.4,.17,1.43],[3.5,3.1,4.15,.19,1.28],[8.5,5.1,.19,2.4,1.3]],
 [[-6.5,2.05,5.0,.18,1.04],[3.8,2.05,5.0,.18,1.04],[-5.8,-1.70,.18,2.0,1.4],[-2,-1.70,.18,2.0,1.4],[1.8,3.6,3.0,.18,1.10]],
];
const names=['Mara','Cal','Ines','Theo','Nico','Ari','Jo'];
const skins=['#ba8866','#e2ab8a','#cc946e','#8b604c','#aa7460','#d7a182','#815943'];
const shirts=['#a77c5e','#789f9f','#b990a6','#6b84aa','#c0a274','#9d8bb4','#849970'];
const tools=['spray',null,'mask','fan',null,'mask','spray'];
const items=[
 ['Quiet Deck','quiet','#71c7c8','Your next two releases are quiet.'],
 ['Filter Breaker','jam','#c99bf2','Disables fans, masks and spray for 13 seconds.'],
 ['Lunch Special','hot','#e9b866','Refills pressure and boosts your next two clouds.'],
];
function collider(x,z,w,d,height=1.25,cover=true){return {x,z,w,d,height,cover};}
function clear(cs,x,z,r=.23){
 return x>=-10.72&&x<=10.72&&z>=-6.89&&z<=6.89&&!cs.some(c=>Math.abs(x-c.x)<c.w*.5+r&&Math.abs(z-c.z)<c.d*.5+r);
}
function panel(id,axis,line,lo,hi,height=2.8){
 const n=hi-lo,m=(hi+lo)*.5,th=.13;
 return {...(axis===2?collider(m,line,n,th,height,false):collider(line,m,th,n,height,false)),id,axis,line,lo,hi};
}

export function makeEraOffice(index,models=false){
 const era=eraFor(index),i=era.base;
 const alt=decoAnnex(index);
 const [,name,floor,divider,metal,wood,glass,blueprint]=deck[i];
 const [x0,x1,z1,doorX]=alt?[4.05,10.35,-2.8,7.52]:blueprint;
 const S=[],A=[],colliders=[],filmModels=[];
 const b=(x,y,z,w,h,d,c,a=0)=>box(x,y,z,w,h,d,c,a,1,S);
 const g=(x,y,z,w,h,d,c,a=0,alpha=.23)=>box(x,y,z,w,h,d,c,a,alpha,A);
 const route=eraRoute(index),id=route.plate;
 b(0,-.31,0,22.5,.50,14.66,divider);
 b(0,-.029,0,22.1,.058,14.27,floor);
 b(0,-.115,0,22.56,.026,14.72,metal);
 // Period floor patterns: diagonal terrazzo in the 1930s, grid products
 // mid-century, then long broad planks and inset quiet-route mats.
 if(i===0||i===2||i===3){
  for(let x=-10.45;x<=10.5;x+=1.08)for(let z=-6.65;z<=6.7;z+=1.08){
   const c=(Math.round((x+12)/1.08)+Math.round((z+8)/1.08))%2?floor:divider;
   b(x,.006,z,1.060,.012,1.060,c);
  }
 }else{
  const stride=i===1?.48:i===4?1.22:i===7?.78:1.05;
  for(let z=-6.7;z<7;z+=stride)b(0,.006,z,22.0,.009,.024,divider);
 }
 b(0,.020,.54,21.05,.018,i%2?1.26:1.02,i>=8?'#576662':floor);
 for(const z of [-.16,1.32])b(0,.027,z,20.3,.008,.021,metal);
 // Backlit façade, with period-scaled mullions and stone/wood cladding.
 const pitch=[1.42,2.25,2.65,3.06,1.93,2.40,2.08,2.75,3.28,3.65][i];
 b(0,.29,-7.07,22.18,.58,.18,divider);
 b(0,2.86,-7.07,22.18,.17,.18,metal);
 for(let x=-10.96;x<11;x+=pitch){
  b(x,1.54,-7.07,i<2?.15:.077,2.64,.18,metal);
  if(i===0)b(x,1.36,-7.03,.067,2.36,.21,wood);
 }
 b(-11.04,.30,0,.16,.60,14.1,divider);
 g(0,1.64,-7.07,22.03,2.15,.045,glass,0,.20);
 b(-11.04,2.82,0,.14,.11,14.1,metal);
 g(-11.04,1.67,0,.043,2.25,14.1,glass,0,.18);
 b(0,.086,7.04,22.11,.17,.16,divider);
 b(11.04,.086,-2.45,.16,.17,9.2,divider);
 // Glazed presentation room (operating door is drawn by the live renderer).
 const z0=-7,door0=doorX-.99,door1=doorX+.99,height=2.8;
 const w=[panel(id,0,x0,z0,z1),panel(id,0,x1,z0,z1),panel(id,2,z0,x0,x1),panel(id,2,z1,x0,door0),panel(id,2,z1,door1,x1)].filter(p=>p.hi-p.lo>.04);
 const room={id:id+'-presentation',name:i<4?'Briefing room':'Presentation room',x0,x1,z0,z1,w,height,metres:(x1-x0)*(z1-z0)*height,
  door:{...panel(id,2,z1,door0,door1),name:'Presentation room',open:false},staticGlass:true};
 colliders.push(...w);
 const frames=p=>{
  const fixed=p.axis===2,x=p.x,z=p.z;
  b(x,.17,z,p.w,.34,p.d,divider);
  b(x,2.76,z,p.w,.089,p.d,metal);
  if(p.axis===2&&p.line===z0)return;
  g(x,1.52,z,fixed?p.w:.035,2.32,fixed?.035:p.d,glass,0,i<2?.32:.20);
  for(let v=p.lo+.025;v<=p.hi;v+=i<3?.95:1.48){
   if(fixed)b(v,1.51,z,.045,2.45,.139,metal);
   else b(x,1.51,v,.139,2.45,.045,metal);
  }
 };
 w.forEach(frames);
 for(const x of [door0,door1])b(x,1.42,z1,.085,2.84,.15,metal);
 b(doorX,2.78,z1,door1-door0,.090,.15,metal);
 // Use room rear as presentation axis, desk bank sits clear of aperture.
 const mx=(x0+x1)*.5,tabZ=(z0+z1)*.5-.05;
 b(mx,.735,tabZ,2.15,.086,1.23,wood);
 b(mx,.35,tabZ,.40,.70,.75,divider);
 colliders.push(collider(mx,tabZ,2.15,1.23,.78));
 filmModels.push({name:'desk',x:mx,z:tabZ,rot:0,material:i<4?'wood':'laminate'});
 b(mx,1.57,-6.69,2.45,1.30,.112,i<4?'#5e776b':'#263638');
 b(mx,1.56,-6.617,2.23,1.12,.023,i<4?'#d6cba7':'#717e78');
 // Individually arranged divider pairs, open corners and office side nooks.
 const officePartitions=alt?[
  [-8.9,-1.8,3.5,.20,1.43],[-2.45,-1.8,4.3,.20,1.42],
  [-9.1,3.05,3.25,.19,1.38],[-5.4,3.05,2.20,.19,1.38],
  [-.8,2.4,.20,1.85,1.28],[5.35,3.5,.21,2.56,1.43],[5.35,4.80,2.38,.19,1.43]
 ]:partitions[i];
 for(const [x,z,ww,dd,hh] of officePartitions){
  colliders.push(collider(x,z,ww,dd,hh));
  b(x,hh*.5,z,ww,hh,dd,divider);
  b(x,hh,z,ww+.025,.050,dd+.025,metal);
 }
 const desk=(x,z,yaw=0,big=false)=>{
  const ww=big?1.82:1.47,dd=big?.8:.65;
  if(!clear(colliders,x,z,.73))return false;
  b(x,.755,z,ww,.09,dd,wood,yaw);
  for(const k of [-1,1])b(x+k*.57,.34,z,.087,.69,.48,divider,yaw);
  if(i<4){
   // File trays, rotary phone/desk lamp, or ledger; no anachronistic TV screens.
   b(x+.22,.820,z+.04,.41,.027,.28,'#d9cfad',yaw);
   b(x-.48,.83,z-.16,.26,.055,.18,divider,yaw);
   b(x-.48,.94,z-.16,.035,.23,.035,metal,yaw);
   b(x-.48,1.065,z-.16,.22,.046,.15,metal,yaw);
  }else{
   b(x+.16,1.047,z-.13,.57,.40,i<7?.27:.055,divider,yaw);
   b(x+.16,1.055,z+.012,.48,.305,.021,i<7?'#87a79c':'#8eb3bd',yaw);
   b(x,.826,z+.15,.45,.035,.14,metal,yaw);
  }
  colliders.push(collider(x,z,ww,dd,.81));
  filmModels.push({name:'desk',x,z,rot:yaw,material:i<4?'wood':'laminate'});
  return true;
 };
 // Early rooms stay formal; rows give way to pods, gangways, then cafés.
 const rear=[-9,-6,-3,0,3,6,9];
 const front=[-8.9,-6.0,-3.0,0,3,6.0,8.9];
 for(const [slot,x] of rear.entries()){
  if(x>x0-.90&&x<x1+.90)continue;
  desk(x,i===4||i===8?-4.8:slot%2&&i===5?-5.5:-4.12,0,i<2);
 }
 for(const [slot,x] of front.entries()){
  if(i>=7&&slot===2)continue;
  if(alt){
   // Long shared operator tables opposite the new briefing wing.
   if(slot===1||slot===4)continue;
   desk(x,slot===2?4.55:5.73,0,true);
   continue;
  }
  desk(x,i===4&&slot%2?5.3:5.72,Math.PI,i===0||i===5);
 }
 // Distinct exposed end-of-wing storage / café islands, kept as real obstacles.
 const l=i%2===0?-1:1;
 for(const [x,z,ww,dd,hh] of [[l*9.68,-2.28,1.27,.62,.93],[-l*9.14,4.45,1.17,.71,.91]]){
  if(!clear(colliders,x,z,.62)||x>x0-.3&&x<x1+.3&&z<z1+.4)continue;
  b(x,hh/2,z,ww,hh,dd,divider);b(x,hh+.02,z,ww+.04,.06,dd+.036,wood);
  for(let f=-.35;f<=.36;f+=.35)b(x+f,hh*.58,z+dd*.5+.014,.14,.035,.039,metal);
  colliders.push(collider(x,z,ww,dd,hh));
 }
 // Three room classes are physically distinct: maps have the glazed hall,
 // the staggered central bay and occupied corner desk banks.
 const staff=[];
 const staffSpots=[
  [mx,tabZ+1.08,Math.PI],[i<5?-8.4:-9.0,-2.5,.28],[-4.9,-3.8,.75],[-.3,-2.55,-.2],[8.66,-2.7,-1.1],[-6.9,4.65,2.6],[5.5,4.7,-2.8],
 ];
 function spot(pref,r,inside=false){
  const [x,z]=pref;
  for(let j=0;j<10;j++)for(let k=0;k<(j?24:1);k++){
   const px=x+j*.24*Math.cos(k*Math.PI/12),pz=z+j*.24*Math.sin(k*Math.PI/12);
   if(inside&&!(px>x0+.31&&px<x1-.31&&pz>z0+.31&&pz<z1-.31))continue;
   if(!inside&&px>x0-.2&&px<x1+.2&&pz<z1+.24)continue;
   if(clear(colliders,px,pz,r)&&staff.every(n=>Math.hypot(px-n.x,pz-n.z)>.88))return [px,pz];
  }
  throw Error('No authored clearance near '+pref+' in '+era.year);
 }
 staffSpots.forEach((pref,k)=>{
  const [x,z]=spot(pref,.30,k===0),shift=hash(index*8+k*43);
  staff.push({name:names[k],role:k===0?room.name:['Operations','Records','Support','Design','Facilities','Security','Reception'][k],tool:tools[(k+(shift%3===2?index%7:0))%7],
   x,z,hair:(shift>>>5)%4,shirt:shirts[(i+k)%7],skin:skins[k],pants:divider,look:pref[2]+((shift%9)-4)*.12});
 });
 const powerups=[[-9.42,.67],[-2.98,.75],[2.35,.56],[6.34,.88],[9.15,1.35]].map((p,k)=>{
  const [x,z]=spot(p,.25),[n,kind,color,hint]=items[(k+i+index%3)%3];
  return {name:n,kind,color,hint,x,z};
 });
 const exit={x:10.6,z:1.12};
 const [sx,sz]=spot([-9.82,1.30],.28);
 const spawn={x:sx,z:sz,dir:1.45};
 const air={vent:{x:-.20,z:.55,r:1.20},supply:{x:-6.55+i*.19,z:.12},exhaust:{x:8.6-i*.13,z:.52}};
 for(const [v,c] of [[air.supply,'#82bac5'],[air.vent,'#aff099'],[air.exhaust,'#c48b77']]){
  b(v.x,.032,v.z,1.08,.022,.49,divider);
  for(let j=-3;j<=3;j++)b(v.x+j*.135,.046,v.z,.037,.012,.41,c);
 }
 b(exit.x,.041,exit.z,.75,.04,1.46,'#4f7868');
 b(10.98,2.19,1.12,.115,.15,1.5,'#8ac2a0');
 for(const z of [.38,1.86])b(10.98,1.1,z,.115,2.2,.10,metal);
 // Period light fixtures, mirrored by optional baked renderer light rig.
 const lightRig={warm:i<3?[1,.82,.65]:i<7?[1,.91,.80]:[.92,1,1],positions:[]};
 for(let x=-8.7;x<10;x+=4.32){
  const z=(i%3-1)*.42-4.62;
  b(x,2.68,z,i<2?.66:2.05,.11,i<2?.44:.13,metal);
  b(x,2.618,z,i<2?.58:1.98,.026,i<2?.38:.096,'#f5dfa1');
  lightRig.positions.push([x,2.59,z]);
 }
 return {id,route,era,shiftSeed:route.shiftSeed,S,A,colliders,models:[],filmModels,spawn,people:staff,powerups,exit,air,room,lightRig};
}

export const eraPlateWorlds=()=>[...ERAS.map(({base})=>makeEraOffice(base*10,false)),makeEraOffice(2,false)];
