import test from 'node:test';
import assert from 'node:assert/strict';
import {Office} from './dist/sim.js';
import {makeFloor} from './dist/floors.js';
import {noticeStep,smellTolerance} from './dist/perception.js';
import {RoomVolume} from './dist/volume.js';
import {SurfaceFilm,tuneStench} from './dist/stench.js';

const run=(index,dose,baseline)=>{
 const o=new Office(makeFloor(index,true),()=>{},{nose:baseline?'baseline':undefined});
 o.start('regular',19);
 const n=o.staff.find(c=>c.name==='Ari');
 for(const a of o.staff)if(a!==n)a.mode='out';
 assert(o.volume.release(n.x-.65,n.z-.55,dose/7.3));
 let notice=null,flee=null,max=0;
 for(let i=0;i<1500;i++){
  o.tick(.02);
  if(n.whiffT>0&&notice===null)notice=o.t;
  max=Math.max(max,n.exposure);
  if(n.mode==='flee'){flee=o.t;break;}
 }
 assert.equal(o.p.suspicion,0,'smell alone is not source attribution');
 assert(Math.abs(o.volume.stats().balance)<1e-6);
 return {notice,flee,max};
};

test('Ari notices a small pulse, but leaves only from a sustained one',()=>{
 for(const floor of [0,1]){
  const weak=run(floor,3,false),former=run(floor,7.3,true),current=run(floor,7.3,false);
  assert(weak.notice<.8&&weak.flee===null);
  assert(former.flee===null);
  assert(current.notice<.8&&current.flee>=1.1&&current.flee<4);
  console.log('Office',floor+1,{weak,former,current});
 }
});
test('one brief faint whiff is not an evacuation, and repeated exposure can accumulate',()=>{
 const n={exposure:0,tool:null},single={exposure:0,tool:null};
 for(let i=0;i<100;i++)noticeStep(single,i<12?.13:0,.02);
 assert(single.exposure<smellTolerance(single,false)*.10);
 let noticed=0;
 for(let i=0;i<250;i++){const x=noticeStep(n,i%25<12?.17:0,.02);if(x.first)noticed++;}
 assert(noticed>1);assert(n.exposure>single.exposure+.19);
});
test('porous reservoir slowly returns tracer without creating mass or alerting a sealed neighbor',()=>{
 const box={colliders:[],models:[]};
 const cfg=tuneStench({exhaustGain:0});
 const make=()=>new RoomVolume(box,()=>[0,0],new SurfaceFilm(box,[],[],cfg),cfg);
 const loaded=make(),clean=make();
 const c=loaded.surface.cells.find(c=>c.material==='carpet'&&Math.abs(c.x-2)<.5&&Math.abs(c.z-4)<.5);
 const origin=[c.x,c.z];
 assert(loaded.release(...origin,1));
 for(let i=0;i<90;i++)loaded.advance(.1,true);
 const before=loaded.stats();
 assert(before.pore>.02);
 assert(Math.abs(before.balance)<1e-6);
 // Controlled purge of airborne tracer only; keep the material's history.
 loaded.mass.fill(0);loaded.warm.fill(0);loaded.previousMass.fill(0);loaded.cleaned+=before.air;
 for(let i=0;i<80;i++){loaded.advance(.1,true);clean.advance(.1,true);}
 const end=loaded.stats();
 assert(end.air>.01&&end.returned>before.returned);
 assert(end.pore>0&&Math.abs(end.balance)<1e-6);assert.equal(clean.stats().air,0);
 console.log('Loaded vs clean after purge:',{surfaceFilm:before.surfaceFilm,pore:before.pore,newAir:end.air,cleanAir:clean.stats().air,returned:end.returned-before.returned});
 const o=new Office(makeFloor(0,true));o.start();o.door.open=false;o.volume.airDirty=true;
 const d=o.door;
 const sensor={x:d.x,z:d.z+.8,dir:0,mode:'desk',exposure:0};
 assert(o.volume.release(d.x,d.z-.85));
 // Test through same air topology but no NPCs can open the sealed door.
 for(let i=0;i<100;i++)o.volume.advance(.1,false);
 assert(o.volume.at(sensor.x,sensor.z,1.2)<.001);
});
