import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {eraRoute} from './dist/era-world.js';
const assets=new URL('./dist/assets/cinematic/',import.meta.url);
const pixelDims=(b)=>{
  assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WEBP');
  const mode=b.toString('ascii',12,16);
  if(mode==='VP8 ')return [b.readUInt16LE(26)&0x3fff,b.readUInt16LE(28)&0x3fff];
  if(mode==='VP8X')return [1+b.readUIntLE(24,3),1+b.readUIntLE(27,3)];
  throw new Error('Unexpected WebP encoding: '+mode);
};
test('all campaign routes have eleven distinct 1920-wide beauty/depth pairs',()=>{
 const routes=new Set(Array.from({length:101},(_,i)=>eraRoute(i).plate));
 assert.equal(routes.size,11);
 const pairs=new Set();
 for(const name of routes){
  const b=readFileSync(new URL(name+'.webp',assets)),d=readFileSync(new URL(name+'-depth.png',assets));
  assert.equal(d.toString('hex',0,8),'89504e470d0a1a0a');
  assert.deepEqual(pixelDims(b),[1920,1280]);
  assert.deepEqual([d.readUInt32BE(16),d.readUInt32BE(20)],[1920,1280]);
  assert(b.length>50000&&d.length>120000);
  pairs.add(createHash('sha256').update(b).digest('hex'));
 }
 assert.equal(pairs.size,11,'no repeated image passed off as a new decade');
});
