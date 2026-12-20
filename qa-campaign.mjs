import assert from 'node:assert/strict';
import {Office} from './dist/sim.js';
import {makeOffice,recoveryFloor} from './dist/building.js';
import {TOTAL_FLOORS,newCampaign,nextCampaign,readCampaign,writeCampaign,restoreCampaign,SAVE_KEY} from './dist/campaign.js';
const memory=new Map(),storage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
let c={...newCampaign(),seed:45881};
for(let i=0;i<TOTAL_FLOORS;i++){
 assert.equal(c.index,i);
 const hall=nextCampaign(c,'loss',100);
 assert.equal(hall.stage,'hallway');
 assert.equal(hall.index,i);
 assert.equal(nextCampaign(hall,'loss').index,i);
 const back=nextCampaign(hall,'win',200);
 assert.equal(back.stage,'office');assert.equal(back.index,i);
 assert.equal(back.score,c.score+300);
 if(i===TOTAL_FLOORS-1){assert.deepEqual(nextCampaign(back,'win'),newCampaign());break;}
 c=nextCampaign(back,'win');
 assert.equal(c.cleared,i+1);
}
function roundtrip(c,phase){
 const w=c.stage==='office'?makeOffice(c.index,true):recoveryFloor(c.index);
 const a=new Office(w);a.start('heavy',22);
 a.p.suspicion=14;
 a.staff[0].mode='out';a.staff[0].evacuatedBy=1;a.staff[0].comboCounted=true;a.departed=1;
 a.releaseId=1;a.combos.set(1,1);
 a.quiet=1;a.p.x=w.spawn.x+.18;a.setReleaseHeld(true);
 for(let i=0;i<18;i++)a.tick(.02);
 if(a.door){a.door.open=false;a.volume.airDirty=true;}
 a.phase=phase;
 assert(writeCampaign(storage,c,a,2));
 const s=readCampaign(storage);assert(s);
 assert.equal(s.cleared,c.index);assert.equal(s.view,2);assert.equal(s.score,c.score);
 const b=new Office(w);b.start(s.lunch,22);restoreCampaign(b,s);
 assert.equal(b.phase,phase);assert.equal(b.departed,a.departed);
 assert.equal(b.staff[0].comboCounted,true);assert.deepEqual(b.p,a.p);
 assert.equal(b.lunch.id,'heavy');assert.equal(b.door?.open,a.door?.open);
 assert.equal(b.releaseHeld,false);
 for(const k of ['mass','warm','pore','pending','previousMass','wake'])assert.deepEqual(a.volume[k],b.volume[k]);
 assert.deepEqual(a.surface.film,b.surface.film);
 assert.equal(b.volume.tags.size,a.volume.tags.size);
 a.setReleaseHeld(false,{cancel:true});
 if(phase==='run')for(let i=0;i<18;i++){
   a.tick(.02);b.tick(.02);
   assert.deepEqual(a.volume.mass,b.volume.mass);
   assert.deepEqual(a.staff.map(n=>n.exposure),b.staff.map(n=>n.exposure));
 }
 console.log(c.stage+' Floor '+(c.index+1)+' '+phase+' restored; '+memory.get(SAVE_KEY).length+' serialized characters.');
}
roundtrip({index:57,stage:'office',seed:418,score:7300,cleared:57},'run');
roundtrip({index:64,stage:'hallway',seed:418,score:7300,cleared:64},'run');
roundtrip({index:39,stage:'office',seed:418,score:7300,cleared:39},'loss');
memory.set(SAVE_KEY,'{broken');assert.equal(readCampaign(storage),null);
assert(!writeCampaign(null,newCampaign(),null,0));
console.log('All 101 office/hallway transitions, last-floor reset, same-floor recovery and invalid save handled.');
