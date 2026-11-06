"""Coiffure dédiée additive depuis les cartes Epic Long Straight déjà installées.
Blender isolé : --background --factory-startup --python-exit-code 1 --python <ce fichier>.
Racines latéralisées, longueurs prolongées et ondulations larges ; aucun volume-coque.
Les atlas et les anciens assets restent identiques.
"""
from pathlib import Path
import hashlib,json,math
import bpy
import numpy as np
from mathutils import Vector
root=Path(__file__).resolve().parents[1]
folder=root/'apps/web-studio/public/assets/avatars/makeup-neutral/hair'
manifest=json.loads((folder/'manifest.json').read_text())
style='long-side-waves';model='long-side-waves-v4';destination=folder/(style+'-v4.glb')
if destination.exists():raise RuntimeError('Asset déjà présent : aucun écrasement autorisé.')
if style in manifest['styles'] and manifest['styles'][style].get('derivation',{}).get('model') not in ['long-side-waves-v1','long-side-waves-v2','long-side-waves-v3']:raise RuntimeError('Entrée étrangère ou déjà qualifiée.')
source=manifest['styles']['long-straight']
profile=json.loads((root/'apps/web-studio/src/hair-profile.json').read_text())
centre=np.array([0,1.632,.021]);grid=np.array(profile['points']).reshape(profile['rows']+1,profile['columns']+1,3)
radii=np.linalg.norm(grid-centre,axis=2)
def smooth(t):t=max(0,min(1,t));return t*t*(3-2*t)
def scalp_gap(p):
 d=p-centre;r=np.linalg.norm(d);polar=math.acos(np.clip(d[1]/r,-1,1))
 if polar>1.85:return math.inf
 u=((math.atan2(d[0],d[2])+math.pi)/(2*math.pi)%1)*profile['columns'];v=min(profile['rows']-1e-5,polar/profile['maxPolar']*profile['rows'])
 x,y=int(u),int(v);fx,fy=u-x,v-y
 radius=(radii[y,x]*(1-fx)+radii[y,x+1]*fx)*(1-fy)+(radii[y+1,x]*(1-fx)+radii[y+1,x+1]*fx)*fy
 return r-radius
def sculpt(p,card):
 x,y,z=p;front=smooth((z+.04)/.14)
 # Déplacer la raie sans translation rigide de toute la coiffure.
 crown=smooth((y-1.625)/.09)*math.exp(-(x/.075)**2)
 nx=x-.024*crown*(.35+.65*front)
 drop=max(0,1.62-y); t=smooth(drop/.09)
 extension,side,phase_offset,front_card=card
 ny=y-drop*(extension-1)
 nz=z
 phase=(1.62-ny)*2*math.pi/.23 + phase_offset
 envelope=t*(.72+.28*front)
 # Grandes vagues continues, identiques sur les deux bords de chaque carte.
 nx+=side*.025*envelope*math.sin(phase)
 nz+=.030*envelope*math.cos(phase+.35)+front*.010*t
 # Ouvrir les longueurs au contact des épaules ; conserver la masse derrière le cou.
 lower=smooth((1.50-ny)/.16)
 nx+=side*.035*lower
 # Les cartes déjà devant restent devant le buste. Les cartes de nuque
 # conservent leur côté : aucun repli à travers l’axe central d’une bande.
 if front_card:nz+=max(0,.135-z)*lower
 # Balayage latéral sur le front, distinct du déplacement de la raie au sommet.
 sweep=smooth((x+.005)/.055)*front*math.exp(-((y-1.655)/.045)**2)
 nx-=.028*sweep;ny-=.007*sweep;nz+=.012*sweep
 q=np.array([nx,ny,nz]);gap=scalp_gap(q)
 if gap<.0015:q+=(q-centre)/np.linalg.norm(q-centre)*(.0015-gap)
 return q

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(folder/source['geometry']))
before=[];after=[];triangles=0
for obj in [o for o in bpy.context.scene.objects if o.type=='MESH']:
 m=obj.matrix_world.copy();inv=m.inverted()
 points=[]
 for vertex in obj.data.vertices:
  world=m@vertex.co;points.append([world.x,world.z,-world.y])
 points=np.array(points);parents=list(range(len(points)))
 def find(i):
  while parents[i]!=i:parents[i]=parents[parents[i]];i=parents[i]
  return i
 for edge in obj.data.edges:parents[find(edge.vertices[1])]=find(edge.vertices[0])
 groups={}
 for i in range(len(points)):groups.setdefault(find(i),[]).append(i)
 cards={}
 for key,indices in groups.items():
  ps=points[indices];tip=ps[ps[:,1]<ps[:,1].min()+.008].mean(0);span=np.ptp(ps[:,1])
  random=(math.sin(key*12.9898+78.233)*43758.5453)%1
  extension=1.65
  if span>.14 and tip[2]>-.025:
   extension=min(3.5,(1.62-(1.235+.045*random))/max(.05,1.62-tip[1]))
  side=1 if ps[:,0].mean()>=0 else -1
  cards[key]=(extension,side,side*.28+(random-.5)*.75,tip[2]>-.025)
 for vertex in obj.data.vertices:
  p=points[vertex.index];q=sculpt(p,cards[find(vertex.index)])
  vertex.co=inv@Vector((q[0],-q[2],q[1]));before.append(p);after.append(q)
 obj.data.update();triangles+=sum(len(p.vertices)-2 for p in obj.data.polygons)
 obj.name='LongSideWaves_'+obj.name
 # Le GLB reconstruit ses normales/tangentes depuis les cartes sculptées.
 if obj.data.has_custom_normals:
  bpy.context.view_layer.objects.active=obj
  bpy.ops.mesh.customdata_custom_splitnormals_clear()
bpy.ops.export_scene.gltf(filepath=str(destination),export_format='GLB',export_tangents=True,export_materials='EXPORT',export_yup=True,export_animations=False)
data=destination.read_bytes();before=np.array(before);after=np.array(after)
entry={**source,'sourceName':'Hair_L_Straight / sculpture locale '+model,'geometry':destination.name,'triangles':triangles,
 'files':{destination.name:{'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()},source['attribute']:source['files'][source['attribute']],source['tangent']:source['files'][source['tangent']]},
 'gltfBoundsMetres':[after.min(0).tolist(),after.max(0).tolist()],
 'derivation':{'model':model,'sourceGeometry':source['geometry'],'sourceSha256':hashlib.sha256((folder/source['geometry']).read_bytes()).hexdigest(),'reference':'photo fournie par utilisateur, 3 novembre 2026','minimumScalpClearanceMetres':.0015}}
manifest=json.loads((folder/'manifest.json').read_text());manifest['styles'][style]=entry
(folder/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
report={'model':model,'source':source['geometry'],'file':destination.name,'triangles':triangles,'vertices':len(after),'beforeBounds':[before.min(0).tolist(),before.max(0).tolist()],'afterBounds':[after.min(0).tolist(),after.max(0).tolist()],'maxDisplacementMetres':float(np.linalg.norm(after-before,axis=1).max()),'sharedAtlases':[source['attribute'],source['tangent']]}
(root/'pipeline/metahuman/long-side-waves.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
