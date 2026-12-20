// Local-only GLB intake. This module never calls fetch, URL.createObjectURL, or storage.
const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const maxDefault=64*1024*1024;
const number=(x)=>typeof x==='number'&&Number.isFinite(x);
const int=(x)=>Number.isSafeInteger(x)&&x>=0;
const check=(q,msg)=>{if(!q)throw new Error('Local actor: '+msg);};
const mul=(a,b)=>Array.from({length:16},(_,i)=>[0,1,2,3].reduce((s,k)=>s+a[i%4+4*k]*b[k+4*(i>>2)],0));
const vec=(m,p,w=1)=>[0,1,2].map(i=>m[i]*p[0]+m[i+4]*p[1]+m[i+8]*p[2]+w*m[i+12]);
const unit=a=>{const n=Math.hypot(...a);return n>1e-20?a.map(x=>x/n):[0,1,0];};
const lim=.00001;
function trs(n){
 if(n.matrix!==undefined){check(Array.isArray(n.matrix)&&n.matrix.length===16&&n.matrix.every(number)&&[3,7,11].every(i=>Math.abs(n.matrix[i])<lim)&&Math.abs(n.matrix[15]-1)<lim,'invalid node matrix');return n.matrix;}
 const q=n.rotation??[0,0,0,1],s=n.scale??[1,1,1],t=n.translation??[0,0,0];
 check([q,s,t].every(Array.isArray)&&q.length===4&&s.length===3&&t.length===3&&[...q,...s,...t].every(number),'invalid node transform');
 const nrm=Math.hypot(...q);check(nrm>lim,'invalid rotation');
 const [x,y,z,w]=q.map(v=>v/nrm),[a,b,c]=s;
 return [a*(1-2*y*y-2*z*z),a*(2*x*y+2*z*w),a*(2*x*z-2*y*w),0,b*(2*x*y-2*z*w),b*(1-2*x*x-2*z*z),b*(2*y*z+2*x*w),0,c*(2*x*z+2*y*w),c*(2*y*z-2*x*w),c*(1-2*x*x-2*y*y),0,...t,1];
}
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function nmat(m){const a=m.slice(0,3),b=m.slice(4,7),c=m.slice(8,11),u=cross(b,c),v=cross(c,a),w=cross(a,b);const determinant=a[0]*u[0]+a[1]*u[1]+a[2]*u[2];return [u,v,w].map(r=>r.map(x=>Math.abs(determinant)>1e-20?x/determinant:0));}
const normal=(m,n)=>[0,1,2].map(i=>m[0][i]*n[0]+m[1][i]*n[1]+m[2][i]*n[2]);
const formats={
 5120:['getInt8',1,127],5121:['getUint8',1,255],5122:['getInt16',2,32767],5123:['getUint16',2,65535],5125:['getUint32',4,4294967295],5126:['getFloat32',4,1]
};
const shapes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
function imageSize(a,mime){
 const d=new DataView(a.buffer,a.byteOffset,a.byteLength);
 const u8=i=>d.getUint8(i), u16=i=>d.getUint16(i,false), u32=i=>d.getUint32(i,false);
 if(mime==='image/png'){
   check(a.length>=33&&u32(0)===0x89504e47&&u32(4)===0x0d0a1a0a&&u32(8)===13&&u32(12)===0x49484452,'bad PNG');
   return [u32(16),u32(20)];
 }
 check(mime==='image/jpeg'&&a.length>4&&u16(0)===0xffd8,'use embedded PNG or JPEG');
 for(let p=2;p+4<a.length;){
   if(u8(p)!==0xff)break;
   while(p<a.length&&u8(p)===0xff)p++;
   if(p+3>=a.length)break;
   const marker=u8(p++);if(marker===0xda||marker===0xd9)break;
   if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
   const len=u16(p);if(len<2||p+len>a.length)break;
   if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&len>=7)return [u16(p+5),u16(p+3)];
   p+=len;
 }
 throw Error('Local actor: JPEG missing dimensions');
}
function normalizeTint(c){
 if(c===undefined)return null;
 if(typeof c==='string'&&/^#[\da-f]{6}$/i.test(c))return [1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255);
 check(Array.isArray(c)&&c.length===3&&c.every(x=>number(x)&&x>=0&&x<=1),'invalid tint');
 return c;
}
export const isLocalActorFile=f=>Boolean(f&&typeof f.arrayBuffer==='function'&&typeof f.name==='string'&&/\.glb$/i.test(f.name));
export async function loadLocalActor(file,options={}){
 const maxBytes=options.maxBytes??maxDefault,maxVertices=options.maxVertices??750000,height=options.height??1.72;
 check(isLocalActorFile(file)&&int(file.size)&&file.size>=28&&file.size<=maxBytes,'choose a self-contained .glb under '+Math.round(maxBytes/1048576)+' MB');
 check(number(height)&&height>=1&&height<=2.5&&int(maxVertices)&&maxVertices>=3,'invalid actor limits');
 return loadLocalActorBuffer(await file.arrayBuffer(),{...options,maxBytes,maxVertices,height,name:file.name});
}
export async function loadLocalActorBuffer(buffer,options={}){
 const maxBytes=options.maxBytes??maxDefault,maxVertices=options.maxVertices??750000,height=options.height??1.72;
 const maxImagePixels=options.maxImagePixels??(4096*4096*2);
 check(buffer instanceof ArrayBuffer&&buffer.byteLength>=28&&buffer.byteLength<=maxBytes,'invalid GLB size');
 check(number(height)&&height>=1&&height<=2.5&&int(maxVertices)&&maxVertices>=3,'invalid actor limits');
 const d=new DataView(buffer),u=p=>d.getUint32(p,true);
 check(u(0)===0x46546c67&&u(4)===2&&u(8)===d.byteLength,'require a complete GLB 2.0 file');
 let doc,bin;
 for(let p=12;p<d.byteLength;){
   check(p+8<=d.byteLength,'truncated chunk header');
   const len=u(p),kind=u(p+4),end=p+8+len;
   check(len%4===0&&end<=d.byteLength,'truncated chunk');
   if(kind===0x4e4f534a){check(p===12&&len<=8*1024*1024,'invalid JSON chunk');doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(buffer,p+8,len)));}
   else if(kind===0x004e4942){check(doc&&!bin,'invalid BIN chunk');bin=new Uint8Array(buffer,p+8,len);}
   p=end;
 }
 check(doc?.asset?.version==='2.0'&&bin&&Array.isArray(doc.buffers)&&doc.buffers.length===1&&!('uri' in doc.buffers[0]),'external buffers are not accepted');
 check(int(doc.buffers[0].byteLength)&&doc.buffers[0].byteLength<=bin.length,'incomplete embedded buffer');
 check(!(doc.extensionsRequired??[]).some(x=>!['KHR_materials_unlit','KHR_mesh_quantization'].includes(x)),'export without required Draco, Meshopt, or KTX2 compression');
 for(const key of ['bufferViews','accessors','nodes','meshes','scenes'])check(Array.isArray(doc[key])&&doc[key].length<=10000,'invalid or excessive '+key);
 if(doc.images!==undefined)check(Array.isArray(doc.images)&&doc.images.length<=128,'invalid or excessive images');
 for(const im of doc.images??[])check(!('uri' in im)&&int(im.bufferView)&&typeof im.mimeType==='string','external or embedded-URI images are not accepted');
 const bv=doc.bufferViews.map(v=>{
   const s=v.byteOffset??0,len=v.byteLength;
   check(v.buffer===0&&int(s)&&int(len)&&s+len<=doc.buffers[0].byteLength&&!v.extensions?.EXT_meshopt_compression,'invalid or compressed buffer view');
   return new Uint8Array(bin.buffer,bin.byteOffset+s,len);
 });
 const accCache=new Map();
 function accessor(i,type){
   if(accCache.has(i)){const old=accCache.get(i);check(old.type===type,'wrong accessor shape');return old;}
   const a=int(i)&&doc.accessors[i],v=a&&bv[a.bufferView],f=a&&formats[a.componentType],n=shapes[type];
   check(a&&a.type===type&&n&&f&&v&&!a.sparse&&int(a.count)&&a.count<=maxVertices&&(!a.normalized||a.componentType!==5126),'invalid '+type+' accessor');
   const off=a.byteOffset??0,stride=doc.bufferViews[a.bufferView].byteStride??n*f[1];
   check(int(off)&&int(stride)&&stride>=n*f[1]&&(a.count===0||off+stride*(a.count-1)+n*f[1]<=v.byteLength),'truncated accessor');
   const dv=new DataView(v.buffer,v.byteOffset,v.byteLength);
   const read=(k)=>{
     check(int(k)&&k<a.count,'triangle index out of range');
     return Array.from({length:n},(_,j)=>{const x=dv[f[0]](off+stride*k+j*f[1],true);check(number(x),'non-finite vertex data');return a.normalized?Math.max(-1,x/f[2]):x;});
   };
   const o={type,count:a.count,read,componentType:a.componentType,normalized:a.normalized};accCache.set(i,o);return o;
 }
 const mats=doc.materials??[],textures=doc.textures??[],images=doc.images??[];
 const bitmapCache=new Map();let imgPx=0;
 const drop=()=>{for(const img of bitmapCache.values())img.close?.();bitmapCache.clear();};
 async function bitmap(texture){
   if(texture===undefined||options.decodeImages===false)return null;
   const imId=textures[texture]?.source;check(int(imId)&&images[imId],'basecolor must use an embedded ordinary image');
   if(bitmapCache.has(imId))return bitmapCache.get(imId);
   const im=images[imId],v=bv[im.bufferView];check(v,'missing embedded image bytes');
   const [w,h]=imageSize(v,im.mimeType);imgPx+=w*h;
   check(w>0&&h>0&&w<=4096&&h<=4096&&imgPx<=maxImagePixels,'texture dimensions exceed local budget (4K max each, 32M pixels total)');
   check(typeof createImageBitmap==='function','this browser cannot decode local actor textures');
   const img=await createImageBitmap(new Blob([v],{type:im.mimeType}));
   if(img.width!==w||img.height!==h){img.close?.();throw Error('Local actor: decoded texture size does not match header');}
   bitmapCache.set(imId,img);return img;
 }
 const roots=doc.scenes[doc.scene??0]?.nodes;check(Array.isArray(roots),'missing GLB scene');
 const world=new Map(),stack=new Set(),order=[];
 function gather(i,p,depth=0){
   const n=int(i)&&doc.nodes[i];check(n&&depth<=96&&!stack.has(i)&&!world.has(i),'cyclic, reused, or too-deep node');
   stack.add(i);const m=mul(p,trs(n));check(m.every(number),'invalid world node transform');
   world.set(i,m);order.push(i);
   for(const c of n.children??[])gather(c,m,depth+1);
   stack.delete(i);
 }
 for(const i of roots)gather(i,I);
 const skinCache=new Map();
 function skinMatrices(index){
   if(skinCache.has(index))return skinCache.get(index);
   const skin=doc.skins?.[index];check(skin&&Array.isArray(skin.joints)&&skin.joints.length>0&&skin.joints.length<=256,'unsupported skin');
   const inverse=skin.inverseBindMatrices===undefined?null:accessor(skin.inverseBindMatrices,'MAT4');
   check(!inverse||inverse.count===skin.joints.length,'invalid inverse binds');
   const joints=skin.joints.map((j,k)=>{
     const w=world.get(j);check(w,'skin joint missing from selected scene');
     const m=mul(w,inverse?inverse.read(k):I);return [m,nmat(m)];
   });
   skinCache.set(index,joints);return joints;
 }
 const parts=[],lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];let total=0;
 const requestedTints={hair:normalizeTint(options.hairColor),outfit:normalizeTint(options.outfitColor)};
 try{
 for(const i of order){
   const n=doc.nodes[i],m=world.get(i),nm=nmat(m);
   if(n.mesh===undefined)continue;
   const mesh=doc.meshes[n.mesh];check(mesh&&Array.isArray(mesh.primitives),'invalid mesh');
   for(const pr of mesh.primitives){
     check((pr.mode??4)===4&&!pr.extensions?.KHR_draco_mesh_compression,'export triangulated uncompressed geometry');
     const a=pr.attributes??{};
     const pa=accessor(a.POSITION,'VEC3'),na=a.NORMAL===undefined?null:accessor(a.NORMAL,'VEC3'),ua=a.TEXCOORD_0===undefined?null:accessor(a.TEXCOORD_0,'VEC2');
     const ind=pr.indices===undefined?null:accessor(pr.indices,'SCALAR');
     const len=ind?.count??pa.count;total+=len;
     check(len>=3&&len%3===0&&total<=maxVertices&&(!ind||([5121,5123,5125].includes(ind.componentType)&&!ind.normalized)),'invalid or excessive triangle geometry');
     const skeleton=n.skin===undefined?null:skinMatrices(n.skin);
     const ja=skeleton?accessor(a.JOINTS_0,'VEC4'):null,wa=skeleton?accessor(a.WEIGHTS_0,'VEC4'):null;
     check(!skeleton||a.JOINTS_1===undefined,'export at most four influences per vertex');
     const mat=mats[pr.material]??{},pbr=mat.pbrMetallicRoughness??{},cfg=pbr.baseColorFactor??[1,1,1,1];
     check(Array.isArray(cfg)&&cfg.length>=3&&cfg.every(number),'invalid material color');
     const slot=mat.extras?.officeSlot
       ?? (/hair\b|\bhair|eyebrow/i.test([mat.name,n.name,mesh.name].filter(Boolean).join(' '))?'hair':
            (/shirt|jacket|dress|trouser|pants|suit|denim|hoodie|coat|skirt|cloth/i.test([mat.name,n.name,mesh.name].filter(Boolean).join(' '))?'outfit':null));
     const v=new Float32Array(len*11),tint=cfg.slice(0,3).map(x=>Math.max(0,Math.min(1,x))**.52);
     const image=await bitmap(pbr.baseColorTexture?.index);
     for(let k=0;k<len;k++){
       const ai=ind?ind.read(k)[0]:k,P=pa.read(ai),N=na?na.read(ai):[0,1,0],T=ua?ua.read(ai):[0,0];
       let p,normal3;
       if(skeleton){
         const j=ja.read(ai),w=wa.read(ai);
         const sum=w.reduce((s,x)=>s+x,0);check(w.every(x=>x>=0)&&sum>lim,'invalid skin weights');
         p=[0,0,0];normal3=[0,0,0];
         for(let q=0;q<4;q++)if(w[q]>0){
           const joint=skeleton[j[q]];check(joint,'invalid joint index');
           const a0=vec(joint[0],P),a1=normal(joint[1],N),ww=w[q]/sum;
           for(let ax=0;ax<3;ax++){p[ax]+=a0[ax]*ww;normal3[ax]+=a1[ax]*ww;}
         }
       }else{p=vec(m,P);normal3=normal(nm,N);}
       check(p.every(x=>number(x)&&Math.abs(x)<=100000),'position outside supported bounds');
       for(let q=0;q<3;q++){lo[q]=Math.min(lo[q],p[q]);hi[q]=Math.max(hi[q],p[q]);}
       v.set([...p,...unit(normal3),...T,...tint],11*k);
     }
     parts.push({v,image,slot:slot==='hair'||slot==='outfit'?slot:null,baseTint:tint});
   }
 }
 check(parts.length>0&&hi[1]-lo[1]>.001,'no upright actor geometry found');
 const size=height/(hi[1]-lo[1]),center=[(hi[0]+lo[0])*.5,lo[1],(hi[2]+lo[2])*.5];
 for(const p of parts)for(let i=0;i<p.v.length;i+=11)for(let a=0;a<3;a++)p.v[i+a]=(p.v[i+a]-center[a])*size;
 const actor={name:options.name??'Local actor',parts,height,triangles:total/3,hasSkin:skinCache.size>0,animationClips:doc.animations?.length??0,tintSlots:[...new Set(parts.map(p=>p.slot).filter(Boolean))],dispose:drop};
 tintLocalActor(actor,requestedTints);
 return actor;
 }catch(err){drop();throw err;}
}
export function tintLocalActor(actor,{hair,outfit}={}){
 const colors={hair:normalizeTint(hair??undefined),outfit:normalizeTint(outfit??undefined)};
 for(const p of actor.parts){
   const tint=colors[p.slot],c=tint?(p.image?tint.map((x,i)=>x*p.baseTint[i]):tint):p.baseTint;
   for(let i=8;i<p.v.length;i+=11)p.v.set(c,i);
 }
 return actor;
}
export function placeLocalActor(actor,{x=0,y=0,z=0,yaw=0}={},out){
 [x,y,z,yaw].forEach(n=>check(number(n),'invalid actor placement'));
 const c=Math.cos(yaw),s=Math.sin(yaw),res=out??[];
 for(const [j,p] of actor.parts.entries()){
   const r=res[j]??(res[j]={v:new Float32Array(p.v.length),image:p.image});
   if(r.v.length!==p.v.length)r.v=new Float32Array(p.v.length);
   r.image=p.image;r.v.set(p.v);
   for(let i=0;i<r.v.length;i+=11){
     const a=p.v[i],b=p.v[i+2],na=p.v[i+3],nb=p.v[i+5];
     r.v[i]=a*c+b*s+x;r.v[i+1]=p.v[i+1]+y;r.v[i+2]=-a*s+b*c+z;
     r.v[i+3]=na*c+nb*s;r.v[i+5]=-na*s+nb*c;
   }
 }
 res.length=actor.parts.length;return res;
}
