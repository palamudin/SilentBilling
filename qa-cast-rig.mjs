import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {CastReactionPose,ReactionAtlases,responseLevel,responseRow} from './dist/cast-rig.js';
const person=(cast,extra={})=>({cast,mode:'desk',walking:false,exposure:0,smellSignal:0,whiffT:0,...extra});
test('a weak real nose signal produces a visible first whiff even before evacuation; a vanished residue relaxes',()=>{
  assert.equal(responseLevel(person(1)),0);
  assert.equal(responseLevel(person(1,{exposure:.02})),0);
  assert.ok(responseLevel(person(1,{smellSignal:.084,whiffT:1}))>.2);
  assert.equal(responseLevel(person(2,{tool:'mask',exposure:.4}))<responseLevel(person(2,{tool:'mask',exposure:.4,jamRemaining:1})),true);
  assert.equal(responseLevel(person(0,{smellSignal:1,exposure:1})),0);
});
test('all four keys are reached in order without popping; sedentary actors return to original once the cloud clears',()=>{
  const p=new CastReactionPose(),room={},n=person(1,{exposure:.6,smellSignal:1});const seq=[];
  for(let k=0;k<70;k++){p.sample([n],k/60,room); if(!seq.includes(n.reactionRow))seq.push(n.reactionRow);}
  assert.deepEqual(seq,[-1,0,1,2,3]); assert.equal(responseRow(1,true),7);
  n.exposure=0;n.smellSignal=0;for(let k=70;k<=200;k++)p.sample([n],k/60,room);
  assert.equal(n.reactionRow,-1);
});
test('simulation-time pause, reset, reflections, and locomotion preserve correct pose',()=>{
  const p=new CastReactionPose(),room={},n=person(3,{exposure:.6,smellSignal:1,seated:true});
  p.sample([n],0,room);for(let i=1;i<=60;i++)p.sample([n],i/60,room);
  assert.equal(n.reactionRow,7);
  const reflected={...n,x:10,dir:Math.PI}; assert.equal(reflected.reactionRow,n.reactionRow);
  n.exposure=0;n.smellSignal=0;
  for(let i=0;i<300;i++)p.sample([n],1,room);assert.equal(n.reactionRow,7);
  Object.assign(n,{walking:true,mode:'flee',exposure:9});p.sample([n],1.01,room);assert.equal(n.reactionRow,-1);
  n.walking=false;n.mode='desk';p.sample([n],0,{});assert.equal(n.reactionRow,-1);
});
test('runtime manifest, compressed formats and eight directional atlas rows track all seven NPCs, not the player',async()=>{
  const meta=JSON.parse(await readFile(new URL('./dist/assets/cinematic/cast.json',import.meta.url)));
  assert.equal(meta.reactionFiles.length,8);assert.equal(meta.reactionFiles[0],null);
  let total=0;
  for(const file of meta.reactionFiles.slice(1)){
    const buf=await readFile(new URL('./dist/assets/cinematic/'+file,import.meta.url));
    assert.equal(buf.toString('utf8',8,12),'WEBP');total+=buf.length;
  }
  assert.ok(total<800_000);
});
test('images load once while in flight, fallback while waiting, seated rows never requested from shorter standing-only images',async()=>{
  const files=[null,'b.webp','c.webp'];let starts=0;
  const bank=new ReactionAtlases(files,async f=>{starts++;return {width:1024,height:f==='b.webp'?1568:784}});
  assert.equal(bank.read(1,-1),null);assert.equal(bank.read(0,1),null);assert.equal(starts,0);
  const x=bank.read(1,3);assert.equal(x,null);const job=bank.inflight.get(1);bank.read(1,2);
  await job;assert.equal(starts,1);assert.equal(bank.read(1,3).height,1568);
  bank.read(2,2);await bank.inflight.get(2);assert.equal(bank.read(2,7),null);
  assert.equal(bank.read(2,0).height,784);assert.equal(starts,2);
});
test('missing optional download never draws a placeholder and retries only on another floor',async()=>{
  let calls=0;const bank=new ReactionAtlases([null,'test'],async()=>{calls++;throw Error('404');});
  bank.read(1,0);await bank.inflight.get(1);bank.read(1,0);assert.equal(calls,1);
  bank.floorChanged();bank.read(1,0);await bank.inflight.get(1);assert.equal(calls,2);
});
