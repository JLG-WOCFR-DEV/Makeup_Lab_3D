"""Deux maillages originaux, modelés dans Blender à partir de références photo.

Pas de modèle téléchargé. Coordonnées de travail : X droite, Y haut, Z avant,
en mètres ; conversion vers le Z vertical de Blender à la création du mesh.
Les photos restent dans output/, ne sont ni embarquées ni utilisées en texture.
"""
import bpy, json, math, hashlib
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'assets-source/jewelry/blender-photo-v1'
DATA = ROOT / 'apps/web-studio/src/data'
PREVIEW = ROOT / 'output/jewelry-blender-2026-11-03'
for folder in (OUT, DATA, PREVIEW): folder.mkdir(parents=True, exist_ok=True)
TAU = math.tau
REFS = {
    'atelier-pear': 'https://charlesfish.co.uk/products/swarovski-millenia-pear-drop-hoop-earrings-5636716',
    'atelier-crossover': 'https://www.pandorashop.co.za/crossover-pave-hoop-earrings',
}
def xyz(p): return (p[0], -p[2], p[1])
def web(p): return (p[0], p[2], -p[1])
def mesh(name, vertices, faces, role='metal', part='pendant', smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata([xyz(v) for v in vertices], [], faces); data.update()
    obj = bpy.data.objects.new(name, data); bpy.context.collection.objects.link(obj)
    obj['role'] = role; obj['part'] = part; data.materials.append(MATERIALS[role])
    for face in data.polygons: face.use_smooth = smooth
    # Normales extérieures cohérentes, y compris les facettes des pierres.
    bpy.context.view_layer.objects.active = obj; obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    obj.select_set(False)
    return obj

def tube(name, points, radius, sides=8, closed=False, part='pendant'):
    points = [Vector(p) for p in points]; vertices=[]; faces=[]
    for i, p in enumerate(points):
        tangent = (points[(i+1)%len(points)] - points[(i-1)%len(points)] if closed else
                   points[min(i+1,len(points)-1)] - points[max(i-1,0)]).normalized()
        ref = Vector((1,0,0)) if abs(tangent.x)<.85 else Vector((0,0,1))
        u = (ref-tangent*ref.dot(tangent)).normalized(); v = tangent.cross(u)
        for j in range(sides): vertices.append(p+radius*(u*math.cos(TAU*j/sides)+v*math.sin(TAU*j/sides)))
    for i in range(len(points) if closed else len(points)-1):
        for j in range(sides): faces.append((i*sides+j,i*sides+(j+1)%sides,((i+1)%len(points))*sides+(j+1)%sides,((i+1)%len(points))*sides+j))
    if not closed: faces.extend([tuple(reversed(range(sides))), tuple((len(points)-1)*sides+j for j in range(sides))])
    return mesh(name,vertices,faces,part=part,smooth=True)

def stone(name, outline, centre, width, height, depth, axis=(0,0,1), part='pendant'):
    """Table, couronne triangulée, rondiste et pavillon, sans normales lissées."""
    n=len(outline); axis=Vector(axis).normalized(); u=Vector((1,0,0))
    if abs(axis.dot(u))>.9: u=Vector((0,1,0))
    u=(u-axis*u.dot(axis)).normalized(); v=axis.cross(u); c=Vector(centre)
    vertices=[]
    for scale,z in [(.48,depth*.38),(1,0),(1,-depth*.10),(.22,-depth*.65)]:
        for x,y in outline: vertices.append(c+u*x*width*scale+v*y*height*scale+axis*z)
    faces=[tuple(range(n))]
    for layer in range(3):
        for i in range(n):
            a=layer*n+i; b=layer*n+(i+1)%n; d=(layer+1)*n+i; e=(layer+1)*n+(i+1)%n
            faces.extend([(a,b,e),(a,e,d)])
    vertices.append(c-axis*depth*.85)
    for i in range(n): faces.append((3*n+i,3*n+(i+1)%n,4*n))
    return mesh(name,vertices,faces,'crystal',part)

ROUND=[(math.cos(TAU*i/8),math.sin(TAU*i/8)) for i in range(8)]
def pave(name, centres, normals, radius):
    for i,(c,n) in enumerate(zip(centres,normals)):
        stone(f'{name} pierre {i+1:02}',ROUND,c,radius,radius,radius*.8,n)

def attachment():
    tube('Tige fixe du lobe',[(0,0,-.0022),(0,0,.0017)],.00028,10,part='attachment')
    tube('Raccord fixe',[(0,0,.0017),(0,-.0007,.0023),(0,-.0015,.0026)],.00043,10,part='attachment')
    tube('Sertissure de fixation',[(.00085*math.cos(TAU*i/24),.00085*math.sin(TAU*i/24),.0016) for i in range(24)],.00022,8,True,'attachment')

def pear():
    # Petite créole ouverte autour du raccord, puis goutte sertie et anneau mobile.
    r=.0035
    tube('Petite créole',[(0,-r+r*math.cos(TAU*i/64),.0024*math.sin(TAU*i/64)) for i in range(64)],.00048,10,True)
    angles=[.28+i*(math.pi-.56)/9 for i in range(10)]
    pave('Créole pavée',[(0,-r+r*math.cos(t),.0024*math.sin(t)+.00038) for t in angles],[(0,math.cos(t)*.55,math.sin(t)) for t in angles],.00037)
    tube('Anneau de liaison',[(.00065*math.cos(TAU*i/24),-.0076+.0008*math.sin(TAU*i/24),.0004) for i in range(24)],.00023,8,True)
    outline=[(0,1),(-.28,.59),(-.56,.16),(-.78,-.28),(-.80,-.60),(-.62,-.87),(-.32,-1),(0,-1.04),(.32,-1),(.62,-.87),(.80,-.60),(.78,-.28),(.56,.16),(.28,.59)]
    cx,cy,cz=0,-.0124,.0008; w,h=.0040,.0044
    stone('Cristal poire à facettes',outline,(cx,cy,cz),w,h,.0020)
    tube('Corbeille de la goutte',[(x*w,cy+y*h,cz-.0003) for x,y in outline],.00025,8,True)
    # Trois griffes visibles et panier arrière ajouré.
    for i in [0,5,9]:
        x,y=outline[i]; tube(f'Griffe {i}',[(x*w*.6,cy+y*h*.65,cz-.0012),(x*w,cy+y*h,cz-.0001),(x*w*.94,cy+y*h*.94,cz+.0005)],.00023,8)
    tube('Panier arrière',[(0,cy+.0035,cz-.0004),(0,cy,cz-.0018),(0,cy-.0039,cz-.0004)],.00021,8)

def crossover():
    # Deux rubans bombés : profils décalés pour éviter leur auto-intersection.
    for band in range(2):
        vertices=[]; faces=[]; centres=[]; normals=[]
        ry=.0061+band*.00075; rz=.0041+band*.00075
        def point(t): return Vector(((-1 if band else 1)*.0023*math.cos(t),-.0071+ry*math.cos(t),rz*math.sin(t)))
        for i in range(80):
            t=TAU*i/80; c=point(t); tangent=(point(t+.001)-point(t-.001)).normalized()
            u=Vector((1,0,0)); u=(u-tangent*u.dot(tangent)).normalized(); n=u.cross(tangent).normalized()
            if n.dot(Vector((0,math.cos(t),math.sin(t))))<0: n=-n
            # Ellipse aplatie : une bande, pas un fil rond.
            for j in range(12): vertices.append(c+u*(.00085*math.cos(TAU*j/12))+n*(.00032*math.sin(TAU*j/12)))
        for i in range(80):
            for j in range(12): faces.append((i*12+j,i*12+(j+1)%12,((i+1)%80)*12+(j+1)%12,((i+1)%80)*12+j))
        mesh('Ruban pavé' if band else 'Ruban poli',vertices,faces,smooth=True)
        if band:
            for i in range(23):
                t=.19+(math.pi-.38)*i/22; n=Vector((0,math.cos(t),math.sin(t))).normalized()
                centres.append(point(t)+n*.00035); normals.append(n)
            pave('Pavage croisé',centres,normals,.00054)
            # Deux liserés gardent le pavage distinct du ruban poli.
            for side in [-1,1]: tube('Liseré',[(point(.12+(math.pi-.24)*i/48)+Vector((side*.00072,0,0))+Vector((0,math.cos(.12+(math.pi-.24)*i/48),math.sin(.12+(math.pi-.24)*i/48)))*.00018) for i in range(49)],.00012,6)
    tube('Pont supérieur',[(-.0023,-.00025,0),(0,0,0),(.0023,-.001,0)],.00032,8)
    tube('Charnière inférieure',[(-.0024,-.0133,0),(.0024,-.0133,0)],.0004,10)

def export(part,pivot,roles=('metal','crystal')):
    out={'position':[],'normal':[],'uv':[],'index':[],'groups':[],'roles':[]}
    for role in roles:
        start=len(out['index'])
        for obj in sorted(bpy.data.objects,key=lambda o:o.name):
            if obj.type!='MESH' or obj.get('part')!=part or obj.get('role')!=role: continue
            g=obj.data; g.calc_loop_triangles(); remap={}
            for triangle in g.loop_triangles:
                for li in triangle.loops:
                    vi=g.loops[li].vertex_index; normal=tuple(round(v,6) for v in web(g.corner_normals[li].vector))
                    key=(vi,normal)
                    if key not in remap:
                        remap[key]=len(out['position'])//3
                        p=web(obj.matrix_world@g.vertices[vi].co)
                        if part=='pendant': p=[a-b for a,b in zip(p,pivot)]
                        out['position'] += [round(v,9) for v in p]; out['normal'] += list(normal); out['uv'] += [0,0]
                    out['index'].append(remap[key])
        if len(out['index'])>start:
            out['groups'].append({'start':start,'count':len(out['index'])-start,'materialIndex':len(out['roles'])}); out['roles'].append(role)
    return out

def setup_materials():
    result={}
    for name in ['metal','crystal']:
        m=bpy.data.materials.new(name); m.use_nodes=True
        bsdf=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
        bsdf.inputs['Base Color'].default_value=(.76,.79,.85,1) if name=='metal' else (.92,.96,1,1)
        bsdf.inputs['Metallic'].default_value=1 if name=='metal' else 0
        bsdf.inputs['Roughness'].default_value=.18 if name=='metal' else .065
        bsdf.inputs['IOR'].default_value=1.75 if name=='crystal' else 1.5
        bsdf.inputs['Transmission Weight'].default_value=.8 if name=='crystal' else 0
        # Cristal réfractif, sans texture photo ni caustiques précalculées.
        bsdf.inputs['Coat Weight'].default_value=.8 if name=='crystal' else 0
        result[name]=m
    return result

def preview(path,centre=(0,-.009,.001),span=.029):
    scene=bpy.context.scene; scene.render.engine='CYCLES'; scene.cycles.samples=48
    scene.world=bpy.data.worlds.new('Fond studio'); scene.world.color=(.22,.22,.22)
    target=Vector(xyz(centre))
    bpy.ops.object.camera_add(location=target+Vector(xyz((.026,.012,.044))))
    camera=bpy.context.object; camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.type='ORTHO'; camera.data.ortho_scale=span; camera.data.lens=65
    camera.data.clip_start=.001; scene.camera=camera
    for name,loc,power,size in [('Softbox',(-.025,.03,.04),.14,.025),('Contour',(.035,-.005,-.015),.22,.018),('Face',(.02,-.018,.04),.08,.015)]:
        bpy.ops.object.light_add(type='AREA',location=xyz(loc)); obj=bpy.context.object; obj.name=name
        obj.data.energy=power; obj.data.shape='DISK'; obj.data.size=size; obj.rotation_euler=(target-obj.location).to_track_quat('-Z','Y').to_euler()
    scene.render.resolution_x=800; scene.render.resolution_y=1000; scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'; scene.render.filepath=str(path)
    scene.render.film_transparent=True
    bpy.ops.render.render(write_still=True)

def main():
    for model,build in [('atelier-pear',pear),('atelier-crossover',crossover)]:
        bpy.ops.wm.read_factory_settings(use_empty=True); MATERIALS=setup_materials()
        pivot=[0,-.0015,.0026]; attachment(); build()
        # Les corps ont été construits autour de leur propre raccord.
        for obj in bpy.data.objects:
            if obj.type=='MESH' and obj.get('part')=='pendant': obj.location=xyz(pivot)
        bpy.context.view_layer.update()
        result={'model':model+'-v1','author':'Makeup Lab 3D','source':'Création Blender originale à partir de références photographiques',
                'referencePhoto':REFS[model],'license':'Projet — création locale, aucun mesh tiers','animated':model=='atelier-pear',
                'pivot':pivot,'attachment':export('attachment',pivot),'pendant':export('pendant',pivot)}
        path=DATA/(model+'.json'); path.write_text(json.dumps(result,separators=(',',':'))+'\n')
        bpy.ops.object.select_all(action='SELECT')
        bpy.ops.export_scene.gltf(filepath=str(OUT/(model+'.glb')),export_format='GLB',use_selection=True,export_yup=True)
        preview(PREVIEW/(model+'-blender.png'))
        bpy.context.scene['references']=REFS[model]; bpy.context.scene['web_pivot']=pivot
        bpy.ops.wm.save_as_mainfile(filepath=str(OUT/(model+'.blend')))
        print('MODEL',model,'triangles',{part:len(result[part]['index'])//3 for part in ['attachment','pendant']},'sha256',hashlib.sha256(path.read_bytes()).hexdigest(),flush=True)

if __name__ == '__main__':
    main()
