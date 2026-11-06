"""Lot additif : deux bijoux inspirés de photos, sans réexporter le premier lot."""
import bpy, math, json, hashlib, importlib.util
from pathlib import Path
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('atelier',Path(__file__).with_name('create-photo-models.py'))
a=importlib.util.module_from_spec(spec); spec.loader.exec_module(a)
OUT=ROOT/'assets-source/jewelry/blender-photo-03-v1'
PREVIEW=ROOT/'output/jewelry-blender-03-2026-11-03'
for p in [OUT,PREVIEW]: p.mkdir(parents=True,exist_ok=True)

def tube(name,points,radius,sides=8,closed=False,part='pendant'):
    # Repère continu sur toute la courbe : pas de changement d'axe en plein anneau.
    points=[Vector(p) for p in points]; vertices=[]; faces=[]
    tangents=[(points[(i+1)%len(points)]-points[(i-1)%len(points)] if closed else
               points[min(i+1,len(points)-1)]-points[max(i-1,0)]).normalized() for i in range(len(points))]
    axes=[Vector((1,0,0)),Vector((0,1,0)),Vector((0,0,1))]
    ref=min(axes,key=lambda axis:max(abs(axis.dot(t)) for t in tangents))
    for p,t in zip(points,tangents):
        u=(ref-t*ref.dot(t)).normalized(); v=t.cross(u)
        for j in range(sides): vertices.append(p+radius*(u*math.cos(math.tau*j/sides)+v*math.sin(math.tau*j/sides)))
    for i in range(len(points) if closed else len(points)-1):
        for j in range(sides): faces.append((i*sides+j,i*sides+(j+1)%sides,((i+1)%len(points))*sides+(j+1)%sides,((i+1)%len(points))*sides+j))
    if not closed: faces.extend([tuple(reversed(range(sides))),tuple((len(points)-1)*sides+j for j in range(sides))])
    return a.mesh(name,vertices,faces,part=part,smooth=True)
a.tube=tube

def twisted():
    # Section à trois lobes tournant autour d'une créole ouverte ; creux réellement sculptés.
    vertices=[]; faces=[]; steps=168; sides=18; r=.008
    for i in range(steps+1):
        t=.13+(math.tau-.48)*i/steps
        centre=Vector((r*math.sin(t),-r+r*math.cos(t),0))
        radial=Vector((math.sin(t),math.cos(t),0)); depth=Vector((0,0,1))
        for j in range(sides):
            u=math.tau*j/sides
            section=.00090*(1+.24*math.cos(3*u-11*t))
            vertices.append(centre+section*(radial*math.cos(u)+depth*math.sin(u)))
    for i in range(steps):
        for j in range(sides): faces.append((i*sides+j,i*sides+(j+1)%sides,(i+1)*sides+(j+1)%sides,(i+1)*sides+j))
    faces.extend([tuple(reversed(range(sides))),tuple(steps*sides+j for j in range(sides))])
    a.mesh('Créole sculptée à torsades',vertices,faces,smooth=True)
    a.tube('Charnière de la créole',[(0,0,0),(.00104,-.00007,0)],.00040,10)

def pearls():
    # Deux maillons allongés, un rond, des raccords et une perle de 7 mm.
    for n,cy in enumerate([-.0045,-.018]):
        points=[]
        for i in range(56):
            t=math.tau*i/56
            points.append((.00165*math.sin(t),cy+.0043*math.copysign(abs(math.cos(t))**.65,math.cos(t)),0))
        a.tube(f'Maillon allongé {n+1}',points,.00034,8,True)
    a.tube('Maillon rond',[(.00205*math.sin(math.tau*i/40),-.01125+.00205*math.cos(math.tau*i/40),0) for i in range(40)],.00034,8,True)
    for j,cy in enumerate([-.0089,-.0137,-.0229]):
        a.tube(f'Anneau de liaison {j+1}',[(0,cy+.00085*math.cos(math.tau*i/24),.00055*math.sin(math.tau*i/24)) for i in range(24)],.00022,8,True)
    a.tube('Tige dans la perle',[(0,-.0234,0),(0,-.027,0)],.00027,10)
    a.tube('Calotte de la perle',[(.0009*math.sin(math.tau*i/32),-.0242,.0009*math.cos(math.tau*i/32)) for i in range(32)],.00027,8,True)
    vertices=[]; faces=[]; rings=20; sides=32
    for i in range(rings+1):
        theta=math.pi*i/rings
        for j in range(sides):
            phi=math.tau*j/sides; r=.0035
            vertices.append((r*math.sin(theta)*math.cos(phi),-.0275+r*math.cos(theta),r*math.sin(theta)*math.sin(phi)))
    for i in range(rings):
        for j in range(sides):
            k=i*sides+j; nxt=i*sides+(j+1)%sides
            if i>0: faces.append((k,nxt,k+sides))
            if i<rings-1: faces.append((nxt,nxt+sides,k+sides))
    a.mesh('Perle blanche satinée',vertices,faces,role='pearl',smooth=True)

