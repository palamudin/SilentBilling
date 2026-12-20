import assert from 'node:assert/strict';
import {Office} from './dist/sim.js';
import {ERAS,eraRoute,eraFor,makeEraOffice,eraPlateWorlds} from './dist/era-world.js';
for(let i=0;i<=100;i++){
 const w=makeEraOffice(i), s=Object.assign(Object.create(Office.prototype),{c:w.colliders,exit:w.exit,door:{...w.room.door}});
 assert.equal(w.people.length,7);
 assert.ok(w.route.plate.startsWith(eraFor(i).plate));
 assert.deepEqual(w.route,eraRoute(i));
 assert.ok(s.walkable(w.spawn.x,w.spawn.z,.24));
 assert.ok(!s.walkable(w.room.door.x,w.room.door.z,.14));
 assert.ok(s.walkable(w.room.door.x,w.room.door.z,.14,true));
 for(const n of w.people){
  assert.ok(s.walkable(n.x,n.z,.13),i+' '+n.name);
  const path=s.plan(n.x,n.z);
  assert.deepEqual(path.at(-1),[w.exit.x,w.exit.z],i+' '+n.name);
 }
}
const worlds=eraPlateWorlds();
assert.equal(new Set(worlds.map(w=>JSON.stringify(w.colliders))).size,11);
for(const w of worlds){
 const s=new Office(w,undefined,{solver:'legacy'});s.phase='run';
 for(const n of s.staff){n.mode='flee';n.path=s.plan(n.x,n.z);}
 for(let j=0;j<1100&&s.phase==='run';j++)s.tick(.02,{x:0,z:0});
 console.log(w.id,s.phase,s.departed,s.staff.filter(n=>n.mode!=='out').map(n=>[n.name,n.x,n.z,n.path[n.pt]]));
 assert.equal(s.departed,7);
}
