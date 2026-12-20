import {mkdir,writeFile} from 'node:fs/promises';
import {eraPlateWorlds} from '../../dist/era-world.js';
const directory=new URL('inputs/',import.meta.url);
await mkdir(directory,{recursive:true});
for(const w of eraPlateWorlds()){
  await writeFile(new URL(w.route.plate+'.json',directory),JSON.stringify(w));
}
console.log('Exported all eleven registered era plates.');
