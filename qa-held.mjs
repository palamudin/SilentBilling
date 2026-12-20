import assert from 'node:assert/strict';
import {Office,RELEASE} from './dist/sim.js';
import {makeWorld} from './dist/world.js';
const close=(a,b,tol=1e-8)=>assert(Math.abs(a-b)<tol,`${a} != ${b}`);
const world=makeWorld(true);
function time(o,n,cmd={}){
 for(let i=0;i<n&&o.phase==='run';i++)o.tick(.02,cmd);
}
function dose(o){const s=o.volume.stats();return s.emitted+s.queued;}
const tally=o=>o.events.filter(e=>e.kind==='fart').length;
const flow=new Office(world);
flow.start();flow.setReleaseHeld(true);
time(flow,5);assert.equal(flow.releaseActive,true);
close(flow.p.pressure,97-RELEASE.pressurePerSec*.1);
close(dose(flow),.1*RELEASE.pressurePerSec*RELEASE.dosePerPressure);
assert.equal(flow.volume.sources.length,0);
time(flow,120);
assert.equal(flow.p.pressure,0);assert.equal(flow.releaseActive,false);assert(flow.releaseHeld);
close(dose(flow),97*RELEASE.dosePerPressure);
time(flow,200);assert.equal(flow.p.pressure,0);assert.equal(tally(flow),1);
close(dose(flow),97*RELEASE.dosePerPressure);
flow.setReleaseHeld(false);
time(flow,20);close(flow.p.pressure,8.3*.4);assert(!flow.releaseActive);
flow.setReleaseHeld(true);time(flow,3);flow.setReleaseHeld(false);time(flow,7);
close(dose(flow),(97+.06*RELEASE.pressurePerSec)*RELEASE.dosePerPressure);
assert.equal(tally(flow),2);
assert(Math.abs(flow.volume.stats().balance)<1e-6);

const tap=new Office(world);
tap.start();
tap.setReleaseHeld(true);tap.setReleaseHeld(false);time(tap,5);
close(dose(tap),.02*RELEASE.pressurePerSec*RELEASE.dosePerPressure);
assert.equal(tally(tap),1);
const was=dose(tap);
tap.setReleaseHeld(true);tap.setReleaseHeld(false,{cancel:true});time(tap,5);
close(dose(tap),was);assert.equal(tally(tap),1);

const boosted=new Office(world);boosted.start();boosted.hot=2;boosted.quiet=2;
boosted.setReleaseHeld(true);time(boosted,20);
assert.equal(boosted.hot,1);assert.equal(boosted.quiet,1);assert.equal(tally(boosted),1);
close(dose(boosted),.4*RELEASE.pressurePerSec*RELEASE.dosePerPressure*1.55);
boosted.start();assert.equal(dose(boosted),0);assert(!boosted.releaseHeld&&!boosted.releaseActive);

const moved=new Office(world);moved.start();moved.setReleaseHeld(true);
time(moved,30,{x:.9,z:0});moved.setReleaseHeld(false);time(moved,5);
assert(moved.p.x>-9.83+1.20);assert.equal(tally(moved),1);
assert(!moved.releaseActive);
close(dose(moved),.6*RELEASE.pressurePerSec*RELEASE.dosePerPressure);
const occupied=moved.volume.markers(250).filter(m=>m.amount>.025);
assert(occupied.length>25&&Math.min(...occupied.map(m=>m.x))<-9.2&&Math.max(...occupied.map(m=>m.x))>-8.25,'moving player lays a trail across cells');
console.log('Hold drains to zero and stops, release recharges, taps meter proportionally, blur cancels, power-ups/cue once, moving source lays a 3D trail, and injected dose balances.');
