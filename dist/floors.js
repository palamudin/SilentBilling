import * as level1 from './world.js';
import * as level2 from './world-floor2.js';
import {roomFor} from './rooms.js';

export const floors=Object.freeze([
 {id:'north',name:'North office',...level1,spawn:{x:-9.83,z:3.10,dir:1.55}},
 {id:'studio',name:'Studio annex',...level2,plate:'floor2'},
].map(Object.freeze));

export function makeFloor(index,models=false){
 const {id,makeWorld,spawn,people,powerups,vent,supply,exhaust,exit}=floors[index];
 const w=makeWorld(models);
 // Preserve material placement in the air solver even when rendering uses the
 // emergency box fallback and the detailed workstation geometries are absent.
 w.filmModels=models?w.models:makeWorld(true).models;
 const room=roomFor(id);
 if(room){
  // Replace the collider of the already drawn western glass divider with
  // the room-height envelope, rather than making two parallel boundaries.
  w.colliders=w.colliders.filter(c=>!(Math.abs(c.x-room.x0)<.02&&c.z<-3&&c.w<.25));
  w.colliders.push(...room.w);
 }
 return {...w,id,spawn,people,powerups,exit,room,air:{vent,supply,exhaust}};
}

export const nextFloor=(index,phase)=>phase==='win'?(index+1)%floors.length:index;

// A meal change is not Start over. After an intermediate win choose the
// next floor's lunch; after the final win it replays that floor.
export function lunchFloor(index,phase){
 return phase==='win'?Math.min(index+1,floors.length-1):index;
}
