// Fixed simulation; fractional presentation between the latest two poses.
export const TICK=1/60;
const lerp=(a,b,t)=>a+(b-a)*t;
const turn=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
export const poseOf=({x,z,dir,walk,moving})=>({x,z,dir,walk,moving});
export function presentActor(before,after,t){
 if(!before||!after)return after;
 const d=turn(before.dir,after.dir);
 return {...after,x:lerp(before.x,after.x,t),z:lerp(before.z,after.z,t),walk:lerp(before.walk,after.walk,t),dir:before.dir+d*t};
}
export function strideFrame(phase,n){
 return (Math.floor(phase*n/(2*Math.PI)+.5)%n+n)%n;
}
