"""Lot additif : trois bijoux inspirés de photos, sans réexporter le premier lot."""
import bpy, math, json, hashlib, importlib.util
from pathlib import Path
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('atelier',Path(__file__).with_name('create-photo-models.py'))
a=importlib.util.module_from_spec(spec); spec.loader.exec_module(a)
OUT=ROOT/'assets-source/jewelry/blender-photo-02-v1'
PREVIEW=ROOT/'output/jewelry-blender-02-2026-11-03'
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

def links():
    # Trois ovales organiques entrelacés dans des plans alternés.
    for j,angle in enumerate([.18,math.pi/2+.18,.18]):
        points=[]
        for i in range(72):
            t=math.tau*i/72
            x=.00225*math.copysign(abs(math.sin(t))**.8,math.sin(t))*(1+.055*math.cos(3*t+j))
            y=-.0045-j*.0067+.00435*math.cos(t)
            points.append((x*math.cos(angle),y,x*math.sin(angle)))
        a.tube(f'Maillon organique {j+1}',points,.00062,10,True)

def blossom():
    # Cinq pétales séparés, sertis par deux griffes chacun ; fleur rigide.
    outline=[(0,-1),(-.56,-.57),(-.86,-.12),(-1,.42),(-.73,.86),(0,1),(.73,.86),(1,.42),(.86,-.12),(.56,-.57)]
    for j in range(5):
        theta=math.tau*j/5; c=Vector((math.sin(theta)*.0036,math.cos(theta)*.0036,0))
        # Rotation du contour autour de Z : la pointe se tourne vers le centre.
        def rotate(x,y): return (x*math.cos(theta)+y*math.sin(theta),-x*math.sin(theta)+y*math.cos(theta))
        # a.stone prend un contour déjà exprimé dans son plan ; dimensions isotropes.
        points=[rotate(x*.0019,y*.0026) for x,y in outline]
        obj=a.stone(f'Pétale facetté {j+1}',points,c,1,1,.00125)
        obj['role']='rose-crystal'; obj.data.materials[0]=a.MATERIALS['rose-crystal']
        a.tube(f'Corbeille pétale {j+1}',[(c.x+x,c.y+y,-.00025) for x,y in points],.00018,8,True)
        for k in [3,7]:
            x,y=points[k]
            a.tube(f'Griffe pétale {j+1}-{k}',[(c.x+x*.9,c.y+y*.9,-.0006),(c.x+x,c.y+y,0),(c.x+x*.91,c.y+y*.91,.00045)],.00021,8)
        a.tube(f'Rayon arrière {j+1}',[(0,0,-.0007),(c.x,c.y,-.0007)],.00022,8)
    obj=a.stone('Cœur améthyste',a.ROUND,(0,0,.00065),.0018,.0018,.0011)
    obj['role']='amethyst'; obj.data.materials[0]=a.MATERIALS['amethyst']
    a.tube('Sertissure du cœur',[(.0019*math.cos(math.tau*i/32),.0019*math.sin(math.tau*i/32),.0004) for i in range(32)],.00017,8,True)
    a.stone('Éclat central',a.ROUND,(0,0,.0013),.00045,.00045,.0004)

def blade(name,top,length,angle):
    # Lame plate aux arêtes adoucies, plus fidèle aux franges photographiées qu'un fil.
    centre=Vector(top); down=Vector((math.sin(angle),-math.cos(angle),0)); right=Vector((math.cos(angle),math.sin(angle),0))
    vertices=[]
    for z in [-.00018,.00018]:
        for x,y in [(-.00038,0),(.00038,0),(.00038,length),(-.00038,length)]:
            vertices.append(centre+down*y+right*x+Vector((0,0,z)))
    obj=a.mesh(name,vertices,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
    bpy.context.view_layer.objects.active=obj; obj.select_set(True)
    modifier=obj.modifiers.new('Arêtes polies','BEVEL'); modifier.width=.00010; modifier.segments=2
    bpy.ops.object.modifier_apply(modifier=modifier.name); obj.select_set(False)

def fan():
    r=.0041
    a.tube('Anneau frontal fin',[(r*math.sin(math.tau*i/64),-r+r*math.cos(math.tau*i/64),0) for i in range(64)],.00033,8,True)
    for j in range(-4,5):
        t=j*.14; x=r*math.sin(t); y=-r-r*math.cos(t)
        a.tube(f'Anneau de frange {j+5}',[(x,y-.0003+.00062*math.cos(math.tau*i/20),.00042*math.sin(math.tau*i/20)) for i in range(20)],.00014,6,True)
        blade(f'Frange polie {j+5}',(x,y-.00072,0),.0042+.0098*(1-abs(j)/4)**.7,j*.058)

MODELS=[
    {'id':'atelier-links','label':'Pendante · maillons ovales','build':links,'animated':True,'pivot':[0,-.0015,.0026],'centre':(0,-.012,.002),'span':.032,
     'reference':'https://www.zalando.de/missoma-molten-ovate-triple-link-drop-ohrringe-gold-coloured-0mi51l00h-f11.html'},
    {'id':'atelier-blossom','label':'Fleur · cristaux roses','build':blossom,'animated':False,'pivot':[0,0,.0034],'centre':(0,0,.0034),'span':.020,
     'reference':'https://fourseasonsjewelry.com/idyllia-stud-earrings-flower-pink-gold-tone-plated-5650563-swarovski/'},
    {'id':'atelier-fan','label':'Pendante · éventail','build':fan,'animated':True,'pivot':[0,-.0015,.0026],'centre':(0,-.012,.002),'span':.032,
     'reference':'https://www.oliverbonas.com/jewellery/aida-fine-circle-bar-fan-earrings'},
]
manifest={'schemaVersion':'blender-photo-jewelry-v1','collection':'blender-photo-02-v1','createdAt':'2026-11-03','blender':bpy.app.version_string,
          'generator':'scripts/jewelry/create-photo-collection-02.py','thirdPartyMeshes':False,'referencePhotosBundled':False,'models':[]}
for model in MODELS:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.unit_settings.system='METRIC'
    bpy.context.preferences.filepaths.save_version=0
    a.MATERIALS=a.setup_materials()
    for role,colour in [('rose-crystal',(.80,.42,.56,1)),('amethyst',(.35,.075,.32,1))]:
        material=a.MATERIALS['crystal'].copy(); material.name=role
        next(n for n in material.node_tree.nodes if n.type=='BSDF_PRINCIPLED').inputs['Base Color'].default_value=colour
        a.MATERIALS[role]=material
    if model['id']=='atelier-blossom':
        a.tube('Tige fixe du lobe',[(0,0,-.0022),(0,0,.0034)],.00028,10,part='attachment')
        a.tube('Rondelle arrière',[(.0008*math.cos(math.tau*i/24),.0008*math.sin(math.tau*i/24),.0016) for i in range(24)],.00020,8,True,'attachment')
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
(ROOT/'pipeline/jewelry/blender-photo-02-v1.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
