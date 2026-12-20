import assert from 'node:assert/strict';
import {Office} from './dist/sim.js';
import {makeEraOffice,eraPlateWorlds} from './dist/era-world.js';
for(const w of eraPlateWorlds()){
 const sample=(open)=>{
  const s=new Office(makeEraOffice(w.route.index));s.start('regular',123);
  const {room}=s.geometry,v=s.volume,x=s.door.x,z=room.z1-.72;
  s.door.open=open;
  assert(v.release(x,z,1,.55),w.id+' playable source');
  for(let i=0;i<105;i++)v.advance(.1);
  const st=v.stats();assert(Math.abs(st.balance)<2e-6);
  let inAir=0;
  for(let i=0;i<v.mass.length;i++)if(v.inRoom(v.cells[i][0],v.cells[i][2]))inAir+=v.mass[i];
  return {out:st.air-inAir,inAir,volume:st.capacity.enclosedGross,devices:s.devices.length};
 };
 const closed=sample(false),open=sample(true);
 assert(closed.volume>=50&&closed.volume<=105);
 assert(closed.devices>=1);
 assert(open.out>closed.out+.09,[w.id,closed.out,open.out].join(' '));
 assert(closed.inAir>open.inAir,w.id+' closed room traps game tracer');
 console.log(w.id,w.route.name,closed.volume.toFixed(1)+' m³',closed.out.toFixed(3)+' closed',open.out.toFixed(3)+' open');
}
