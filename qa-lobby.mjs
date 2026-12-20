import assert from "node:assert/strict";
import {Office} from './dist/sim.js';
import {recoveryFloor} from './dist/building.js';
const sim=new Office(recoveryFloor(0),undefined,{solver:'volume'});
sim.phase='run';
for(const n of sim.staff){
 if(n.mode==='flee'||n.mode==='out')continue;
 // Position a test emitter behind the current fixed desk-mode heading. This
 // verifies odor/reaction/evacuation, not player movement or item collection.
 const candidates=[1.6,1.75,1.9,2.1,1.42].flatMap(r=>[0,-.28,.28,-.55,.55].map(d=>[n.x-r*Math.sin(n.dir+d),n.z-r*Math.cos(n.dir+d)]));
 const p=candidates.find(([x,z])=>sim.walkable(x,z,.24)&&sim.line(x,z,n.x,n.z,true)&&sim.staff.every(q=>q.mode==='out'||!sim.canSee(q,x,z,3.75)));
 if(!p)throw Error('No safe setup for '+n.name);
 [sim.p.x,sim.p.z]=p;
 sim.jam=12;sim.p.pressure=100;sim.quiet=2;
 sim.setReleaseHeld(true);
 for(let j=0;j<109&&n.mode==='desk';j++)sim.tick(.02,{x:0,z:0});
 sim.setReleaseHeld(false);
 for(let j=0;j<410&&n.mode==='desk';j++)sim.tick(.02,{x:0,z:0});
 console.log(n.name,n.mode,n.exposure,Math.round(sim.p.suspicion));
}
for(let i=0;i<600&&sim.phase==='run';i++)sim.tick(.02,{x:0,z:0});
assert.equal(sim.departed,3);
assert.equal(sim.phase,'win');
assert.equal(sim.p.suspicion,0);
console.log('Actual 3D odor -> exposure -> flee -> win; zero suspicion.');
