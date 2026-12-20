// Orthographic camera math shared by live glass and the baked-depth compositor.
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const reflectYaw=(yaw,axis)=>axis===0?-yaw:Math.PI-yaw;
export function paneFromBox(b){
 const axis=b[4]<b[6]?0:2, across=axis===0?2:0;
 return {axis,coord:b[axis],across,lo:b[across]-b[4+across],hi:b[across]+b[4+across],base:b[1]-b[5],top:b[1]+b[5],rgb:b.slice(8,11)};
}
// Given view pixel X/Y expressed as metres on the camera right/up plane,
// calculate its parallel-ray intersection with the plane at the pane.
export function planeProjector(cam,pane){
 const axis=pane.axis,k=pane.across,f=cam.f,u=cam.u,r=cam.r,v=f[axis];
 if(Math.abs(v)<1e-8)return null;
 const length=dot(f,cam.eye);
 const affine=i=>[r[i]-f[i]*r[axis]/v,u[i]-f[i]*u[axis]/v,f[i]*pane.coord/v];
 return {across:affine(k),height:affine(1),depth:[-r[axis]/v,-u[axis]/v,pane.coord/v-length]};
}
export function screenUnits(cam,w,h,s,x,y){
 return [(x-(.5+cam.vp[12]*.5)*w)/s,((.5-cam.vp[13]*.5)*h-y)/s];
}
export function atCoefficients(c,x,y){return c[0]*x+c[1]*y+c[2];}
export function panePoint(plane,pane,x,y){
 const q=atCoefficients(plane.across,x,y),e=atCoefficients(plane.height,x,y);
 if(q<=pane.lo||q>=pane.hi||e<=pane.base||e>=pane.top)return null;
 return {depth:atCoefficients(plane.depth,x,y),edge:clamp(Math.min(q-pane.lo,pane.hi-q,e-pane.base,pane.top-e)/.12)};
}

// Source visibility is a rigid receiver sample against scene surfaces.
// Area fixtures use five taps when a collider crosses part of the source.
export function visibility(a,b,obstacles){
 const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
 for(const o of obstacles){
  let l=.0007,h=.9993,valid=true;
  for(const [q,d,m,n] of [
    [a[0],dx,o.x-o.w*.5,o.x+o.w*.5],
    [a[1],dy,o.base,o.top],
    [a[2],dz,o.z-o.d*.5,o.z+o.d*.5]]){
   if(Math.abs(d)<1e-9){if(q<m||q>n){valid=false;break;}continue;}
   let u=(m-q)/d,v=(n-q)/d;if(u>v)[u,v]=[v,u];
   l=Math.max(l,u);h=Math.min(h,v);if(l>=h){valid=false;break;}
  }
  if(valid)return false;
 }
 return true;
}
const offsets=[[0,0],[1,0],[-1,0],[0,1],[0,-1]];
export function sourceVisibility(a,light,obstacles){
 let hits=0;
 for(const [i,j] of offsets)if(visibility(a,[light.x+i*light.radius*.65,light.y,light.z+j*light.radius*.65],obstacles))hits++;
 return hits/offsets.length;
}
export function lampContribution(x,y,z,light,obstacles){
 const sq=(x-light.x)**2+(y-light.y)**2+(z-light.z)**2;
 if(sq>light.range**2)return 0;
 const cone=light.type==='window'?1:clamp((light.y-y)/Math.sqrt(Math.max(.02,sq)))**1.5;
 return light.power*cone*sourceVisibility([x,y,z],light,obstacles)/(sq+light.radius**2+.4);
}

export const LIGHT_RIGS={
 office:{
  key:[-7,6.4,-10],sunDir:[-8.8,6.4,-12.3],sun:[.18,.102,.035],
  ceiling:[1,.79,.59],window:[.39,.62,1],energy:[9,8,4.8],beams:[[-8.1,2.38,.60,1],[-3.85,2.32,.68,.76],[2.45,2.48,.51,.46]],
 },
 floor2:{
  key:[-8,5.3,-10.1],sunDir:[-7.95,7.215,-10.485],sun:[.21,.103,.034],
  ceiling:[1,.8,.62],window:[.46,.65,1],energy:[8.8,6.4,4.7],beams:[[-8.1,2.42,.51,.8],[-1.41,2.37,.43,.48]],
 },
};
export function fittingLights(rig){
 const lamp=(x,y,z,radius,power,range,rgb,type='area')=>({x,y,z,radius,power,range,rgb,type});
 return [-8.8,-3,2.7,8.7].map(x=>lamp(x,3.5,-4.1,1.2,rig.energy[0],6,rig.ceiling))
 .concat(lamp(-6,5.3,-8.8,3,rig.energy[1],14,rig.window,'window'),
         lamp(8,3.4,4.3,.9,rig.energy[2],6,[1,.68,.42]));
}
export function casterWalls(world){
 return world.colliders.filter(c=>c.cover).map(c=>{
  const narrow=Math.min(c.w,c.d)<.28;
  if(narrow){
   const match=world.S.filter(b=>Math.abs(b[0]-c.x)<.04&&Math.abs(b[2]-c.z)<.04&&b[4]*2>=c.w-.04&&b[6]*2>=c.d-.04&&b[1]>.2);
   const top=match.reduce((m,b)=>Math.max(m,b[1]+b[5]),1.2);
   return {...c,base:0,top};
  }
  const table=(Math.min(c.w,c.d)<.9&&Math.max(c.w,c.d)>1.2);
  return {...c,base:table?.58:0,top:table?.88:.64};
 });
}

// Bounded single-scatter study: low-opacity sunlit dust downstream of
// selected glass bays. This is a cached display layer, not tracer gameplay.
export function glassShaft(origin,direction,stop,rig){
 let tau=0;
 const S=rig.sunDir,ux=S[0]/S[2],uy=S[1]/S[2], beams=rig.beams;
 if(direction[1]>=-1e-6)return 0;
 const lo=Math.max(0,(2.67-origin[1])/direction[1]);
 const hi=Math.min(stop-.025,(.23-origin[1])/direction[1]);
 if(lo>=hi)return 0;
 for(let t=lo+.14;t<hi;t+=.28){
  const x=origin[0]+t*direction[0],y=origin[1]+t*direction[1],z=origin[2]+t*direction[2];
  if(z<-7.22||z>1.8||Math.abs(x)>10.9||y<.05||y>2.7)continue;
  const d=z+7.22;
  for(const [sx,sy,spread,energy] of beams){
   const X=(x-sx-ux*d)/(spread+.07*d), Y=(y-sy-uy*d)/(.48+.052*d);
   const d2=X*X+Y*Y;
   if(d2>4)continue;
   tau+=.28*.095*energy*Math.exp(-d2*2.1)*(1-d/10);
  }
 }
 return 1-Math.exp(-tau);
}
