export const pal={floor:'#58605a',hall:'#69706a',shadow:'#303c39',edge:'#393537',wall:'#686456',frame:'#453739',glass:'#89c2c2',warm:'#deaf70',teal:'#53a6a3',wood:'#98694a',trim:'#e7bfa0',chair:'#283e42',screen:'#8ce0cc',plant:'#6b9f51',lime:'#cdef6e'};
export const color=x=>typeof x==='string'?[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)/255):x;
export function box(x,y,z,w,h,d,c,a=0,alpha=1,out=[]){const k=color(c);const b=[x,y,z,a,w/2,h/2,d/2,0,k[0],k[1],k[2],alpha];out.push(b);return b;}
export const people=[
 {name:'Mara',role:'Facilities',tool:'spray',x:-9.2,z:-3.25,hair:0,shirt:'#aa7757',skin:'#b78060',pants:'#253941',look:.47},
 {name:'Cal',role:'Support',tool:null,x:-5.55,z:-3.28,hair:1,shirt:'#8daca7',skin:'#dfaa8a',pants:'#334748',look:0},
 {name:'Ines',role:'Accounts',tool:'mask',x:.2,z:-3.31,hair:2,shirt:'#cd99a8',skin:'#d39e76',pants:'#2c2939',look:-.8},
 {name:'Theo',role:'Security',tool:'fan',x:7.44,z:-3.15,hair:3,shirt:'#688bb4',skin:'#975f48',pants:'#263845',look:-1.2},
 {name:'Nico',role:'Design',tool:null,x:-8.18,z:5.43,hair:1,shirt:'#e4b263',skin:'#a36d57',pants:'#393640',look:2.8},
 {name:'Ari',role:'Reception',tool:'mask',x:7.3,z:4.1,hair:2,shirt:'#a789c4',skin:'#d39c7d',pants:'#283e45',look:2.3},
 {name:'Jo',role:'Operations',tool:'spray',x:.5,z:5.13,hair:3,shirt:'#80ab71',skin:'#835b46',pants:'#2c3735',look:3.1},
];
export const powerups=[
 {name:'Quiet Deck',kind:'quiet',x:-9.65,z:.2,color:'#69c8c7',hint:'Your next two releases are quiet.'},
 {name:'Filter Breaker',kind:'jam',x:.4,z:-5.95,color:'#c999f9',hint:'Disables fans, masks and spray for 13 seconds.'},
 {name:'Lunch Special',kind:'hot',x:5.2,z:3.4,color:'#efba64',hint:'Refills pressure and boosts your next two clouds.'},
 {name:'Filter Breaker',kind:'jam',x:-5.45,z:4.15,color:'#c999f9',hint:'Disables fans, masks and spray for 13 seconds.'},
 {name:'Quiet Deck',kind:'quiet',x:9.65,z:.6,color:'#69c8c7',hint:'Your next two releases are quiet.'},
];
export const vent={x:.10,z:.4,r:1.23}, supply={x:-6.30,z:.35}, exhaust={x:8.65,z:.15},exit={x:10.75,z:2.75};
export function makeWorld(hasModels=false){
 const S=[],A=[],colliders=[],models=[];
 const b=(...a)=>box(...a.slice(0,7),a[7]??0,1,S), g=(...a)=>box(...a.slice(0,7),0,a[7]??.2,A);
 const addCollision=(x,z,w,d,cover=true)=>colliders.push({x,z,w,d,cover});
 b(0,-.30,0,22.75,.52,14.9,'#203334'); b(0,-.025,0,22.25,.05,14.35,pal.floor); b(0,-.18,0,22.85,.028,14.94,'#769d94');
 // Grid carpet in work areas and a quieter continuous circulation spine.
 for(let x=-10.5;x<11;x+=1.5)for(let z=-6.3;z<7;z+=1.4){
   const hall=(z>-1.5&&z<2.2);
   const h=(Math.sin(x*124.6+z*49.7)+1)*.017;
   b(x,.009,z,1.475,.018,1.37,hall?[.39+h,.425+h,.395+h]:[.31+h,.35+h,.338+h]);
 }
 for(let x=-10.3;x<=10.4;x+=1.1) { b(x,.024,-1.1,.51,.008,.037,'#b4bc83'); b(x,.024,2.14,.51,.008,.037,'#b4bc83'); }
 b(-10.63,.03,4.6,.42,.03,4.82,'#2f5558');b(9.93,.03,4.3,2.44,.024,5.61,'#414e46');
 const wall=(x,z,w,d,h=2.62,glaze=false,collide=true)=>{
   b(x,.16,z,w,.32,d,pal.edge);b(x,h-.07,z,w,.14,d,pal.wall);
   if(glaze){g(x,h*.51,z,w*.99,h-.43,d*.86,pal.glass,.20);}else b(x,h*.51,z,w,h-.31,d,pal.wall);
   if(collide)addCollision(x,z,w,d,!glaze);
 };
 wall(0,-7.25,22.44,.15,2.93,true,false);wall(-11.1,0,.15,14.48,2.93,true,false);
 for(let x=-10.9;x<=11;x+=2.2){b(x,1.48,-7.25,.07,2.91,.18,pal.frame); b(x,.9,-7.18,.86,.035,.3,'#aff5cc');}
 for(let z=-6.95;z<=7;z+=2.32)b(-11.1,1.46,z,.17,2.9,.06,pal.frame);
 b(0,.1,7.22,22,.2,.13,'#386063'); b(11.03,.1,-2.55,.15,.2,9.35,'#386063');
 wall(-2.9,-5.5,.15,3.4,2.31,true,true);
 wall(4.66,-4.75,.15,4.6,2.20,true,true);
 wall(-2.76,5.48,.15,3.38,2.25,true,true);
 wall(-8.82,2.80,3.13,.17,1.18,false,true);wall(0.50,2.65,3.70,.17,1.19,true,true);
 wall(6.42,-2.1,2.7,.16,1.34,false,true);wall(9.72,-2.35,.16,2.04,1.26,false,true);
 // Long low dividers cast a clear visual boundary without hiding the action.
 for(const [x,z,w,d] of [[-7,-4.44,.17,3.0],[-8.76,-5.97,2.77,.15],[.80,-5.17,2.87,.15],[7.07,-4.70,3.50,.15],[9.50,-5.41,.14,1.82]]){
   b(x,.79,z,w,1.58,d,'#726655');b(x,1.58,z,w+.027,.047,d+.027,'#c4ada0');addCollision(x,z,w,d);
 }
 const desk=(x,z,rot=0)=>{
  let w=1.49,d=.73,cs=Math.cos(rot),sn=Math.sin(rot), T=(a,c)=>[x+a*cs+c*sn,z-a*sn+c*cs];
  addCollision(x,z,Math.abs(cs)>.5?w:d,Math.abs(cs)>.5?d:w);
  if(hasModels){models.push({name:'desk',x,z,rot});const [cx,cz]=T(0,.78);models.push({name:'chair',x:cx,z:cz,rot:rot+Math.PI});return;}
  b(x,.76,z,w,.075,d,'#c8bca6',rot);
  for(const dx of [-.64,.64])for(const dz of [-.28,.28]){const [a,c]=T(dx,dz);b(a,.37,c,.055,.73,.055,pal.edge,rot);}
  for(const [dx,y,dz,ww,hh,dd,k] of [[.1,.96,-.16,.61,.34,.055,'#1f333b'],[.1,.975,-.123,.54,.281,.04,'#739fbd'],[.1,.82,-.14,.23,.027,.17,'#242f32'],[.05,.811,.15,.42,.021,.136,'#dde3d6'],[-.47,.842,.095,.13,.11,.13,'#b66854']]){
    const [a,c]=T(dx,dz);b(a,y,c,ww,hh,dd,k,rot);
  }
  const [cx,cz]=T(0,.78); b(cx,.44,cz,.51,.112,.52,pal.chair,rot);const [bx,bz]=T(0,1.02);b(bx,.69,bz,.50,.48,.09,pal.chair,rot);b(cx,.225,cz,.09,.4,.08,'#182528');
 };
 for(const [x,z,r] of [[-9.20,-4.03,0],[-8.05,-5.02,Math.PI/2],[-5.55,-4.06,0],[-4.23,-5.6,Math.PI/2],[.2,-4.09,0],[2.04,-4.2,0],[2.66,-5.85,Math.PI],[7.44,-3.93,0],[8.32,-5.93,Math.PI],[-8.18,6.21,Math.PI],[-5.35,5.26,Math.PI/2],[.50,5.91,Math.PI],[-.36,4.20,Math.PI/2]])desk(x,z,r);
 const planter=(x,z)=>{
   b(x,.23,z,.48,.46,.48,'#b49b7a');b(x,.46,z,.49,.07,.49,'#5b4a3b');b(x,.7,z,.035,.44,.035,'#665b3e');
   for(let i=0;i<8;i++){let a=i*2.39;b(x+Math.cos(a)*.13,.71+i*.046,z+Math.sin(a)*.12,.19,.105,.25,i%2?'#5c8d5e':'#7ca766',a);}
   addCollision(x,z,.45,.45,false);
 };
 for(const p of [[-10.41,-6.37],[-10.11,6.63],[3.79,-6.46],[10.18,-6.46],[8.91,6.41],[-2.52,6.69],[9.59,4.04]])planter(...p);
 // Breakroom and front desk. Locally rendered models provide the fine detail.
 addCollision(8.45,5.05,2.25,.84);addCollision(-9.9,4.45,.65,1.8);
 if(hasModels){
   models.push({name:'reception',x:8.45,z:5.05,rot:Math.PI});
 }else{
   b(8.45,.49,5.05,2.35,.98,.79,'#657875'); b(8.45,.93,5.03,2.5,.12,.89,pal.wood);b(8.6,1.08,4.96,.45,.20,.07,'#5a9d9a');
 }
 for(let z=3.8;z<=5.3;z+=.53){b(-9.87,.46,z,.7,.92,.51,'#456064');b(-9.56,.55,z,.12,.057,.31,'#94b8ac');}b(-9.87,.954,4.55,.8,.06,2.05,pal.wood);
 b(-9.99,1.14,4.3,.38,.31,.4,'#b8caad');b(-9.86,1.19,4.29,.13,.14,.21,'#324849');
 b(-9.7,1.07,3.82,.1,.14,.115,'#dbd5b0');b(-9.7,1.07,3.99,.1,.14,.115,'#aa7a62');
 for(const [x,z] of [[-5,-.7],[2.66,.84],[6.45,1.9]]){b(x,.21,z,.26,.42,.30,'#3c4745');b(x,.445,z,.278,.045,.31,'#708074');}
 for(let x=-9.2;x<=9.3;x+=4.6){
   b(x,2.78,-6.6,2.64,.09,.26,'#a5b9a3');b(x,2.725,-6.6,2.5,.026,.17,'#f5e4bf');
 }
 const rail=(x,z,c)=>{b(x,.035,z,1.73,.03,1.06,'#273635');for(let j=-3;j<=3;j++)b(x+j*.235,.058,z,.093,.026,.79,c);};
 rail(supply.x,supply.z,'#72adb3');rail(vent.x,vent.z,'#accf72');rail(exhaust.x,exhaust.z,'#be9377');
 for(let x=-9;x<9;x+=1.6){b(x,.029,.87,.18,.008,.04,'#90c8a4');}
 b(10.65,.03,2.75,1.1,.035,1.59,'#8cb767'); b(10.65,.052,2.75,.91,.022,1.25,'#36574c');
 for(const z of [1.93,3.58])b(11.0,1.16,z,.09,2.3,.095,'#9abe91');b(11,2.29,2.75,.10,.18,1.8,'#aadd89');
 return {S,A,colliders,models};
}
export const spawn={x:-9.45,z:.6,dir:Math.PI/2};
