import {CAMERA_VIEWS,nextView,viewZoom} from './view-camera.js';
import {lastCoworker,locateMarker} from './last-coworker.js';
import {impactMeter} from './impact.js';
import {readHints,learnHint,outlineFor,pickupNear,hull} from './interaction-ui.js';
import {GpuRenderer,CanvasRenderer,loadResident,camera,project} from './renderer.js';
import {PlateRenderer} from './plate.js?v=2.2.1';
import {box} from './world.js';
import {recoveryFloor} from './building.js';
import {eraRoute as officeRoute,makeEraOffice as makeOffice} from './era-world.js';
import {decadeLabel,isDecadeChange,lunchMenu,periodLunch} from './era-lunch.js';
import {TOTAL_FLOORS,newCampaign,nextCampaign,readCampaign,writeCampaign,restoreCampaign} from './campaign.js';
import {airFacing} from './shift.js';
import {TICK,poseOf,presentActor} from './motion.js';
import {Office} from './sim.js';
import {loadProps,placements} from './models.js';
import {unlockAudio,cue,setMuted,setReleaseTone} from './audio.js';
import {loadLocalActor,placeLocalActor,tintLocalActor} from './actor-local.js';
let el=id=>document.getElementById(id), canvas=el('view'), renderer,world,sim,resident,gpuFailed,modelsLoaded=false;
let hintStorage=null;
try{hintStorage=localStorage;}catch{}
const learned=readHints(hintStorage),coarse=matchMedia('(any-pointer: coarse)');
let touchedControls=false;
let saved=readCampaign(hintStorage),campaign=newCampaign();
let lunchChoice=saved?.lunch??'regular',shiftSeed=saved?.seed??0,showAir=false,lunchTarget=null;
let lastSaveTime=0,savedPhase='',activeCampaign=false,comboUntil=0;
const activeLayout=(models)=>campaign.stage==='hallway'?recoveryFloor(campaign.index):makeOffice(campaign.index,models);
const points=()=>Math.floor(sim?.comboPoints??0);
function saveNow(){
 if(!activeCampaign||loadingFloor||labOpen||!sim)return false;
 const success=writeCampaign(hintStorage,campaign,sim,viewLevel);
 lastSaveTime=performance.now();savedPhase=sim.phase;
 el('saveState').hidden=success;
 return success;
}
addEventListener('pagehide',saveNow);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveNow();});
const lunchOptions=el('lunchChoices');
function showLunchMenu(index){
 const menu=lunchMenu(index);
 lunchOptions.replaceChildren(Object.assign(document.createElement('legend'),{textContent:decadeLabel(index)+' canteen'}));
 for(const l of menu){
  const box=document.createElement('label');
  const radio=document.createElement('input');
  radio.type='radio';radio.name='lunch';radio.value=l.id;radio.checked=l.id===lunchChoice;
  radio.addEventListener('change',()=>{if(radio.checked){lunchChoice=l.id;el('lunchTip').textContent=l.detail;}});
  const desc=document.createElement('span'),name=document.createElement('strong'),line=document.createElement('small');
  name.textContent=l.name;line.textContent=l.note+' · '+l.desc;
  desc.append(name,line);box.append(radio,desc);lunchOptions.append(box);
 }
 el('lunchTip').textContent=periodLunch(index,lunchChoice).detail;
}
showLunchMenu(saved?.index??0);
let locateLast=false,viewLevel=0,focus=[0,0,0],floorIndex=0,poses=null,renderPlayer=null,renderStaff=[],loadingFloor=false,winSince=null,modelBank=null,floorError='',coneCache=[],coneTime=-1;
const readPoses=()=>({p:poseOf(sim.p),staff:sim.staff.map(poseOf)});
let trace=null,traceCanvas=el('traceView'),traceActive=false,traceOpening=false,labOpen=false,heldFrame=true,dirtyActors=true,localActor=null,localPose=null,castPositionKey='',poseParts=[];
let keys=new Set(), touch=new Set(), releaseKeys=new Set(), releasePointers=new Set(), prev=performance.now(), markers=new Map(), mute=false, tickAcc=0;
const directions={w:'up',arrowup:'up',s:'down',arrowdown:'down',a:'left',arrowleft:'left',d:'right',arrowright:'right'};
const design={style:'matrix', shirt:'#d9d995',skin:'#c59070',pants:'#293e47',hair:1};
function primitive(x,y,z,w,h,d,c,a,out,alpha=1){box(x,y,z,w,h,d,c,a,alpha,out);}
function actor(n,out,p=false,t=0){
 const cs=Math.cos(n.dir),sn=Math.sin(n.dir), T=(x,z)=>[n.x+x*cs+z*sn,n.z-x*sn+z*cs];
 const B=(x,y,z,w,h,d,k,r=0)=>{let [a,c]=T(x,z);primitive(a,y,c,w,h,d,k,n.dir+r,out);};
 const boost=n.mode==='flee';const walking=Boolean(n.moving);
 const shirts=p?design:n;
 const step=walking?Math.sin(n.walk)*.19:0, fresh=boost?.075:0;
 // Profiled layers distinguish crop, ponytail, bun and swept hair.
 const hair=['#6b4932','#312a25','#533632','#28272a'][shirts.hair],skin=shirts.skin;
 B(0,.14,0,.38,.075,.22,'#263636');
 for(const side of [-1,1]){
   const u=side*.128,v=step*side;
   B(u,.32,v,.168,.48,.185,shirts.pants); B(u,.082,v+.037,.19,.115,.262,'#213039');
   B(side*.236,.786,-.015+v*.75,.117,.35,.132,shirts.shirt);
   B(side*.236,.60,-.015+v*.75,.105,.12,.108,skin);
 }
 B(0,.61,-fresh,.399,.165,.23,shirts.pants); B(0,.84,-fresh,.413,.37,.249,shirts.shirt);
 B(0,1.03,-fresh,.49,.158,.25,shirts.shirt);
 B(0,1.10,.027,.16,.14,.151,skin);B(0,1.29,.01,.249,.318,.231,skin);
 B(0,1.453,-.003,.266,.095,.251,hair);
 for(const e of [-.127,.127])B(e,1.289,.016,.049,.085,.077,skin);
 if(shirts.hair===0){B(-.123,1.34,-.034,.042,.218,.209,hair);B(.123,1.35,-.04,.046,.20,.198,hair);B(0,1.315,-.121,.232,.236,.052,hair);}
 if(shirts.hair===1)B(.065,1.413,.103,.15,.087,.068,hair);
 if(shirts.hair===2){B(0,1.42,-.144,.161,.139,.10,hair);B(.103,1.35,-.086,.056,.153,.1,hair);}
 if(shirts.hair===3){for(let i=0;i<3;i++)B(-.084+i*.089,1.475+i*.007,-.02,.107,.066,.22,hair);}
 B(-.059,1.319,.127,.027,.018,.012,'#292c2d');B(.059,1.319,.127,.027,.018,.012,'#292c2d');
 B(0,1.276,.129,.042,.045,.03,skin);
 if(n.tool==='mask'&&n.mode!=='flee'&&sim.jam<=0)B(0,1.25,.14,.178,.079,.049,'#d5e3db');
 if(p){B(0,.96,.129,.029,.157,.028,'#546b3e');B(.007,.88,.149,.073,.076,.016,'#f0f5c3');}
 else if(n.role==='Security')B(.104,.974,.136,.064,.065,.016,'#deb66c');
 if(n.mode==='check')B(0,1.68,0,.048,.19,.050,'#ffad79',t*3);
}
function flatLine(a,b,y,w,c,out,alpha=.75){
 let dx=b[0]-a[0],dz=b[1]-a[1];primitive((a[0]+b[0])*.5,y,(a[1]+b[1])*.5,w,.012,Math.hypot(dx,dz),c,Math.atan2(dx,dz),out,alpha);
}
function populate(plate=false){
 const {vent,supply,exhaust}=sim.air;
 const O=[],A=plate?[]:[...world.A],t=sim.t+(sim.phase==='intro'?performance.now()*.0006:0);
 if(!plate&&!usesLocal('player'))actor(renderPlayer??sim.p,O,true,t);
 for(const [i,n] of renderStaff.entries()){
   if(n.mode==='out')continue;
   if(!plate&&!usesLocal(n.name))actor(n,O,false,t);
 }
 // Static collider ray tests are reused between 20 Hz sightline updates;
 // actor transforms, controls, particle motion and camera still render at rAF.
 if(sim.phase==='run'&&sim.t>=coneTime){
  coneTime=sim.t+.05;coneCache=[];
  for(const n of renderStaff)if(n.mode!=='out'&&n.mode!=='flee')for(const a of [-.52,.52]){
   const dir=n.dir+a,dx=Math.sin(dir),dz=Math.cos(dir);
   let x=n.x,z=n.z;
   for(let k=.4;k<=3.0;k+=.18){
    const px=n.x+dx*k,pz=n.z+dz*k;
    if(!sim.line(n.x,n.z,px,pz,true))break;x=px;z=pz;
   }
   flatLine([n.x,n.z],[x,z],.049,.021,n.mode==='check'?'#ff745c':'#cc8b60',coneCache,n.mode==='check'?.71:.33);
  }
 }
 if(sim.phase==='run')A.push(...coneCache);
 if(sim.phase!=='intro')for(const item of sim.pickups){
   if(item.gone)continue;
   primitive(item.x,.09,item.z,.51,.04,.51,item.color,t*.65,A,.58);
   const y=.29+.08*Math.sin(2.7*t+item.x);
   primitive(item.x,y,item.z,.18,.18,.18,item.color,t*1.8,O);
   primitive(item.x,y,item.z,.32,.32,.32,item.color,t*1.8,A,.24);
 }
 const room=world.room;
 if(room){
  for(const panel of [...(room.staticGlass?[]:room.w),sim.door].filter(Boolean)){
   if(panel===sim.door&&panel.open)continue;
   if(panel.axis===2&&panel.line===room.z0)continue; // rear glazing is already in the plate
   primitive(panel.x,1.4,panel.z,panel.w,2.8,panel.d,'#729e9f',0,A,.29);
   if(plate){const pane=A.at(-1);pane[7]=8;pane.push(panel===sim.door?1:0);}
  }
  if(sim.door?.open){
   const d=sim.door;
   primitive(d.x,.024,d.z,d.w,.012,.15,'#91bfc2',0,A,.53);
  }
 }
 if(sim.phase!=='intro')for(const d of sim.devices){
   const px=d.carried?sim.p.x+.27*Math.cos(sim.p.dir):d.x;
   const pz=d.carried?sim.p.z-.27*Math.sin(sim.p.dir):d.z;
   primitive(px,d.carried?.95:.47,pz,.46,.9,.46,d.kind==='fan'?'#809d9b':'#a9b3bc',d.heading*Math.PI/2,O);
   if(plate){const b=O.at(-1);b[7]=d.kind==='fan'?4:5;b.push(d.on?1:0,t,d.carried?1:0);}
   if(d.on&&(showAir||sim.t<sim.showAirUntil)){
    const [rx,rz]=airFacing(d.heading);
    for(let i=0;i<15;i++){
     const j=i%3-1,phase=(t*.89+i*.193)%1;
     const angle=i*2.39996,r=(1-phase)*2.2;
     const dx=d.kind==='fan'?rx*(.35+phase*3.65)+rz*j*(.14+.49*phase):Math.cos(angle)*r;
     const dz=d.kind==='fan'?rz*(.35+phase*3.65)-rx*j*(.14+.49*phase):Math.sin(angle)*r;
     const y=.59+i%4*.10;
     if(sim.volume?.blocked([d.x,.72,d.z],[d.x+dx,y,d.z+dz]))continue;
     primitive(d.x+dx,y,d.z+dz,.13,.026,.13,d.kind==='fan'?'#a2dff0':'#d4e9ac',0,A,.60*Math.sin(phase*Math.PI));
     if(plate)A.at(-1)[7]=7;
    }
   }
 }
 for(let i=0;i<24;i++){
   const x=((i*1.17+t*.77)%(exhaust.x-supply.x+1))+supply.x-.5;
   const [,vz]=sim.airflow(x,supply.z);
   const z=supply.z+Math.sin(i*2.1)*.36+vz*.85;
   primitive(x,.08,z,.20,.023,.027,sim.ventOpen?'#c8eb89':'#8cbfbd',0,A,.41);
 }
 if(sim.volume?.markers&&!plate){
  for(const m of sim.volume.markers(175,!labOpen||!heldFrame)){
   if(!inFrustum(m.x,m.y,m.z,1.0))continue;
   const intensity=m.level,size=.52+.53*intensity,fade=Math.min(1,Math.max(0,(m.amount-.010)/.024));
   primitive(m.x,m.y,m.z,size,.48,size,intensity>.60?'#e5ee92':'#bad780',0,A,fade*(.06+intensity*.44));
   const b=A.at(-1);b[7]=1;
   if(plate){
     const [x,z]=sim.airflow(m.x,m.z);
     b.push(x+(m.wakeX??0),.14+(m.wakeY??0),z+(m.wakeZ??0),m.id,t);
   }
  }
 }else for(const e of sim.field){
    const pct=e.age/e.life, f=(1-pct)*e.s;
    for(let i=0;i<7;i++){
      const a=i*2.399+e.j+e.age*.45, rr=.17+(.16+.10*i)*Math.min(1.8,.17+e.age*.49);
      const x=e.x+Math.cos(a)*rr, z=e.z+Math.sin(a)*rr;
      if(resident&&!inFrustum(x,1,z,1))continue;
      const y=.29+Math.sin(a*1.01)*.10+Math.min(1.07,e.age*.13)+i*.053;
      const size=.27+(i%3)*.12+Math.min(.50,e.age*.13);
      primitive(x,y,z,size,size*.52,size,i%3?'#b9ff63':'#e0f886',a,A,Math.min(.45,.19*f+.035*(1-pct))); A.at(-1)[7]=1;
    }
 }
 if(labOpen&&el('renderPass').value==='film'){
  for(const m of (sim.surface?.markers?.()??[]).slice(0,850)){
   if(m.level<=.008)continue;
   primitive(m.x,m.y+.012,m.z,.35,.022,.35,m.color||'#bcf476',0,A,Math.min(.7,.12+m.level*.8));A.at(-1)[7]=3;
  }
 }
 if(sim.jam>0)primitive(vent.x,.047,vent.z,1.78,.034,1.12,'#bc9ee9',0,A,.69);
 return [O,A];
}
let planes;
function inFrustum(x,y,z,r){if(!planes)return true;for(let i=0;i<24;i+=4)if(planes[i]*x+planes[i+1]*y+planes[i+2]*z+planes[i+3]<-r)return false;return true;}
function showMarker(id,txt,p,c,cam,impact=null){
 let n=markers.get(id);
 if(!n){
  n=document.createElement('span');
  n.caption=document.createElement('span');n.append(n.caption);
  if(impact){
   const a=document.createElement('span');a.className='impact-fill';
   n.meter=document.createElement('span');n.meter.className='impact-meter';
   n.meter.setAttribute('role','meter');n.meter.setAttribute('aria-valuemin','0');n.meter.setAttribute('aria-valuemax','100');
   n.meter.append(a);n.append(n.meter);n.fill=a;
  }
  el('markers').append(n);markers.set(id,n);
 }
 const v=project(p,cam.vp,canvas.clientWidth,canvas.clientHeight);
 n.style.left=v[0]+'px';n.style.top=v[1]+'px';n.className='tag '+c;
 if(n.caption.textContent!==txt)n.caption.textContent=txt;
 if(impact){
  n.dataset.state=impact.state;
  n.fill.style.transform='scaleX('+impact.ratio.toFixed(3)+')';
  n.meter.setAttribute('aria-valuenow',String(Math.round(100*impact.ratio)));
  n.meter.setAttribute('aria-label',id+': '+impact.label);
 }
 n.hidden=!inFrustum(p[0],p[1],p[2],.15);
}
function cast(){
 const result=[{...renderPlayer,cast:0,walking:Boolean(renderPlayer.moving)}];
 for(const [i,n] of renderStaff.entries()){
  if(n.mode==='out')continue;
  const seated=!(renderer.meta?.meshysStandingOnly&&renderer.meta.meshys.includes(i+1))&&n.mode==='desk'&&n.toolT<.6
   ?world.models.find(m=>m.name==='chair'&&Math.hypot(m.x-n.x,m.z-n.z)<.31):null;
  if(seated){
   const dir=seated.rot;
   result.push({...n,jamRemaining:sim.jam,cast:i+1,x:seated.x,z:seated.z,dir,seated:true});
  }else result.push({...n,jamRemaining:sim.jam,cast:i+1,walking:Boolean(n.moving)});
 }
 return result;
}
function showInteract(cam,target){
 const svg=el('interactionOutline'),btn=el('airToggle'),path=el('interactionPath');
 const p=outlineFor(sim,target),active=p&&!labOpen&&!el('pauseMenu').open&&!el('credits').open&&!el('reference').open;
 svg.toggleAttribute('hidden',!active);btn.hidden=!active;if(!active)return;
 const w=canvas.clientWidth,h=canvas.clientHeight,[x,y]=project(p.anchor,cam.vp,w,h);
 if(!inFrustum(...p.anchor,.2)||x<12||x>w-12||y<-50||y>h+24){svg.setAttribute('hidden','');btn.hidden=true;return;}
 const xy=hull(p.points.map(q=>project(q,cam.vp,w,h)));
 svg.setAttribute('viewBox','0 0 '+w+' '+h);path.setAttribute('points',xy.map(([a,b])=>a.toFixed(1)+','+b.toFixed(1)).join(' '));
 btn.style.left=Math.max(68,Math.min(w-68,x))+'px';btn.style.top=Math.max(85,Math.min(h-55,y))+'px';
 el('airToggleText').textContent=target.label;
}
function showLast(cam,last){
 const badge=el('lastBadge'),btn=el('locateLast'),hint=el('lastText');
 const active=last&&!labOpen&&!el('credits').open&&!el('reference').open;
 badge.hidden=!active;btn.hidden=!active;
 if(!active){leaveLocate();return;}
 btn.hidden=!(renderer instanceof PlateRenderer);
 hint.textContent=locateLast?'Back to player':'Locate '+last.name;
 btn.setAttribute('aria-pressed',String(locateLast));
 const w=canvas.clientWidth,h=canvas.clientHeight;
 const [x,y]=project([last.x,2.17,last.z],cam.vp,w,h);
 const p=locateMarker(x,y,w,h);
 badge.style.left=p.x+'px';badge.style.top=p.y+'px';
 badge.dataset.edge=p.offscreen?'yes':'no';
 el('lastArrow').style.transform='rotate('+p.angle+'deg)';
 el('lastLabel').textContent=last.name+(last.mode==='flee'?' · leaving':' · last inside');
}
function labels(cam){
 const {exit}=sim;
 for(const n of markers.values())n.hidden=true;
 const last=lastCoworker(renderStaff,sim.phase);
 showLast(cam,last);
 if(sim.phase!=='run'){showInteract(cam,null);return;}
 for(const [i,n] of renderStaff.entries()){
   const m=impactMeter(n,sim.jam);if(!m.visible)continue;
   const txt=n===last?'':m.state==='flee'?'Leaving':m.state==='check'?'Checking':m.state==='whiff'?'Caught a whiff':'';
   const seated=n.mode==='desk'&&n.toolT<.6&&!(renderer.meta?.meshys?.includes(i+1))&&world.models.some(k=>k.name==='chair'&&Math.hypot(k.x-n.x,k.z-n.z)<.31);
   const y=seated?1.43:renderer.meta?.meshys?.includes(i+1)?2.00:1.78;
   showMarker(n.name,txt,[n.x,y,n.z],'impact-tag',cam,m);
 }
 const item=pickupNear(sim);
 if(item)showMarker('item'+item.x,item.name,[item.x,.56,item.z],'good',cam);
 showMarker('me','YOU',[renderPlayer.x,1.63,renderPlayer.z],'player',cam);
 showMarker('exit','EXIT',[exit.x,2.52,exit.z],'good',cam);
 showInteract(cam,sim.interactionTarget());
}
function renderHUD(){
 const s=sim;
 el('pauseBtn').hidden=!activeCampaign||s.phase!=='run'||loadingFloor||labOpen;
 el('hud').hidden=s.phase==='intro';
 el('evac').textContent=s.departed+' / '+s.staff.length;
 const total=(campaign.score+points()).toLocaleString();
 if(el('comboScore').textContent!==total)el('comboScore').textContent=total;
 el('comboScoreBlock').hidden=total==='0';
 el('comboToast').hidden=performance.now()>=comboUntil;
 const tank=Math.max(0,Math.min(100,s.p.pressure));
 el('pressure').style.width=tank+'%';el('fuelRead').textContent=Math.round(tank)+'%';
 const releaseButton=el('release'),flow=Boolean(s.releaseActive);
 releaseButton.dataset.flow=flow?'on':s.releaseHeld?'empty':'off';
 releaseButton.setAttribute('aria-pressed',String(Boolean(s.releaseHeld)));
 const touchUI=coarse.matches||touchedControls;
 releaseButton.hidden=s.phase!=='run'||(learned.release&&!touchUI);
 releaseButton.classList.toggle('compact-action',learned.release);
 el('releaseText').textContent=learned.release?'':flow?'Releasing…':s.releaseHeld?'Tank empty':'Hold to release';
 setReleaseTone(flow&&!labOpen&&!el('credits').open,s.p.x/11,tank,s.releaseQuiet);el('sus').style.width=Math.min(100,s.p.suspicion)+'%';
 const boost=el('boostBtn');
 boost.hidden=s.phase!=='run'||(learned.boost&&(!touchUI||!s.stored));
 boost.classList.toggle('compact-action',learned.boost);
 el('held').textContent=learned.boost?'':s.stored?'Use '+s.stored.name:'Use power-up';
 boost.setAttribute('aria-label',s.stored?'Use '+s.stored.name:'Use power-up');
 const fan=s.deviceNear('fan');
 el('airTools').hidden=s.phase!=='run'||(!fan&&!s.carried);
 el('airRotate').hidden=!fan;el('airCarry').hidden=!fan&&!s.carried;
 el('airCarryText').textContent=s.carried?'Put fan down':'Move fan';
 const meal=periodLunch(campaign.index,s.lunch.id).name;
 if(el('meal').textContent!==meal)el('meal').textContent=meal;
 const effect=s.jam>0?' · Jammed '+Math.ceil(s.jam)+'s':s.quiet?' · '+s.quiet+' quiet':s.hot?' · '+s.hot+' boosted':'';
 el('notice').textContent=(s.t<s.msgUntil?s.msg:'')+effect;
 if(lunchTarget===null&&(s.phase==='loss'||s.phase==='win')&&activeCampaign){
   const won=s.phase==='win',hall=campaign.stage==='hallway',final=!hall&&campaign.index===TOTAL_FLOORS-1;
   const newDecade=won&&!hall&&!final&&isDecadeChange(campaign.index,campaign.index+1);
   el('end').hidden=false;
   el('endQuitBtn').disabled=loadingFloor;
   el('ending').textContent=won?(hall?'Hallway clear.':final?'Building clear.':'Floor clear.'):'Busted.';
   el('reselect').hidden=(won&&final)||newDecade;
   if(!loadingFloor){
     const after=won?(hall?'Back to Floor '+(campaign.index+1)+'.':final?'All 101 floors evacuated.':newDecade?'New decade: '+decadeLabel(campaign.index+1)+'. Pick up lunch before heading upstairs.':'Next stop: '+officeRoute(campaign.index+1).name+'.')
                    :hall?'Clear the hallway to get back into Floor '+(campaign.index+1)+'.':'Take the hallway route back to this office.';
     el('report').textContent=floorError||after;
     el('restart').textContent=won?(hall?'Return to office':final?'Start over':newDecade?'Lunch break':'Next floor'):(hall?'Retry hallway':'Go to hallway');
   }
 }
}
function applyAction(a){
 if(!sim||labOpen||el('credits').open||el('reference').open||el('pauseMenu').open)return;
 const power=a==='boost'&&sim.stored;
 if(sim.action(a)&&power)learnHint(learned,hintStorage,'boost');
}
function applyRelease(){if(sim)sim.setReleaseHeld(!labOpen&&!el('credits').open&&!el('pauseMenu').open&&(releaseKeys.size>0||releasePointers.size>0));}
function cancelRelease(){releaseKeys.clear();releasePointers.clear();sim?.setReleaseHeld(false,{cancel:true});setReleaseTone(false);}
let viewBeforeLocate=0;
function setView(level){
 locateLast=false;viewLevel=level;
 if(level&&sim)focus=[sim.p.x,.44,sim.p.z];
 const b=el('cinema'), current=CAMERA_VIEWS[level], next=CAMERA_VIEWS[nextView(level)];
 b.textContent='View: '+current;b.setAttribute('aria-label','View: '+current+'. Switch to '+next+' (Z)');
}
function cycleView(){setView(nextView(locateLast?viewBeforeLocate:viewLevel));}
function leaveLocate(){if(locateLast)setView(viewBeforeLocate);}
el('cinema').onclick=cycleView;
el('locateLast').onclick=()=>{
 const n=sim&&lastCoworker(sim.staff,sim.phase);
 if(!n||!(renderer instanceof PlateRenderer))return;
 if(locateLast){leaveLocate();return;}
 viewBeforeLocate=viewLevel;setView(2);locateLast=true;focus=[n.x,.72,n.z];
 el('locateLast').blur();
};
async function start(fromOriginal=false){
 if(!sim||loadingFloor)return;
 const resume=!activeCampaign&&saved;
 const old=campaign, oldSeed=shiftSeed;
 const importOriginal=fromOriginal===true&&!activeCampaign&&!resume;
 let next=resume?{index:saved.index,stage:saved.stage,seed:saved.seed,score:saved.score,cleared:saved.cleared}
     :activeCampaign?(lunchTarget??nextCampaign(campaign,sim.phase,points())):importOriginal?{...newCampaign(),index:2,cleared:2}:newCampaign();
 if(!resume&&(!activeCampaign||(activeCampaign&&sim.phase==='win'&&campaign.stage==='office'&&campaign.index===TOTAL_FLOORS-1))){
   shiftSeed=(Math.random()*4294967296)>>>0;next={...next,seed:shiftSeed};
 }else shiftSeed=next.seed;
 showAir=false;leaveLocate();
 unlockAudio();keys.clear();touch.clear();cancelRelease();
 loadingFloor=true;floorError='';el('restart').disabled=true;el('play').disabled=true;el('cancelLunch').disabled=true;
 try{
   if(old.index!==next.index||old.stage!==next.stage){
     el('restart').textContent='Taking the lift…';el('view').classList.add('floor-change');
     if(!matchMedia('(prefers-reduced-motion:reduce)').matches)await new Promise(r=>setTimeout(r,220));
     await switchFloor(next.index,next.stage);
     requestAnimationFrame(()=>el('view').classList.remove('floor-change'));
   }
   campaign=next;
   const floorSeed=(shiftSeed^officeRoute(next.index).shiftSeed)>>>0;
   sim.start(resume?saved.lunch:lunchChoice,floorSeed);
   if(resume){
     try{restoreCampaign(sim,saved);}catch(e){
       console.warn('Campaign snapshot could not be restored',e);
       sim.start(saved.lunch,floorSeed);
       campaign.score+=Math.max(0,Math.floor(saved.sim?.bonuses?.points??0)||0);
       if(saved.phase==='win'||saved.phase==='loss'){
         sim.phase=saved.phase;
         if(saved.phase==='win'){sim.staff.forEach(n=>n.mode='out');sim.departed=sim.staff.length;}
       }
       sim.event('click','Floor progress kept. This office has a new layout.');
     }
     setView(saved.view);
   }
   saved=null;activeCampaign=true;
   el('quitMessage').textContent='';
   el('start').hidden=true;el('end').hidden=true;el('originalProgress').hidden=true;lunchTarget=null;comboUntil=0;
   winSince=null;tickAcc=0;poses=readPoses();focus=[sim.p.x,.44,sim.p.z];coneTime=-1;coneCache=[];
   if(renderer instanceof PlateRenderer&&next.stage==='office'&&next.index<TOTAL_FLOORS-1){
     const plate=officeRoute(next.index+1).plate;
     if(plate!==officeRoute(next.index).plate)renderer.loadFloor(plate).catch(()=>{});
   }

 }catch(e){campaign=old;shiftSeed=oldSeed;el('view').classList.remove('floor-change');winSince=Infinity;console.warn(e);floorError='The next room could not load. Try again.';if(lunchTarget!==null||resume)el('lunchFloor').textContent=floorError;}
 finally{loadingFloor=false;el('restart').disabled=false;el('play').disabled=false;el('cancelLunch').disabled=false;}
 saveNow();
}
el('play').onclick=start;
el('restart').onclick=()=>{
 if(sim?.phase==='win'&&campaign.stage==='office'&&campaign.index<TOTAL_FLOORS-1&&isDecadeChange(campaign.index,campaign.index+1))openLunch();
 else start();
};
el('originalProgress').onclick=()=>start(true);
function openLunch(){
 if(loadingFloor||lunchTarget!==null||!['win','loss'].includes(sim?.phase))return;
 keys.clear();touch.clear();cancelRelease();
 lunchTarget=nextCampaign(campaign,sim.phase,points());
 const hall=lunchTarget.stage==='hallway',route=officeRoute(lunchTarget.index),newEra=isDecadeChange(campaign.index,lunchTarget.index);
 el('lunchFloor').textContent='FLOOR '+(lunchTarget.index+1)+' · '+decadeLabel(lunchTarget.index)+' · '+(hall?'HALLWAY RECOVERY':route.name);
 el('startHeading').textContent=newEra?'Lunch break.':'Pick your lunch.';
 el('startSummary').textContent=newEra?'New decade, new floor plan. Your lunch changes too.':'Choose a meal for the next attempt.';
 showLunchMenu(lunchTarget.index);
 el('play').textContent=hall?'Enter hallway':'Start office';
 el('cancelLunch').hidden=false;el('lunchChoices').hidden=false;el('lunchTip').hidden=false;
 el('end').hidden=true;el('start').hidden=false;
 lunchOptions.querySelector('input:checked')?.focus();
}
el('reselect').onclick=openLunch;
el('cancelLunch').onclick=()=>{
 if(loadingFloor||lunchTarget===null)return;
 lunchChoice=sim.lunch.id;
 const radios=lunchOptions.querySelectorAll('input');
 for(const radio of radios)radio.checked=radio.value===lunchChoice;
 el('lunchTip').textContent=sim.lunch.detail;
 const wasDecade=isDecadeChange(campaign.index,lunchTarget.index);
 lunchTarget=null;winSince=wasDecade?Infinity:null;
 el('start').hidden=true;el('end').hidden=false;
 (wasDecade?el('restart'):el('reselect')).focus();
};
el('mute').onclick=()=>{mute=!mute;setMuted(mute);el('mute').textContent=mute?'Sound off':'Sound on';el('mute').setAttribute('aria-pressed',mute);if(!mute)unlockAudio();};
for(const button of document.querySelectorAll('[data-credits]'))button.onclick=()=>{keys.clear();touch.clear();cancelRelease();el('credits').showModal();};
el('closeCredits').onclick=()=>el('credits').close();
function resetPlayInput(){
 keys.clear();touch.clear();cancelRelease();tickAcc=0;prev=performance.now();
}
function resumeTitle(snap){
 el('lunchFloor').textContent='CONTINUE · FLOOR '+(snap.index+1)+' · '+decadeLabel(snap.index)+' · '+(snap.stage==='hallway'?'HALLWAY RECOVERY':officeRoute(snap.index).name);
 el('startHeading').textContent='Clear the office.';
 el('startSummary').textContent='Pick up where you left off.';
 el('lunchChoices').hidden=true;el('lunchTip').hidden=true;el('cancelLunch').hidden=true;
 el('originalProgress').hidden=true;el('play').textContent='Resume campaign';
 el('start').hidden=false;
}
function openPause(){
 const pause=el('pauseMenu');
 if(!activeCampaign||loadingFloor||sim?.phase!=='run'||labOpen||pause.open||el('credits').open||el('reference').open)return;
 resetPlayInput();
 el('pauseFloor').textContent=el('floor').textContent;
 el('pauseMessage').textContent='';
 pause.showModal();el('continueBtn').focus();
}
function closePause(){
 if(!el('pauseMenu').open)return;
 resetPlayInput();
 el('pauseMenu').close();
 el('pauseBtn').focus();
}
function saveAndQuit(){
 if(!activeCampaign||loadingFloor||labOpen||!sim)return;
 resetPlayInput();
 const message=el(el('pauseMenu').open?'pauseMessage':'quitMessage');
 if(!saveNow()){
   winSince=Infinity;
   message.textContent='This browser blocked the save. Your game is still here. Allow site storage and try again.';
   return;
 }
 const snap=readCampaign(hintStorage);
 if(!snap){message.textContent='The save could not be read back. Your game is still here.';return;}
 saved=snap;activeCampaign=false;lunchTarget=null;winSince=null;comboUntil=0;
 sim.phase='intro';
 el('pauseMenu').close();el('end').hidden=true;el('pauseBtn').hidden=true;
 resumeTitle(snap);el('play').focus();
}
el('pauseBtn').onclick=openPause;el('continueBtn').onclick=closePause;
el('pauseQuitBtn').onclick=saveAndQuit;el('endQuitBtn').onclick=saveAndQuit;
el('pauseMenu').addEventListener('cancel',e=>{e.preventDefault();closePause();});

addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!e.repeat&&(el('pauseMenu').open||(activeCampaign&&sim?.phase==='run'&&!labOpen&&!el('credits').open&&!el('reference').open))){
  e.preventDefault();if(el('pauseMenu').open)closePause();else openPause();return;
 }
 if(el('pauseMenu').open||labOpen||el('credits').open||el('reference').open||e.target?.matches?.('input,select,textarea,[contenteditable]'))return;
 const isRelease=e.code==='Space'||e.key===' '||(e.key==='Enter'&&e.target===el('release'));
 if(isRelease&&sim?.phase==='run'){
   e.preventDefault();
   if(!e.repeat){releaseKeys.add(e.key==='Enter'?'Enter':'Space');applyRelease();unlockAudio();}
   return;
 }
 const k=e.key.toLowerCase();
 if(directions[k]){leaveLocate();e.preventDefault();keys.add(directions[k]);}
 if(!e.repeat&&k==='z'&&sim?.phase==='run'&&renderer instanceof PlateRenderer){e.preventDefault();cycleView();}
 if(!e.repeat&&k==='e'){e.preventDefault();applyAction('boost');}
 const airKey={f:'interact',r:'air-rotate',g:'air-carry'}[k];
 if(airKey&&!e.repeat&&sim?.phase==='run'){e.preventDefault();applyAction(airKey);}
 if(k==='v'&&!e.repeat&&sim?.phase==='run'){showAir=!showAir;sim.showAirUntil=0;}

});
addEventListener('keyup',e=>{
 const d=directions[e.key.toLowerCase()];if(d)keys.delete(d);
 if(e.code==='Space'||e.key===' '||e.key==='Enter'){
   if(releaseKeys.delete(e.key==='Enter'?'Enter':'Space'))e.preventDefault();
   applyRelease();
 }
});
addEventListener('blur',()=>{keys.clear();touch.clear();cancelRelease();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){keys.clear();touch.clear();cancelRelease();}});
const releaseControl=el('release');
releaseControl.onpointerdown=e=>{
 if(sim?.phase!=='run'||(e.pointerType==='mouse'&&e.button!==0))return;
 if(e.pointerType!=='mouse')touchedControls=true;
 e.preventDefault();releaseControl.setPointerCapture(e.pointerId);releasePointers.add(e.pointerId);applyRelease();unlockAudio();
};
releaseControl.onpointerup=e=>{if(releasePointers.delete(e.pointerId))applyRelease();};
releaseControl.onpointercancel=releaseControl.onlostpointercapture=e=>{
 if(!releasePointers.delete(e.pointerId))return;
 if(!releasePointers.size&&!releaseKeys.size)sim?.setReleaseHeld(false,{cancel:true});
 else applyRelease();
};
for(const [id,key] of [['airToggle','interact'],['airRotate','air-rotate'],['airCarry','air-carry']]){
 el(id).onclick=()=>{applyAction(key);el(id).blur();};
}
el('boostBtn').onclick=()=>{applyAction('boost');el('boostBtn').blur();};
document.querySelectorAll('[data-move]').forEach(n=>{
 n.onpointerdown=e=>{leaveLocate();if(e.pointerType!=='mouse')touchedControls=true;n.setPointerCapture(e.pointerId);touch.add(n.dataset.move);};
 n.onpointerup=n.onpointercancel=n.onlostpointercapture=()=>touch.delete(n.dataset.move);
});
function resize(v){const d=Math.min(devicePixelRatio,1.75),w=Math.max(4,Math.round(v.clientWidth*d)),h=Math.max(4,Math.round(v.clientHeight*d));if(v.width!==w)v.width=w;if(v.height!==h)v.height=h;}
function frame(now){
 try{
  const view=traceActive?traceCanvas:canvas;resize(view);
  const cinema=!labOpen&&!traceActive&&renderer instanceof PlateRenderer;
  const intro=cinema&&sim.phase==='intro'&&campaign.stage==='office';
  const aspect=view.width/view.height;
  const dt=Math.max(0,Math.min(.085,(now-prev)*.001));prev=now;
  const alive=!loadingFloor&&!el('pauseMenu').open&&!document.hidden&&!el('credits').open&&!el('reference').open&&(!labOpen||!heldFrame)&&sim.phase==='run';
  const c0=camera(aspect,true);
  if(alive){
   tickAcc+=dt;const get=k=>Number(keys.has(k)||touch.has(k));
   const x=get('right')-get('left'),z=get('down')-get('up'),u=[c0.u[0],c0.u[2]],l=Math.hypot(...u)||1;
   while(tickAcc>=TICK){
     poses=readPoses();
     sim.tick(TICK,{x:c0.r[0]*x-u[0]*z/l,z:c0.r[2]*x-u[1]*z/l});
     tickAcc-=TICK;
     if(sim.phase!=='run')break;
   }
  }else{tickAcc=0;poses=readPoses();}
  const fraction=alive?Math.min(1,tickAcc/TICK):1;
  renderPlayer=presentActor(poses?.p,sim.p,fraction);
  renderStaff=sim.staff.map((n,i)=>presentActor(poses?.staff[i],n,fraction));
  if(cinema&&viewLevel&&!intro){
   const last=locateLast?lastCoworker(renderStaff,sim.phase):null,target=last??renderPlayer;
   const easing=1-Math.exp(-12*dt);
   focus[0]+=(target.x-focus[0])*easing;focus[2]+=(target.z-focus[2])*easing;focus[1]=last ? .72 : .44;
  }
  const framing=intro?{center:[-1.8,.5,-1.6],zoom:aspect>1.25?1.48:1.03}:cinema&&viewLevel?{center:focus,zoom:viewZoom(viewLevel,aspect)}:null;
  const cam=framing?camera(aspect,labOpen||sim.phase!=='intro',framing):c0;
  if(resident)planes=resident.planes(cam.vp);
  if(activeCampaign&&lunchTarget===null&&sim.phase==='win'&&(campaign.stage==='hallway'||campaign.index<TOTAL_FLOORS-1)&&!labOpen&&!document.hidden&&!el('credits').open&&!el('reference').open){
   winSince??=now;if(now-winSince>=4300){
     if(campaign.stage==='office'&&isDecadeChange(campaign.index,campaign.index+1))openLunch();else start();
   }
  }else if(sim.phase==='win'&&winSince!==Infinity)winSince=null;
  if(traceActive){
   const mode=el('renderPass').value;trace.diagnostic=mode==='film'?'beauty':mode;
   refreshCast();
   trace.setVolume?.(sim.volume);trace.render(cam,...populate());
  }else if(renderer instanceof PlateRenderer){
   const last=locateLast?lastCoworker(renderStaff,sim.phase):null;
   const focal=!intro&&!labOpen&&sim.phase==='run'?(last?renderStaff.indexOf(last)+1:0):null;
   renderer.render(cam,...populate(true),cast(),sim.volume,focal);
  }
  else renderer.render(cam,...populate());
  labels(cam);renderHUD();
  if(labOpen)refreshLab();
  if(activeCampaign&&(sim.phase!==savedPhase||(sim.phase==='run'&&now-lastSaveTime>=5500)))saveNow();
  requestAnimationFrame(frame);
 }catch(e){
   if(traceActive){setModeFast('Path tracing stopped: '+String(e?.message||e).slice(0,160));requestAnimationFrame(frame);}
   else surfaceError(e);
 }
}
let propsJob;
function getProps(){return propsJob??=loadProps();}
function setModeFast(reason=''){
 traceActive=false;canvas.hidden=false;traceCanvas.hidden=true;el('renderMode').value='fast';
 el('labStatus').textContent=reason||'Play mode. Switch to path tracing to inspect light transport.';
 el('renderer').textContent=renderer?.mode+(resident&&!(renderer instanceof PlateRenderer)?' · Wasm cloud culling':'');
}
async function useTrace(){
 if(!sim||traceOpening)return;
 if(trace){enableTrace();return;}
 traceOpening=true;el('labStatus').textContent='Opening the WebGPU path tracer…';
 try{
  const {TraceRenderer}=await import('./trace.js');trace=await TraceRenderer.make(traceCanvas);
  const bank=await getProps();modelBank=bank;
  const models=!!(bank.desk&&bank.chair&&bank.reception),tw=activeLayout(models);
  trace.setScene(tw.S);
  if(models)await trace.addGeometry(placements(bank,tw.models));
  enableTrace();
 }catch(e){console.warn('Path tracing unavailable',e);trace=null;setModeFast('Path tracing unavailable here: '+String(e.message||e).slice(0,135));}
 finally{traceOpening=false;}
}
function enableTrace(){
 if(!labOpen||el('renderMode').value!=='trace')return;
 traceActive=true;traceCanvas.hidden=false;canvas.hidden=true;dirtyActors=true;
 trace.setStill?.(heldFrame);trace.reset?.();el('renderer').textContent=trace.mode;el('labStatus').textContent='Path tracing · accumulating the current view.';
}
function usesLocal(id){return Boolean(traceActive&&labOpen&&heldFrame&&localActor&&localPose===id);}
function refreshCast(){
 if(!trace?.setActorGeometry)return;
 const n=localPose==='player'?sim.p:sim.staff.find(m=>m.name===localPose&&m.mode!=='out');
 const key=localActor&&n&&heldFrame?localPose+':'+n.x+':'+n.z+':'+n.dir:'';
 if(!dirtyActors&&key===castPositionKey)return;
 castPositionKey=key;dirtyActors=false;
 const parts=key?placeLocalActor(localActor,{x:n.x,z:n.z,yaw:n.dir},poseParts):[];
 trace.setActorGeometry(parts);
}
let lastLabRefresh=0;
function refreshLab(){
 if(performance.now()-lastLabRefresh<180)return;lastLabRefresh=performance.now();
 const f=sim.surface?.stats?.(),v=sim.volume?.stats?.();
 el('filmLoad').textContent=Number(v?.film??f?.loaded??0).toFixed(3);el('filmCells').textContent=String(v?.active??f?.active??0);
 el('airMass').textContent=Number(v?.air??0).toFixed(3);el('outletMass').textContent=Number(v?.cleared??0).toFixed(3);
 if(el('odorLab').open){
  const current=sim.volume?.airAt(sim.p.x,sim.p.z,1.2)??[0,0,0];
  el('odorTotals').textContent='At player: '+Math.hypot(...current).toFixed(2)+' m/s (game) · porous load '+(v?.pore??0).toFixed(3)+' · returned to air '+(v?.returned??0).toFixed(3)+(v?.capacity?.enclosedGross?' · side room '+v.capacity.enclosedGross.toFixed(1)+' m³ ('+v.capacity.enclosedFree.toFixed(1)+' m³ free voxels)':'');
  el('noseReadings').textContent=sim.staff.map(n=>{
   const k=impactMeter(n,sim.jam),value=n.smellSignal??0;
   return n.name.padEnd(6)+'  '+value.toFixed(3).padStart(6)+'  '+String(Math.round(k.ratio*100)).padStart(3)+'%  '+k.label;
  }).join('\n');
 }
 if(traceActive&&trace.stats&&typeof trace.stats==='object'){
   const st=trace.stats;const samples=st.samples??st.spp??st.sampleCount;
   if(samples!==undefined)el('labStatus').textContent='Path tracing · '+samples+' spp'+(heldFrame?' · frame held':' · live');
 }
}
function setHeld(value){
 heldFrame=Boolean(value);dirtyActors=true;el('holdFrame').setAttribute('aria-pressed',heldFrame);
 el('holdFrame').textContent=heldFrame?'Frame held':'Playing';
 el('stepFrame').disabled=!heldFrame;trace?.setStill?.(heldFrame);
}
function openLab(value){
 if(!sim)return;labOpen=Boolean(value);document.body.classList.toggle('lab-open',labOpen);el('lab').hidden=!labOpen;el('labBtn').setAttribute('aria-expanded',labOpen);
 keys.clear();touch.clear();cancelRelease();if(labOpen){setHeld(true);el('renderMode').focus();}else{setModeFast();el('labBtn').focus();}
}
el('labBtn').onclick=()=>openLab(!labOpen);
el('closeLab').onclick=()=>openLab(false);
el('renderMode').onchange=e=>{if(e.target.value==='trace')useTrace();else setModeFast();};
el('renderPass').onchange=()=>{trace?.reset?.();};
el('holdFrame').onclick=()=>setHeld(!heldFrame);
el('stepFrame').onclick=()=>{if(sim&&heldFrame){if(sim.phase==='intro')sim.start();sim.stepFor(1);dirtyActors=true;trace?.reset?.();}};
el('testDose').onclick=()=>{if(sim){if(sim.phase!=='run')sim.start();sim.action('fart');if(heldFrame)sim.stepFor(.56);trace?.reset?.();}};
el('actorFile').onchange=async e=>{
 const file=e.target.files?.[0];if(!file)return;e.target.value='';
 const status=el('actorStatus');status.textContent='Reading the selected model in this tab…';
 try{
   const next=await loadLocalActor(file);const previous=localActor;
   localActor=next;localPose=el('actorTarget').value;dirtyActors=true;poseParts=[];previous?.dispose();
   status.textContent=next.triangles.toLocaleString()+' triangles · local only. '+(next.tintSlots.length?'Tint slots: '+next.tintSlots.join(', ')+'.':'No named tint slots.')+(!traceActive?' Enable path tracing to show the pose.':'');
 }catch(e){status.textContent=String(e?.message||e);}
};
el('actorTarget').onchange=e=>{if(localActor){localPose=e.target.value;dirtyActors=true;}};
el('actorTint').onclick=()=>{if(!localActor)return;try{tintLocalActor(localActor,{hair:el('actorHair').value,outfit:el('actorOutfit').value});dirtyActors=true;}catch(e){el('actorStatus').textContent=e.message;}};
el('actorRemove').onclick=()=>{localActor?.dispose();localActor=null;localPose=null;dirtyActors=true;poseParts=[];el('actorStatus').textContent='Local actor removed.';};
el('lookReference').onclick=()=>{const p=el('referenceImage');if(!p.getAttribute('src'))p.src='assets/lighting-reference.webp';el('reference').showModal();};
el('closeReference').onclick=()=>el('reference').close();
function surfaceError(e){
 console.error(e);el('renderer').textContent='Renderer stopped';el('notice').textContent='Reload to restart the scene.';
 if(!el('start').hidden){el('play').textContent='Renderer could not start';el('play').disabled=true;}
}
async function switchFloor(index,stage='office'){
 const hall=stage==='hallway', route=officeRoute(index);
 const next=hall?recoveryFloor(index):makeOffice(index,modelsLoaded);
 if(hall)next.lightRig={warm:[.78,.88,1],positions:[-7.3,.2,7.3].map(x=>[x,4.88,.6])};
 if(renderer instanceof PlateRenderer){
   await deadline(renderer.useFloor(hall?'recovery':route.plate),13000,'Floor images');
   renderer.setLighting(next);
 }
 renderer.setScene?.(next.S);
 if(renderer instanceof GpuRenderer&&modelsLoaded)renderer.rebuildGeometry(placements(modelBank,next.models));
 if(trace){
   const available=!!(modelBank?.desk&&modelBank.chair&&modelBank.reception);
   const tw=hall?recoveryFloor(index):makeOffice(index,available);
   trace.setScene(tw.S);trace.replaceGeometry(available?placements(modelBank,tw.models):[]);dirtyActors=true;
 }
 world=next;floorIndex=index;
 sim=new Office(world,(type,pan,opt)=>{
  if(type==='combo'){el('comboToast').textContent=(opt.count===3?'Triple':'Double')+' evacuation · +'+opt.bonus;comboUntil=performance.now()+4300;return;}
  if(type==='evacuate'&&sim.events.at(-1)?.message?.includes('making for'))return;
  if(type==='fart'){
   if(!labOpen)learnHint(learned,hintStorage,'release');
   if(opt?.quiet){if(!labOpen&&!el('credits').open)setReleaseTone(true,pan,sim.p.pressure,true);return;}
   if(sim.releaseHeld)return;
  }
  cue(type,pan);
 },{lunch:lunchChoice,shiftSeed});
 el('floor').textContent='Floor '+(index+1)+' / '+TOTAL_FLOORS+' · '+decadeLabel(index)+' · '+(hall?'Hallway recovery':route.name);
 el('cinema').hidden=!(renderer instanceof PlateRenderer);
 el('renderer').textContent=renderer.mode;
 poses=readPoses();
}
function deadline(promise,ms,name){
 let timer;
 return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(name+' timed out')),ms);})]).finally(()=>clearTimeout(timer));
}
async function boot(){
 // Optional frustum acceleration cannot block the menu.
 deadline(loadResident(),6500,'Optional WASM').then(value=>{resident=value;},e=>console.warn('Residen3d frustum unavailable',e));
 try{renderer=await deadline(PlateRenderer.make(canvas,officeRoute(0).plate),11000,'Office images');}catch(first){
  console.warn('Cinematic assets unavailable; trying native graphics',first);
  try{renderer=await deadline(GpuRenderer.make(canvas),5500,'WebGPU device');}catch(e){
   gpuFailed=e.message;console.warn('WebGPU fallback',e);
   const replacement=canvas.cloneNode(false);canvas.replaceWith(replacement);canvas=replacement;
   renderer=new CanvasRenderer(canvas);
  }
 }
 if(renderer instanceof GpuRenderer){
   modelBank=await deadline(getProps(),4500,'Office props').catch(()=>({}));
   modelsLoaded=Boolean(modelBank.desk&&modelBank.chair&&modelBank.reception);
   if(modelsLoaded){
     const c=el('assetCredits');c.textContent='Workstations and mesh-back chairs: ';
     const a=document.createElement('a');a.href='https://tevy.dev/models/office-desk';a.target='_blank';a.rel='noopener noreferrer';a.textContent='Tevy';c.append(a,' · CC0. Reception desk: ');
     const desk=document.createElement('a');desk.href='https://propcommons.github.io/propcommons/assets/mattashes/office-desk/v2/';desk.target='_blank';desk.rel='noopener noreferrer';desk.textContent='mattashes / Prop Commons';c.append(desk,' · CC0.');
   }
 }else {
  modelsLoaded=renderer instanceof PlateRenderer;
  if(modelsLoaded)document.body.classList.add('cinematic');
  if(modelsLoaded)el('assetCredits').textContent='Tevy workstations and mesh-back chairs and mattashes / PropCommons reception: CC0. Matter Lab supplies the granite maps. The cast includes original characters and baked renders of Jakov’s Meshy model.';
 }
 el('cinema').hidden=!(renderer instanceof PlateRenderer);
 await switchFloor(0);
 el('renderer').textContent=renderer.mode+(resident&&!(renderer instanceof PlateRenderer)?' · Wasm cloud culling':'');
 window.__office={get status(){return {mode:traceActive?trace.mode:renderer.mode,plate:renderer.plateName??null,resident:!!resident,phase:sim.phase,modelsLoaded,gpuFailed,departed:sim.departed,releaseHeld:sim.releaseHeld,releaseActive:sim.releaseActive,releaseQuiet:sim.releaseQuiet,lunch:sim.lunch.id,pressure:sim.p.pressure,paused:el('pauseMenu').open,floor:floorIndex+1,floors:TOTAL_FLOORS,stage:campaign.stage,era:decadeLabel(campaign.index),score:campaign.score+points()}},get ready(){return !!sim},snapshot:()=>JSON.parse(JSON.stringify({phase:sim.phase,t:sim.t,p:sim.p,staff:sim.staff.map(({name,mode,x,z,exposure,smellSignal,whiffT})=>({name,mode,x,z,exposure,smellSignal,whiffT})),field:sim.field.length,floor:world.id,lunch:sim.lunch.id,devices:sim.devices,door:sim.door,air:sim.volume?.stats()})),version:'2.2.1'};
 if(saved)resumeTitle(saved);
 el('originalProgress').hidden=!!saved||!learned.release;
 el('play').textContent=saved?'Resume campaign':'Start shift';el('play').disabled=false;prev=performance.now();requestAnimationFrame(frame);
}
export const startup=boot();
