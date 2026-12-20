import test from 'node:test';
import assert from 'node:assert/strict';
import {floors,makeFloor,nextFloor,lunchFloor} from './dist/floors.js';
import {Office} from './dist/sim.js';
import {presentActor,poseOf,strideFrame,TICK} from './dist/motion.js';

test('real floor layouts and resets; loss retries and wins advance, not vice versa',()=>{
 assert.equal(nextFloor(0,'loss'),0);assert.equal(nextFloor(0,'win'),1);
 assert.equal(nextFloor(1,'loss'),1);assert.equal(nextFloor(1,'win'),0);
 const a=makeFloor(0,true),b=makeFloor(1,true);
 assert.notDeepEqual(a.colliders,b.colliders);
 assert.notDeepEqual(a.air,b.air);
 for(const [i,layout] of [a,b].entries()){
  const o=new Office(layout);o.start();
  assert.equal(o.p.x,floors[i].spawn.x);assert.equal(o.p.z,floors[i].spawn.z);
  assert(o.walkable(o.p.x,o.p.z));assert.equal(o.departed,0);assert.equal(o.volume.stats().air,0);
  for(const n of o.staff){n.mode='flee';n.path=o.plan(n.x,n.z);}
  o.stepFor(16);
  assert.equal(o.departed,o.staff.length);assert.equal(o.phase,'win');
 }
});

test('collision-resolved positions interpolate and every walk pose is reachable',()=>{
 const o=new Office(makeFloor(1,true));o.start();
 let before=poseOf(o.p);
 o.tick(TICK,{x:1,z:0});
 assert(o.p.moving);
 let half=presentActor(before,o.p,.5);
 assert(half.x>before.x&&half.x<o.p.x);
 assert(half.walk>before.walk&&half.walk<o.p.walk);
 assert(Math.abs(presentActor({x:0,z:0,dir:3.1,walk:0},{x:1,z:0,dir:-3.1,walk:1},.5).dir-Math.PI)<1e-6);
 for(let i=0;i<8;i++)assert.equal(strideFrame(i*Math.PI/4,8),i);
 for(let i=0;i<80;i++)o.tick(TICK,{x:-1,z:0});
 const blocked=poseOf(o.p);
 o.tick(TICK,{x:-1,z:0});
 assert.equal(o.p.x,blocked.x);assert.equal(o.p.walk,blocked.walk);assert.equal(o.p.moving,false);
});

test('lunch retry never drops floor progress; Start over still does',()=>{
 assert.equal(lunchFloor(0,'loss'),0);
 assert.equal(lunchFloor(1,'loss'),1);
 assert.equal(lunchFloor(0,'win'),1);
 assert.equal(lunchFloor(1,'win'),1);
 assert.equal(nextFloor(1,'win'),0);
 const retry=new Office(makeFloor(lunchFloor(1,'loss'),true));
 retry.start('heavy',917);
 assert.equal(retry.geometry.id,'studio');
 assert.equal(retry.lunch.id,'heavy');
});
