// Visual-only reaction rig. The simulation's nose and exposure own the response;
// neither the animation nor the atlas load changes detection, pathing, or score.
import {impactMeter} from './impact.js';
const unit = v=>Math.max(0,Math.min(1,Number.isFinite(v)?v:0));
// Four distinct raised poses, before the full response. Frame zero is the
// original neutral atlas and is not repeated in the reaction assets.
const poseThresholds=[.095,.305,.565,.84];
export function responseLevel(a){
  if(!a || !a.cast || a.walking || a.moving || a.mode==='flee' || a.mode==='out') return 0;
  const exposure=impactMeter(a,a.jamRemaining??0).ratio??0;
  // React to the *current* waft as well as the accumulated dose. A faded
  // tracer with a tiny residual exposure must not leave an NPC stuck posing.
  const sniff=unit(((a.smellSignal??0)-.028)/.15);
  const tail=unit((a.whiffT??0)/1.15);
  return unit(Math.max(.18*tail,.62*sniff,1.45*(exposure-.055)));
}
export function responseRow(level,seated){
  let i=-1;
  for(let k=0;k<poseThresholds.length;k++)if(level>=poseThresholds[k])i=k;
  return i<0?-1:i+(seated?4:0);
}
export class CastReactionPose {
  constructor(){this.last=NaN;this.room=undefined;this.people=new Map();}
  clear(){this.last=NaN;this.room=undefined;this.people.clear();}
  sample(actors,clock,room){
    const now=Number.isFinite(clock)?clock:0;
    if(this.room!==room||now<this.last){this.clear();this.room=room;}
    const dt=Number.isFinite(this.last)?Math.min(.15,Math.max(0,now-this.last)):0;
    this.last=now;
    for(const a of actors){
      if(!a.cast)continue;
      const old=this.people.get(a.cast)??0, goal=responseLevel(a);
      // When a character leaves the desk the normal cycle owns its legs. Never
      // carry a fixed reaction silhouette along the floor, even for one frame.
      if(a.walking||a.moving||a.mode==='out'||a.mode==='flee'){
        a.reactionRow=-1;this.people.delete(a.cast);continue;
      }
      const stiff=goal>old?6.6+(a.cast%3)*.7:3.35;
      const strength=unit(goal+(old-goal)*Math.exp(-dt*stiff));
      this.people.set(a.cast,strength);
      a.reactionRow=responseRow(strength,!!a.seated);
    }
    return actors;
  }
}
// Optional art is requested only for a cast member who actually reacts. Share
// one promise/image across the main view, glass, and floor reflection. Retry a
// transient error only on the *next* office visit, never every animation frame.
export class ReactionAtlases{
  constructor(files,loader){this.files=files??[];this.load=loader;this.images=[];this.inflight=new Map();this.failed=new Set();}
  floorChanged(){this.failed.clear();}
  read(cast,row){
    if(!(Number.isInteger(row)&&row>=0&&row<8)||!this.files[cast])return null;
    const known=this.images[cast];
    if(known)return known.height>=(row+1)*196?known:null;
    if(!this.inflight.has(cast)&&!this.failed.has(cast)){
      const job=Promise.resolve().then(()=>this.load(this.files[cast])).then(im=>{
        if(im.width!==1024||![784,1568].includes(im.height))throw Error('Unexpected reaction atlas size');
        this.images[cast]=im;
      }).catch(()=>{this.failed.add(cast);}).finally(()=>{this.inflight.delete(cast);});
      this.inflight.set(cast,job);
    }
    return null;
  }
}
