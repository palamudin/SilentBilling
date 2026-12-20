import assert from 'node:assert/strict';
import {Office} from './dist/sim.js';
import {OFFICE_COUNT,officeRoute,makeOffice,recoveryFloor} from './dist/building.js';
const signature=fn=>Array.from({length:OFFICE_COUNT},(_,i)=>fn(i));
assert.throws(()=>officeRoute(-1));
assert.throws(()=>officeRoute(101));
assert.equal(new Set(signature(i=>officeRoute(i).id)).size,101);
assert.equal(new Set(signature(i=>officeRoute(i).name)).size,101);
assert.equal(new Set(signature(i=>officeRoute(i).shiftSeed)).size,101);
const variants=new Set(signature(i=>JSON.stringify(makeOffice(i).people.map(n=>[n.x,n.z,n.look,n.tool]))));
assert.equal(variants.size,101);
function check(world,npcRadius=.13){
 const office=Object.assign(Object.create(Office.prototype),{c:world.colliders,exit:world.exit,door:world.room?.door});
 assert(office.walkable(world.spawn.x,world.spawn.z,.24),world.route.name+' spawn');
 for(const p of world.people){
  assert(office.walkable(p.x,p.z,npcRadius),world.route.name+' '+p.name+' standing');
  const path=office.plan(p.x,p.z);
  let last=path.at(-1);
  assert.deepEqual(last,[world.exit.x,world.exit.z],world.route.name+' '+p.name+' exit');
  for(let j=0;j<path.length-1;j++)assert(office.walkable(...path[j],.13,true),world.route.name+' '+p.name+' route');
 }
}
for(let i=0;i<101;i++){check(makeOffice(i,true));check(recoveryFloor(i));}
for(let index=0;index<=1;index++){
 const w=recoveryFloor(index),sim=new Office(w,undefined,{solver:'legacy'});
 sim.phase='run';
 for(const n of sim.staff){n.mode='flee';n.path=sim.plan(n.x,n.z);n.pt=0;}
 for(let i=0;i<600&&sim.phase==='run';i++)sim.tick(.02,{x:0,z:0});
 assert.equal(sim.departed,3);
 assert.equal(sim.phase,'win');
}
console.log('101 named/seeded offices and 101 recovery routes pass NPC/exit/collider checks; both lobby spawns simulate full 3/3 evacuation.');
