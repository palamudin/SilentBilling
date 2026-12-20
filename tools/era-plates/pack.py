from pathlib import Path
from PIL import Image,ImageOps
import numpy as np,sys,json,subprocess,time,os,shutil,os,shutil
root=Path(__file__).parent
exe=Path(os.environ.get('SBB_OIDN') or shutil.which('oidnDenoise') or '/tmp/sbb-oidn/oidn-2.5.1.x86_64.linux/bin/oidnDenoise')
def pack(folder):
 ref=json.loads((folder/'done.json').read_text());w,h=ref['size'];n=ref['id'];d=root/'dist';d.mkdir(exist_ok=True)
 im=Image.open(folder/'beauty.png').convert('RGB');source=np.array(im)
 assert im.size==(w,h)
 if denoiser and denoiser.is_file():
  p,q=folder/'source.pfm',folder/'denoised.pfm'
  with p.open('wb') as f:
   f.write(f'PF\n{w} {h}\n-1.0\n'.encode()); (source[::-1].astype('<f4')/255).tofile(f)
  subprocess.run([str(exe),'--device','cpu','--ldr',str(p),'--srgb','--threads','3','--output',str(q)],check=True,stdout=subprocess.DEVNULL)
  with q.open('rb') as f:
   assert f.readline().strip()==b'PF'
   ow,oh=map(int,f.readline().split());sc=float(f.readline());assert (ow,oh)==(w,h)
   a=np.fromfile(f,dtype='<f4' if sc<0 else '>f4').reshape((h,w,3))[::-1]
  im=Image.fromarray(np.uint8(np.clip(a,0,1)*255+.5))
  p.unlink();q.unlink()
 beauty=d/(n+'.webp');ImageOps.mirror(im).save(beauty,quality=92,method=5)
 zz=np.load(folder/'depth.npy')
 assert zz.shape==(h,w) and zz.max()-zz.min()>8
 zz=np.nan_to_num(zz[:,::-1],nan=88.,posinf=88.,neginf=-8.).clip(-8,88)
 z=np.around((zz+8)*65534/96).astype(np.uint16);out=np.zeros((*z.shape,3),np.uint8);out[...,0]=z>>8;out[...,1]=z&255
 target=d/(n+'-depth.png');Image.fromarray(out).save(target,optimize=True)
 value=np.asarray(Image.open(target)).astype(float);decoded=(value[:,:,0]*256+value[:,:,1])*96/65534-8
 worst=np.max(np.abs(decoded-zz));assert worst<=.00075
 check=zz[:,0];assert check.max()-check.min()>3
 ref.update(worstDepthQuantizationM=float(worst),beautyBytes=beauty.stat().st_size,depthBytes=target.stat().st_size,denoised=bool(denoiser and denoiser.is_file()))
 (d/(n+'.receipt.json')).write_text(json.dumps(ref,indent=1))
 print(ref,flush=True)
if __name__=='__main__':
 for s in sys.argv[1:]:pack(root/'raw'/s)
