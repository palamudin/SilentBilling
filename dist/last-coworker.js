export function lastCoworker(staff,phase='run'){
 if(phase!=='run')return null;
 let last=null;
 for(const n of staff)if(n.mode!=='out'){
  if(last)return null;
  last=n;
 }
 return last;
}
// Keep the marker in a safe rectangle; the arrow follows the actual
// bearing even when close view has moved the coworker off screen.
export function locateMarker(x,y,w,h){
 const padx=Math.min(86,w*.23),pady=Math.min(130,h*.30),bottom=Math.min(107,h*.24);
 const left=padx,right=w-padx,top=pady,low=h-bottom;
 if(x>=left&&x<=right&&y>=top&&y<=low)return {x,y,offscreen:false,angle:0};
 const u=w*.5,v=(top+low)*.5,dx=x-u,dy=y-v;
 const tx=dx>0?(right-u)/dx:dx<0?(left-u)/dx:Infinity;
 const ty=dy>0?(low-v)/dy:dy<0?(top-v)/dy:Infinity;
 const s=Math.min(1,tx,ty);
 return {x:u+dx*s,y:v+dy*s,offscreen:true,angle:Math.atan2(dy,dx)*180/Math.PI};
}