MODELS=[
 {'id':'atelier-twist','label':'Créole · torsadée','build':twisted,'animated':True,'pivot':[0,-.0024,.0040],'centre':(0,-.009,.0026),'span':.026,
  'reference':'https://www.therealreal.com/products/jewelry/earrings/hoop/mejuri-twisted-hoop-earrings-p3ewj'},
 {'id':'atelier-pearl-chain','label':'Pendante · chaîne et perle','build':pearls,'animated':True,'pivot':[0,-.0015,.0026],'centre':(0,-.016,.0026),'span':.042,
  'reference':'https://www.rummeles.com/jewelry-collections/earrings/mikimoto-akoya-cultured-pearl-m-code-chain-earrings-meq10171axxk.html'},
]
manifest={'schemaVersion':'blender-photo-jewelry-v1','collection':'blender-photo-03-v1','createdAt':'2026-11-03','blender':bpy.app.version_string,
          'generator':'scripts/jewelry/create-photo-collection-03.py','thirdPartyMeshes':False,'referencePhotosBundled':False,'models':[]}
for model in MODELS:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.unit_settings.system='METRIC'
    bpy.context.preferences.filepaths.save_version=0
    a.MATERIALS=a.setup_materials()
    material=a.MATERIALS['metal'].copy(); material.name='Perle blanche'
    shader=next(n for n in material.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value=(.89,.85,.77,1)
    shader.inputs['Metallic'].default_value=0; shader.inputs['Roughness'].default_value=.24
    shader.inputs['Coat Weight'].default_value=.8; shader.inputs['Coat Roughness'].default_value=.1
    a.MATERIALS['pearl']=material
    if model['id']=='atelier-twist':
        a.tube('Tige fixe du lobe',[(0,0,-.0022),(0,0,.0017)],.00028,10,part='attachment')
        a.tube('Raccord fixe dégagé',[(0,0,.0017),(0,-.001,.0033),(0,-.0024,.0040)],.00043,10,part='attachment')
        a.tube('Sertissure de fixation',[(.00085*math.cos(math.tau*i/24),.00085*math.sin(math.tau*i/24),.0016) for i in range(24)],.00022,8,True,'attachment')
    else: a.attachment()
    model['build'](); pivot=model['pivot']
    for obj in bpy.data.objects:
        if obj.type=='MESH' and obj.get('part')=='pendant': obj.location=a.xyz(pivot)
    bpy.context.view_layer.update()
    result={'model':model['id']+'-v1','author':'Makeup Lab 3D','source':'Création Blender originale à partir de références photographiques',
            'referencePhoto':model['reference'],'license':'Projet — création locale, aucun mesh tiers','animated':model['animated'],'pivot':pivot,
            'attachment':a.export('attachment',pivot,tuple(a.MATERIALS)), 'pendant':a.export('pendant',pivot,tuple(a.MATERIALS))}
    web=a.DATA/(model['id']+'.json'); web.write_text(json.dumps(result,separators=(',',':'))+'\n')
    bpy.ops.object.select_all(action='SELECT')
    glb=OUT/(model['id']+'.glb'); blend=OUT/(model['id']+'.blend')
    bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',use_selection=True,export_yup=True)
    a.preview(PREVIEW/(model['id']+'-blender.png'),model['centre'],model['span'])
    bpy.context.scene['references']=model['reference']; bpy.context.scene['web_pivot']=pivot
    bpy.ops.wm.save_as_mainfile(filepath=str(blend))
    record={k:result[k] for k in ['model','author','source','referencePhoto','license','animated','pivot']}
    record.update({'label':model['label'],'triangles':{part:len(result[part]['index'])//3 for part in ['attachment','pendant']},
                   'files':[{'path':str(p.relative_to(ROOT)),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in [web,blend,glb]]})
    manifest['models'].append(record); print('MODEL',model['id'],record['triangles'],flush=True)
(ROOT/'pipeline/jewelry/blender-photo-03-v1.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
