const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const mul=(a,b)=>Array.from({length:16},(_,i)=>[0,1,2,3].reduce((s,k)=>s+a[(i%4)+4*k]*b[k+4*Math.floor(i/4)],0));
const v3=(m,x,y,z,w)=>[m[0]*x+m[4]*y+m[8]*z+w*m[12],m[1]*x+m[5]*y+m[9]*z+w*m[13],m[2]*x+m[6]*y+m[10]*z+w*m[14]];
function trs(n={}) {
 if(n.matrix)return n.matrix;
 const [x,y,z,w]=n.rotation||[0,0,0,1],[a,b,c]=n.scale||[1,1,1],[tx,ty,tz]=n.translation||[0,0,0];
 return [a*(1-2*y*y-2*z*z),a*(2*x*y+2*z*w),a*(2*x*z-2*y*w),0,b*(2*x*y-2*z*w),b*(1-2*x*x-2*z*z),b*(2*y*z+2*x*w),0,c*(2*x*z+2*y*w),c*(2*y*z-2*x*w),c*(1-2*x*x-2*y*y),0,tx,ty,tz,1];
}
const normalize=n=>{const l=Math.hypot(...n)||1;return n.map(x=>x/l);};
const types={5120:['getInt8',1,127,true],5121:['getUint8',1,255,false],5122:['getInt16',2,32767,true],5123:['getUint16',2,65535,false],5125:['getUint32',4,4294967295,false],5126:['getFloat32',4,1,true]};
async function glb(url){
 const res=await fetch(url);if(!res.ok)throw Error('Model '+res.status);
 const buf=await res.arrayBuffer(),d=new DataView(buf);
 if(d.getUint32(0,true)!==0x46546c67)throw Error('Not a GLB');
 let bins=[],j;
 for(let p=12;p<buf.byteLength;){const n=d.getUint32(p,true),t=d.getUint32(p+4,true);const b=buf.slice(p+8,p+8+n);if(t===0x4e4f534a)j=JSON.parse(new TextDecoder().decode(b));else bins.push(b);p+=n+8;}
 if(!j||!bins.length)throw Error('Incomplete GLB');
 const bd=new DataView(bins[0]);
 const read=i=>{
   const a=j.accessors[i],v=j.bufferViews[a.bufferView], [meth,width,div,signed]=types[a.componentType],count=({SCALAR:1,VEC2:2,VEC3:3,VEC4:4})[a.type];if(!count||a.sparse||v.extensions?.EXT_meshopt_compression)throw Error('Unsupported GLB accessor');
   const start=(v.byteOffset||0)+(a.byteOffset||0),stride=v.byteStride||count*width;
   return indexed=>Array.from({length:count},(_,axis)=>{let c=bd[meth](start+indexed*stride+axis*width,true);return a.normalized?Math.max(signed?-1:0,c/div):c;});
 };
 const images=new Map();
 async function img(k){
   const i=j.textures?.[k]?.source;
   if(i===undefined)return null;
   if(!images.has(i)){
     const o=j.images[i];if(o.bufferView===undefined||!/image\/(png|jpeg|webp)/.test(o.mimeType))return null;
     const v=j.bufferViews[o.bufferView]; images.set(i,createImageBitmap(new Blob([bins[0].slice(v.byteOffset||0,(v.byteOffset||0)+v.byteLength)],{type:o.mimeType})));
   }
   return images.get(i);
 }
 const result=[];
 const visit=async(idx,parent)=>{
   const n=j.nodes[idx],m=mul(parent,trs(n));
   for(const p of j.meshes?.[n.mesh]?.primitives||[]){
     if((p.mode??4)!==4)continue;
     const mat=j.materials?.[p.material]?.pbrMetallicRoughness||{},rgb=mat.baseColorFactor?.slice(0,3).map(k=>k**.52)||[1,1,1], image=await img(mat.baseColorTexture?.index);
     const pos=read(p.attributes.POSITION),norm=p.attributes.NORMAL===undefined?()=>[0,1,0]:read(p.attributes.NORMAL),tex=p.attributes.TEXCOORD_0===undefined?()=>[0,0]:read(p.attributes.TEXCOORD_0);
     const ix=p.indices===undefined?(i=>[i]):read(p.indices),length=j.accessors[p.indices??p.attributes.POSITION].count, out=new Float32Array(length*11);
     for(let i=0;i<length;i++){const k=ix(i)[0];out.set([...v3(m,...pos(k),1),...normalize(v3(m,...norm(k),0)),...tex(k),...rgb],i*11);}
     result.push({v:out,image});
   }
   for(const c of n.children||[])await visit(c,m);
 };
 for(const root of j.scenes[j.scene||0].nodes)await visit(root,I);
 return result;
}
function bounds(models){const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(const {v} of models)for(let i=0;i<v.length;i+=11)for(let a=0;a<3;a++){lo[a]=Math.min(lo[a],v[i+a]);hi[a]=Math.max(hi[a],v[i+a]);}return {lo,hi};}
export async function loadProps(){
 const keys=['desk','chair','reception'], urls=keys.map(x=>'assets/'+x+'.glb');
 const src=await Promise.allSettled(urls.map(glb));
 return Object.fromEntries(keys.map((k,i)=>[k,src[i].status==='fulfilled'&&src[i].value.length?src[i].value:null]));
}
export function placements(bank,instances){
 const all=[];
 for(const [name,list] of Object.entries(bank)){
   const instancesOf=instances.filter(i=>i.name===name);
   if(!list||!instancesOf.length)continue;
   const {lo,hi}=bounds(list),mx=(lo[0]+hi[0])/2,mz=(lo[2]+hi[2])/2;
   const wh=name==='desk'?[1.49,.79,.73]:name==='chair'?[.59,.84,.59]:[2.38,1.03,.82];
   const inv=wh.map((w,i)=>w/Math.max(.001,hi[i]-lo[i]));
   for(const {v,image} of list){
     const out=new Float32Array(v.length*instancesOf.length);
     for(const [j,{rot,x,z}] of instancesOf.entries()){
       const cs=Math.cos(rot),sn=Math.sin(rot);
       out.set(v,j*v.length);
       for(let i=0,o=j*v.length;i<v.length;i+=11,o+=11){
         const a=(v[i]-mx)*inv[0],b=(v[i+2]-mz)*inv[2];
         out[o]=x+a*cs+b*sn;out[o+1]=(v[i+1]-lo[1])*inv[1]+.02;out[o+2]=z-a*sn+b*cs;
         const na=v[i+3]/inv[0],nb=v[i+4]/inv[1],nc=v[i+5]/inv[2];
         out.set(normalize([na*cs+nc*sn,nb,-na*sn+nc*cs]),o+3);
       }
     }
     all.push({v:out,image});
   }
 }
 return all;
}
