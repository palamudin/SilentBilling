import {mkdir,writeFile} from 'node:fs/promises';
import {recoveryFloor} from '../../dist/building.js';
import {eraPlateWorlds} from '../../dist/era-world.js';
const directory=new URL('inputs/',import.meta.url);
await mkdir(directory,{recursive:true});
for(const w of eraPlateWorlds()){
  await writeFile(new URL(w.route.plate+'.json',directory),JSON.stringify(w));
}
await writeFile(new URL('recovery.json',directory),JSON.stringify(recoveryFloor(0)));
console.log('Exported eleven period layouts and the recovery lobby.');
