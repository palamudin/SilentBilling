import assert from 'node:assert/strict';
import {lunchMenu,decadeLabel,isDecadeChange,periodLunch} from './dist/era-lunch.js';
import {LUNCHES} from './dist/shift.js';
const names=new Set();
for(let i=0;i<=100;i++){
 const list=lunchMenu(i);
 assert.equal(list.length,3);
 assert.equal(decadeLabel(i),(1930+10*Math.min(9,Math.floor(i/10)))+'s');
 for(const [j,m] of list.entries()){
  for(const k of ['id','seconds','dose','air','film','recharge'])assert.equal(m[k],LUNCHES[j][k]);
  assert(m.note.length>20&&m.note.length<75);
  names.add(m.name);
 }
 assert.equal(periodLunch(i,'regular').id,'regular');
 if(i<100)assert.equal(isDecadeChange(i,i+1),(i%10===9&&i!==99));
}
assert.equal(names.size,30);
console.log('30 canteen choices with era copy and three unchanged mechanics profiles; nine decade breaks; Floor 101 stays in 2020s.');
