"""Static virtual photography from exact era-world opaque/translucent boxes."""
import bpy, sys, json, math, os, traceback
from pathlib import Path
from mathutils import Vector
from math import sin,cos
root=Path(__file__).parent; width=int(os.environ.get('SBB_ERA_WIDTH','1920')); samples=int(os.environ.get('SBB_ERA_SAMPLES','8'))
cube_v=[(-.5,-.5,-.5),(-.5,-.5,.5),(-.5,.5,-.5),(-.5,.5,.5),(.5,-.5,-.5),(.5,-.5,.5),(.5,.5,-.5),(.5,.5,.5)]
cube_f=[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
# Window key, localized warm practicals, ambient grazing reflected color.
looks=[
 ((1,.66,.37),(.35,.58,1),2700,375,'1930s • smoky walnut, bronze and milk glass'),
 ((1,.76,.47),(.43,.66,.89),2520,355,'1940s • practical oak and matte steel'),
 ((1,.79,.59),(.34,.62,1),2300,400,'1950s • warm birch and lacquered surfaces'),
 ((1,.71,.59),(.38,.68,1),2380,432,'1960s • cherry timber and saturated textiles'),
 ((1,.68,.43),(.43,.70,1),2300,460,'1970s • woody amber and tactile cloth'),
 ((1,.87,.72),(.41,.70,1),2150,485,'1980s • honey plastic and fluorescent practicals'),
 ((1,.92,.84),(.36,.69,1),2090,445,'1990s • mineral grey and cream electronics'),
 ((1,.91,.81),(.48,.77,1),2290,408,'2000s • frosted glass and anodized trim'),
 ((1,.85,.71),(.39,.71,1),2600,380,'2010s • daylight and warm studio accents'),
 ((1,.91,.81),(.36,.68,1),2410,405,'2020s • architectural glass and contemporary lighting'),
]
def from_srgb(a):return a/12.92 if a<=.04045 else ((a+.055)/1.055)**2.4
def make(sc,name,data):
 o=bpy.data.objects.new(name,data);sc.collection.objects.link(o);return o
def lamp(sc,n,p,target,power,c,s,s2):
 d=bpy.data.lights.new(n,'AREA');d.energy=power;d.color=c;d.shape='RECTANGLE';d.size=s;d.size_y=s2
 o=make(sc,n,d);o.location=p;o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
def material(key,col,typ,kind):
 m=bpy.data.materials.new(key);m.use_nodes=True;n=m.node_tree.nodes;l=m.node_tree.links;p=n.get('Principled BSDF')
 lin=tuple(from_srgb(max(0,min(1,i))) for i in col)
 p.inputs['Base Color'].default_value=(*lin,1)
 if typ=='glass':
  p.inputs['Base Color'].default_value=(.76+lin[0]*.24,.76+lin[1]*.24,.76+lin[2]*.24,1);p.inputs['Transmission Weight'].default_value=.92;p.inputs['Roughness'].default_value=.095
  ray=n.new('ShaderNodeLightPath');tr=n.new('ShaderNodeBsdfTransparent');mix=n.new('ShaderNodeMixShader')
  l.new(ray.outputs['Is Shadow Ray'],mix.inputs[0]);l.new(p.outputs[0],mix.inputs[1]);l.new(tr.outputs[0],mix.inputs[2]);l.new(mix.outputs[0],n.get('Material Output').inputs[0])
  return m
 if typ=='emitter':
  p.inputs['Emission Color'].default_value=(*lin,1);p.inputs['Emission Strength'].default_value=1.45;p.inputs['Roughness'].default_value=.24
  return m
 rough,noise_scale, bump,metal={'wood':(.43,8,.0015,0),'fabric':(.87,84,.0024,0),'wall':(.7,21,.0025,0),'floor':(.48,45,.0014,0),'metal':(.31,148,.00026,.54),'solid':(.52,35,.0011,0)}[typ]
 p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 coord=n.new('ShaderNodeNewGeometry').outputs['Position']
 if typ=='wood':
  grain=n.new('ShaderNodeVectorMath');grain.operation='MULTIPLY';grain.inputs[1].default_value=(1,25,6);l.new(coord,grain.inputs[0]);coord=grain.outputs[0]
 bs=n.new('ShaderNodeTexNoise');bs.inputs['Scale'].default_value=noise_scale;bs.inputs['Detail'].default_value=2.2;l.new(coord,bs.inputs['Vector'])
 ramp=n.new('ShaderNodeValToRGB');ramp.color_ramp.elements[0].position=.07;ramp.color_ramp.elements[0].color=(*(c*.65 for c in lin),1)
 ramp.color_ramp.elements[1].position=.93;ramp.color_ramp.elements[1].color=(*(c*1.25 for c in lin),1)
 l.new(bs.outputs['Fac'],ramp.inputs[0]);l.new(ramp.outputs[0],p.inputs['Base Color'])
 rr=n.new('ShaderNodeMapRange');rr.inputs['To Min'].default_value=max(.06,rough-.12);rr.inputs['To Max'].default_value=min(.98,rough+.10)
 l.new(bs.outputs['Fac'],rr.inputs['Value']);l.new(rr.outputs[0],p.inputs['Roughness'])
 bumpN=n.new('ShaderNodeBump');bumpN.inputs['Strength'].default_value=.35;bumpN.inputs['Distance'].default_value=bump
 l.new(bs.outputs['Fac'],bumpN.inputs['Height']);l.new(bumpN.outputs[0],p.inputs['Normal'])
 return m
def cube(sc,name,floor,r,typ='solid'):
 x,y,z,a,hx,hy,hz,kind,R,G,B,alpha=r
 me=bpy.data.meshes.new(name); me.from_pydata([(u*2*hx,v*2*hz,w*2*hy) for u,v,w in cube_v],[],cube_f);me.update()
 o=make(sc,name,me);o.location=(x,z,y);o.rotation_euler.z=-a
 # Millimetre scale bevels retain silhouette and give lamp glints on chairs and furniture.
 if min(hx,hy,hz)>.013 and typ not in ('glass','emitter','floor'):
  b=o.modifiers.new('Geometric edge highlights','BEVEL');b.width=min(.017,min(hx,hy,hz)*.27);b.segments=2
 colors=tuple(round(i,3) for i in (R,G,B)); key=typ+':'+str(colors)
 if key not in floor: floor[key]=material(key,colors,typ,kind)
 me.materials.append(floor[key]);return o
def classify(r,e):
 x,y,z,a,hx,hy,hz,k,R,G,B,al=r
 if y<.035 and max(hx,hz)>1: return 'floor' if max(R,G,B) > .31 else 'fabric'
 if y>1.8 and hy<.047 and R>.54 and G>.52 and B>.37:return 'emitter'
 if y>.63 and y<1.35 and hy<.10 and max(hx,hz)>.32 and R>B*1.08:return 'wood'
 if (hy>.26 and min(hx,hz)<.12) or (max(hx,hz)>1 and hy>.38):return 'wall'
 if y>.2 and y<.9 and .16<min(hx,hz)<.4 and hy<.16:return 'fabric'
 if min(hx,hz)<.075 or (y>1.5 and hy>.25):return 'metal'
 return 'solid'
def bake(ident,p):
 src=json.loads(p.read_text());era=index(ident)
 for o in list(bpy.data.objects): bpy.data.objects.remove(o,do_unlink=True)
 for d in [bpy.data.meshes,bpy.data.materials,bpy.data.cameras,bpy.data.lights]:
  for id in list(d):
   if not id.users:d.remove(id)
 sc=bpy.context.scene;sc.use_nodes=False
 sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.cycles.samples=samples;sc.cycles.use_denoising=False
 sc.cycles.max_bounces=5;sc.cycles.diffuse_bounces=2;sc.cycles.glossy_bounces=4;sc.cycles.transmission_bounces=4
 sc.cycles.sample_clamp_indirect=4;sc.cycles.use_adaptive_sampling=True;sc.cycles.adaptive_threshold=.11
 sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGB'
 sc.render.resolution_x=width;sc.render.resolution_y=width*2//3;sc.render.resolution_percentage=100
 sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast';sc.view_settings.exposure=.20
 sc.world.use_nodes=True;bg=sc.world.node_tree.nodes.get('Background');bg.inputs[0].default_value=(.13,.18,.25,1);bg.inputs[1].default_value=.2
 camd=bpy.data.cameras.new('Shared cinematic orthographic');camd.type='ORTHO';camd.ortho_scale=36
 cam=make(sc,'Shared cinematic orthographic',camd);cam.location=(17.1,24.4,23.8);cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler();sc.camera=cam
 mats={};glass=[]
 cube(sc,'Neutral studio cyclorama',mats,[0,-.74,0,0,140,.085,140,0,.042,.055,.074,1],'floor')
 for n,r in enumerate(src['S']):
  if min(r[4:7])<=.00001:continue
  typ=classify(r,era)
  # Room rails near ceiling share the luminance of lamp diffusers in sRGB;
  # only authored fitting coordinates can emit.
  fixtures=src.get('lightRig',{}).get('positions',[])
  if typ=='emitter' and fixtures and not any(abs(r[0]-x)<.25 and abs(r[1]-y)<.14 and abs(r[2]-z)<.3 for x,y,z in fixtures):typ='metal'
  cube(sc,f'Box {n:04}',mats,r,typ)
 # Partly tucked-in task chairs: collision-neutral detail lies within the desk's
 # original tabletop footprint, never in a walkway, swept door or spawn point.
 for row in src.get('filmModels',[])[1:]:
  if row.get('name')!='desk':continue
  x,z,a=row['x'],row['z'],row['rot']
  def detail(name,dx,dy,dz,wx,wy,wz,typ,col):
   x2=x+dx*cos(a)+dz*sin(a);z2=z-dx*sin(a)+dz*cos(a)
   return cube(sc,name,mats,[x2,dy,z2,a,wx*.5,wy*.5,wz*.5,0,*col,1],typ)
  dark=(.22,.147,.096) if era<4 else (.16,.19,.18)
  metal=(.21,.175,.145) if era<4 else (.19,.22,.23)
  if era<4:
   # Period-correct paint-baked legends, ribbed steel return and wood base.
   # Existing lamp at left; the typewriter lives atop the authored right tray.
   if int(round(abs(x)*10))%3!=1:
    body=(.135,.16,.15);caps=(.35,.32,.23)
    detail('Enameled typewriter chassis',.26,.836,-.025,.38,.068,.26,'metal',body)
    detail('Rounded typewriter platen',.26,.918,-.105,.335,.056,.057,'solid',(.071,.081,.074))
    detail('Typewriter paper behind platen',.26,.948,-.105,.228,.088,.005,'solid',(.76,.715,.598))
    # Ten × three fitted keys; all share one mesh in local units for fast BVH upload.
    verts=[];polys=[]
    for i in range(3):
     for j in range(10):
      dx=.122+j*.031;dz=.021+i*.046;yy=.879-i*.003
      k=len(verts)
      verts.extend([(dx+u*.019,dz+v*.023,yy+w*.013) for u,v,w in cube_v]);polys.extend(tuple(k+m for m in p) for p in cube_f)
    keyMesh=bpy.data.meshes.new('30 typewriter keys'); keyMesh.from_pydata(verts,[],polys);keyMesh.update()
    keyTop=make(sc,'Typewriter mechanical keybank',keyMesh)
    keyTop.location=(x,z,0);keyTop.rotation_euler.z=-a
    key='Vintage keycap satin'
    if key not in mats:mats[key]=material(key,caps,'solid',0)
    keyMesh.materials.append(mats[key])
   else:
    for ll in range(3):
     detail('Clipped case load ledger',.26+ll*.025,.830+ll*.021,-.035+ll*.01,.26-ll*.022,.026,.21,'solid',(.61-ll*.07,.55-ll*.055,.42-ll*.04))
   # Add the glass shade to existing period desk lamp, centered on its original fixture.
   detail('Banker shade / bottle green',-.479,1.068,-.16,.226,.050,.158,'solid',(.115,.247,.171))
  else:
   for ll in range(2):
    detail('Printed assignment binder',-.46+.04*ll,.832+.019*ll,.045,.18,.025,.19,'solid',(.34+.11*ll,.22+.078*ll,.19+.053*ll))
   detail('Mouse / satin graphite',.405,.837,.135,.065,.039,.097,'solid',(.18,.19,.20))
   detail('Unoccupied monitor desk stand',.16,.83,-.14,.28,.041,.17,'metal',(.18,.19,.20))
   if era>=7:
    detail('Narrow monitor stem',.16,.913,-.135,.045,.162,.043,'metal',(.17,.21,.22))
  detail('Tucked woven desk chair',0,.464,.09,.45,.052,.39,'wood' if era<4 else 'fabric',dark)
  detail('Tucked contoured chair back',0,.612,.263,.408,.25,.065,'wood' if era<4 else 'fabric',dark)
  for dx in (-.165,.165):
   detail('Chair steel rear upright',dx,.43,.251,.041,.70,.041,'wood' if era<4 else 'metal',metal)
   detail('Chair steel front leg',dx,.218,-.048,.041,.43,.041,'wood' if era<4 else 'metal',metal)

 for n,r in enumerate(src['A']):
  if min(r[4:7])<=.00001:continue
  glass.append(cube(sc,f'Architectural glazing {n:03}',mats,r,'glass'))
 # A lived-in miniature: small reflective leaves only on the authored storage top.
 # No new collision footprints or room clearance changes.
 caps=[r for r in src['S'] if .90<r[1]<1.04 and .014<r[5]<.041 and r[4]>.47 and r[6]>.26]
 if caps:
  import random
  rr=random.Random(400+era);x,y,z,a,hx,hy,hz,*rest=caps[0]
  top=y+hy;x+=hx*.53;z-=hz*.27
  bpy.ops.mesh.primitive_cone_add(vertices=24,radius1=.092,radius2=.132,depth=.188,location=(x,z,top+.094))
  pot=bpy.context.object;pot.name='Glazed stoneware desktop pot';pot.data.materials.append(material('Crock glaze',(.357,.239,.164),'solid',0))
  greens=[material('Foliage '+str(i),(.175+i*.025,.24+i*.034,.115+i*.014),'solid',0) for i in range(3)]
  for j in range(13):
   angle=j*2.399+rr.random()*.35;big=rr.uniform(.11,.22);wid=rr.uniform(.028,.047)
   c=Vector((x+cos(angle)*.027,z+sin(angle)*.028,top+.16+rr.random()*.15))
   up=Vector((0,0,1));v=Vector((cos(angle),sin(angle),0));q=Vector((-sin(angle),cos(angle),0));vs=[]
   for t in (0,.33,.66,1):
    p=c+v*(big*t)+up*(.138*t+.036*sin(t*math.pi))
    d=wid*max(.025,sin(t*math.pi));vs.extend([p-q*d,p+up*(.008*sin(t*math.pi)),p+q*d])
   ps=[(i*3+k,i*3+k+1,(i+1)*3+k+1,(i+1)*3+k) for i in range(3) for k in range(2)]
   me=bpy.data.meshes.new('Botanical folded edge');me.from_pydata(vs,[],ps);me.update()
   ob=make(sc,'Live leaves',me);me.materials.append(greens[j%3])
 key,fill,power,practical,brief=looks[era]
 lamp(sc,'Directional daylight through outer walls',(-7.6,-9.7,6.35),(2.55,2.05,0),power,key,8.4,3.25)
 lamp(sc,'Cool skylight softbox',(9.1,-6.35,7.6),(1.1,2.35,0),880,fill,10.5,4.1)
 lamp(sc,'Exterior reflected environment',(2.8,9.2,9.5),(0,0,0),530,(.74,.85,1),12,4.4)
 # Use the generator's authored lamp boxes where available instead of inventing furniture clearances.
 authorities=[]
 for r in src['S']:
  if classify(r,era)!='emitter':continue
  x,y,z=r[:3]
  if not any((x-u)**2+(z-v)**2<4 for u,v in authorities):authorities.append((x,z))
 positions=src.get('lightRig',{}).get('positions',[])
 if positions:
  warm=src['lightRig'].get('warm',[1,.81,.59])
  for j,(x,y,z) in enumerate(positions):
   lamp(sc,'Authored fitting '+str(j),(x,z,y-.075),(x,z,0),practical,warm,1.7,.32)
 else:
  for j,(x,z) in enumerate(authorities[:10] or [(-8,-3),(-2,-2.6),(4,-3.6),(8,4.4)]):
   lamp(sc,'Fallback fitting '+str(j),(x,z,3.2),(x,z,0),practical,(1,.81,.59),1.7,.7)
 sc.view_layers[0].use_pass_z=True
 dest=root/'raw'/ident;dest.mkdir(parents=True,exist_ok=True)
 # Single traversal: Cycles can render Z while beauty is computed, but hide glass only for Z.
 # Leaf renderer ignores door geometry because keyed door glass is composited live.
 sc.render.filepath=str(dest/'beauty.png')
 bpy.ops.render.render(write_still=True)
 for o in glass:o.hide_render=True
 sc.use_nodes=True;ns=sc.node_tree.nodes;ns.clear();rl=ns.new('CompositorNodeRLayers');out=ns.new('CompositorNodeOutputFile');out.base_path=str(dest);out.file_slots[0].path='opaque-';out.format.file_format='OPEN_EXR';out.format.color_depth='32';out.format.color_mode='RGB'
 sc.node_tree.links.new(rl.outputs['Depth'],out.inputs[0]);sc.cycles.samples=1
 bpy.ops.render.render()
 # Preserve float data during extraction, no color management.
 import numpy as np
 im=bpy.data.images.load(str(dest/'opaque-0001.exr'),check_existing=False);w,h=im.size
 buf=np.empty(w*h*4,np.float32);im.pixels.foreach_get(buf);np.save(dest/'depth.npy',buf.reshape(h,w,4)[::-1,:,0]);bpy.data.images.remove(im)
 (dest/'done.json').write_text(json.dumps({'id':ident,'size':[w,h],'opaqueBoxes':len(src['S']),'glassBoxes':len(src['A']),'lighting':brief}))
 print('FINISHED',ident,brief,flush=True)
def index(i): return (int(next(s for s in i.split('-') if s.isdigit()))-1930)//10
if __name__=='__main__':
 args=sys.argv[sys.argv.index('--')+1:];failures=0
 for p in map(Path,args):
  try:bake(p.stem,p)
  except Exception:
   failures+=1;traceback.print_exc()
 if failures:sys.exit(1)
