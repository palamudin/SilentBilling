// Fictional game tracer; none of these coefficients describe real-world gases.
// Pairwise old-field film transport and packed vec4 cell layout adapted from
// palamudin's Residen3d / Matter Lab (MIT), 80287a5, benchmarks/matter-lab/
// src/flow.js and studio.wgsl. Unlike lava, this film stores a material-bound
// game tracer and low-level re-emission into the same nearby air.
const STEP=.1, CELL=.7, W=31, H=20, X0=-10.85, Z0=-7, N=W*H;
export const airGrid=Object.freeze({W,H,CELL,X0,Z0});
const EPS=1e-5, VIS=.006;
const saturate=x=>Math.max(0,Math.min(1,x));
export const STENCH_DEFAULTS=Object.freeze({plumeLife:1.18,filmLife:1,airLife:1,filmGain:1,exhaustGain:1});
const ranges={plumeLife:[.25,3],filmLife:[.25,4],airLife:[.25,4],filmGain:[0,3],exhaustGain:[0,3]};
export function tuneStench(settings={},defaults=STENCH_DEFAULTS){
  return Object.freeze(Object.fromEntries(Object.keys(STENCH_DEFAULTS).map(k=>{
    const x=settings[k], [lo,hi]=ranges[k];
    return [k,Number.isFinite(x)?Math.max(lo,Math.min(hi,x)):defaults[k]];
  })));
}
export const materials=Object.freeze({
  carpet:Object.freeze({color:'#adca67',uptake:.19,capacity:1.35,off:.036,air:.66,spread:.036}),
  fabric:Object.freeze({color:'#c0df67',uptake:.29,capacity:1.90,off:.025,air:.71,spread:.030}),
  wood:Object.freeze({color:'#d4d888',uptake:.13,capacity:.95,off:.069,air:.58,spread:.017}),
  glass:Object.freeze({color:'#b5eac1',uptake:.037,capacity:.32,off:.245,air:.28,spread:.006}),
  metal:Object.freeze({color:'#9fd3a8',uptake:.040,capacity:.45,off:.20,air:.34,spread:.008}),
  stone:Object.freeze({color:'#b9bc83',uptake:.066,capacity:.65,off:.114,air:.47,spread:.011}),
});
function geometry(world,people,grilles){
  const colliders=world.colliders||[];
  const models=world.filmModels??world.models??[];
  const seats=models.filter(m=>m.name==='chair');
  const desks=models.filter(m=>m.name==='desk');
  // Matched lengths from the shipped office, with procedural counterparts when
  // the model lane is unavailable. Use visible room surfaces, not NPC positions.
  const chairspots=seats.length?seats:[
    [-8.58,-3.55],[-7.14,-3.56],[-4.36,-3.32],[-4.36,-6.43],[-.48,-2.94],[1.50,-3.49],
    [2.83,-6.20],[7.75,-3.54],[8,-6.53],[-7.54,5.07],[-5.35,4.87],[1.62,4.98],[.08,4.98]
  ].map(([x,z])=>({x,z}));
  const deskspots=desks.length?desks:[
    [-8.58,-4.33],[-7.14,-4.34],[-4.36,-4.1],[-4.36,-5.65],[-.48,-3.72],[1.50,-4.27],
    [2.83,-5.42],[7.75,-4.32],[8,-5.75],[-7.54,5.85],[-5.35,5.65],[1.62,5.76],[.08,5.76]
  ].map(([x,z])=>({x,z}));
  const cells=new Array(N), near=(x,z,p,r)=>p.some(q=>(q.x-x)**2+(q.z-z)**2<r*r);
  for(let v=0,i=0;v<H;v++)for(let u=0;u<W;u++,i++){
    const x=X0+(u+.5)*CELL,z=Z0+(v+.5)*CELL;
    let material=z>-1.45&&z<2.0?'stone':'carpet',y=.028;
    const c=colliders.find(b=>Math.abs(x-b.x)<b.w/2+.16&&Math.abs(z-b.z)<b.d/2+.16);
    if(c&&Math.min(c.w,c.d)<.25){material=c.cover?'fabric':'glass';y=c.cover?.83:1.07;}
    if(z<-6.71||x<-10.59){material='glass';y=1.05;}
    if(near(x,z,grilles,.49)){material='metal';y=.085;}
    if(near(x,z,deskspots,.54)||(Math.abs(x-8.45)<1.08&&Math.abs(z-5.05)<.36)){material='wood';y=.80;}
    if(near(x,z,chairspots,.42)){material='fabric';y=.51;}
    cells[i]={id:i,x,y,z,material,color:materials[material].color,profile:materials[material],neighbors:[]};
  }
  return cells;
}
export class SurfaceFilm{
  constructor(world,people=[],grilles=[],settings=STENCH_DEFAULTS){
    this.settings=settings;
    this.cells=geometry(world,people,grilles);
    this.film=new Float32Array(N*4); // [bound tracer, emitted near-air, dc/dx, dc/dz]
    this.delta=new Float32Array(N);
    this.deposited=new Float32Array(N);
    this.active=new Set();
    this.old=new Set();
    this.dt=0;
    this.hasGraph=false;
  }
  static index(x,z){
    if(!Number.isFinite(x)||!Number.isFinite(z))return -1;
    const u=Math.floor((x-X0)/CELL),v=Math.floor((z-Z0)/CELL);
    return u>=0&&u<W&&v>=0&&v<H?v*W+u:-1;
  }
  connect(line){
    // No periodic wrap or through-wall pairs in an office. Each edge moves
    // mass only once using the previous film; the deltas then commit together.
    this.hasGraph=true;
    for(const c of this.cells){
      for(const j of [
        c.id%W>0?c.id-1:-1,c.id%W<W-1?c.id+1:-1,
        c.id>=W?c.id-W:-1,c.id+W<N?c.id+W:-1
      ]){
        const d=this.cells[j];
        if(d&&d.material===c.material&&line(c.x,c.z,d.x,d.z))c.neighbors.push(j);
      }
    }
  }
  advance(dt,field,line=()=>true,flow=()=>[0,0],ventOpen=false){
    if(!Number.isFinite(dt)||dt<=0)return;
    this.dt+=Math.min(dt,.2);
    while(this.dt+1e-9>=STEP){
      this.dt-=STEP;
      if(!field.length&&!this.active.size)continue;
      if(!this.hasGraph)this.connect(line);
      this.step(field,line,flow,ventOpen);
    }
  }
  step(field,line,flow,ventOpen){
    const F=this.film, D=this.delta, uptake=this.deposited;
    uptake.fill(0);
    for(const e of field){
      const r=1.08+Math.min(.56,e.age*.065);
      const value=Math.max(0,e.s*(1-e.age/e.life))*.155;
      if(!value)continue;
      const u0=Math.max(0,Math.floor((e.x-r-X0)/CELL)), u1=Math.min(W-1,Math.floor((e.x+r-X0)/CELL));
      const v0=Math.max(0,Math.floor((e.z-r-Z0)/CELL)), v1=Math.min(H-1,Math.floor((e.z+r-Z0)/CELL));
      for(let v=v0;v<=v1;v++)for(let u=u0;u<=u1;u++){
        const i=v*W+u,c=this.cells[i],dx=e.x-c.x,dz=e.z-c.z;
        const w=1-(dx*dx+dz*dz)/(r*r);
        // End slightly short of a solid surface to admit deposition on its
        // face, not on material on the other side of an intervening partition.
        if(w<=0)continue;
        let ex=c.x,ez=c.z;
        if(c.y>.1){
          const d=Math.hypot(dx,dz);
          const s=Math.min(1,.22/Math.max(d,.001));ex+=dx*s;ez+=dz*s;
        }
        if(!line(e.x,e.z,ex,ez))continue;
        uptake[i]+=value*w*w;
        this.active.add(i);
      }
    }
    D.fill(0);
    const old=this.old;
    old.clear();
    for(const i of this.active)old.add(i);
    const visited=new Set();
    for(const i of old){
      const c=this.cells[i],v=F[i*4];
      if(v<EPS)continue;
      for(const j of c.neighbors){
        // The other endpoint may be inactive, in which case this endpoint
        // is the only one able to create the edge's flux.
        if(old.has(j)&&i>j)continue;
        const b=F[j*4],s=v-b;
        if(Math.abs(s)<EPS)continue;
        const q=Math.sign(s)*Math.min(.154*(s>0?v:b),Math.abs(s)*STEP*c.profile.spread);
        if(!q)continue;
        D[i]-=q;
        D[j]+=q;
        visited.add(j);
      }
    }
    for(const j of visited)this.active.add(j);
    for(const i of this.active){
      const c=this.cells[i],p=c.profile,k=i*4;
      const [vx,vz]=flow(c.x,c.z);
      const airMove=Math.hypot(vx,vz);
      const exhaust=!ventOpen&&c.x>7.65&&Math.abs(c.z)<2.45?1+1.6*this.settings.exhaustGain*saturate((c.x-7.65)/2):1;
      const prev=Math.max(0,F[k]+D[i]);
      const deposit=uptake[i]*STEP*p.uptake*this.settings.filmGain*(1-saturate(prev/p.capacity));
      const off=prev*(1-Math.exp(-STEP*p.off*(1+.18*airMove)/this.settings.filmLife));
      // Film decay can feed exposure, but the same tracer isn't counted in
      // the main visible puff twice. The emitted layer clears much faster.
      const ambient=F[k+1]*Math.exp(-STEP*(1.40+.6*airMove)*exhaust/this.settings.airLife)+off*p.air;
      F[k]=Math.min(p.capacity,prev+deposit-off);
      F[k+1]=ambient;
      F[k+2]=vx;F[k+3]=vz;
      if(F[k]<EPS&&F[k+1]<EPS){F.fill(0,k,k+4);this.active.delete(i);}
    }
  }
  odor(x,z,line=()=>true){
    // Limited near-surface sampling; no global smell meter or wall leakage.
    const i=SurfaceFilm.index(x,z);
    if(i<0||!this.active.size)return 0;
    let value=0;
    const u=i%W,v=i/W|0;
    for(let dz=-2;dz<=2;dz++)for(let dx=-2;dx<=2;dx++){
      const a=u+dx,b=v+dz;
      if(a<0||a>=W||b<0||b>=H)continue;
      const j=b*W+a, c=this.cells[j], amount=this.film[j*4+1];
      if(amount<EPS)continue;
      const dist=(c.x-x)**2+(c.z-z)**2;
      if(dist>=1.32**2)continue;
      const t=c.y>.1?Math.min(1,.22/Math.max(Math.sqrt(dist),.001)):0;
      if(!line(x,z,c.x+(x-c.x)*t,c.z+(z-c.z)*t))continue;
      const w=1-dist/(1.32**2);
      value+=amount*w*w*10.5;
    }
    return Math.min(.31,value);
  }
  suppress(x,z,range,fan=false,line=()=>true){
    for(const i of this.active){
      const c=this.cells[i],dist=Math.hypot(c.x-x,c.z-z);
      if(dist>=range||!line(x,z,c.x,c.z))continue;
      const w=1-dist/range,k=i*4;
      this.film[k+1]*=1-(fan?.60:.71)*w;
      this.film[k]*=1-(fan?.03:c.profile.uptake>.16?.12:.38)*w;
    }
  }
  markers(limit=128){
    let a=[];
    for(const i of this.active){
      const j=i*4,m=this.cells[i],amount=this.film[j],air=this.film[j+1];
      if(amount<VIS&&air<VIS*.35)continue;
      const {id,x,y,z,material,color}=m;
      a.push({id,x,y,z,material,color,amount,air,vX:this.film[j+2],vZ:this.film[j+3],
        level:saturate(Math.sqrt((amount+air*2.5)/.34))});
    }
    return a.sort((a,b)=>b.level-a.level||a.id-b.id).slice(0,limit);
  }
  stats(){
    let loaded=0,airborne=0,peak=0;
    for(const i of this.active){
      const j=i*4, m=this.film[j];loaded+=m;airborne+=this.film[j+1];peak=Math.max(peak,m);
    }
    return {loaded,airborne,cells:N,active:this.active.size,peak};
  }
}
