# Adaptation géométrique du GLB CC0 de Grab3D, sans exécution de code téléchargé.
import bpy,json,hashlib
from pathlib import Path
from mathutils import Vector
root=Path(__file__).resolve().parents[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
source=root/'assets-source/jewelry/grab3d-earrings/earrings.glb'
assert hashlib.sha256(source.read_bytes()).hexdigest() == 'b20752ba111402ecbf59e48c18e7d554ab06d6d66b2d240a54c897e3c093c349', 'GLB source différent : requalifier les composantes avant export'
bpy.ops.import_scene.gltf(filepath=str(source))
obj=next(o for o in bpy.data.objects if o.type=='MESH'); mesh=obj.data
parent=list(range(len(mesh.vertices)))
def find(i):
 while parent[i]!=i: parent[i]=parent[parent[i]]; i=parent[i]
 return i
keys={}
for v in mesh.vertices:
 key=tuple(round(x,7) for x in v.co)
 if key in keys: parent[find(v.index)]=find(keys[key])
 else: keys[key]=v.index
for edge in mesh.edges: parent[find(edge.vertices[0])]=find(edge.vertices[1])
groups={}
for v in mesh.vertices: groups.setdefault(find(v.index),[]).append(v.index)
def centre(k):
 pts=[obj.matrix_world@mesh.vertices[i].co for i in groups[k]]
 return Vector([(min(p[d] for p in pts)+max(p[d] for p in pts))/2 for d in range(3)])
# Identifiants de composantes qualifiés sur le hash conservé ci-dessous.
pearl,ring=centre(2295),centre(2887)
right=Vector((1,0,0)); up=(pearl-ring).normalized(); front=right.cross(up).normalized()
anchor=pearl-front*.002; pivotSource=ring-up*.0013
convert=lambda p: [round((p-anchor).dot(axis),9) for axis in (right,up,front)]
pivot=convert(pivotSource)
selected={k for k,vs in groups.items() if max((obj.matrix_world@mesh.vertices[i].co).x for i in vs)<-.004}
fixed={2295,2887,2757,2270}
assert fixed<=selected and 3350 in selected and 10716 in selected
mesh.calc_loop_triangles()
def export(ids,suspended):
 out={'position':[],'normal':[],'uv':[],'index':[],'groups':[],'roles':[]}; total=0
 for role in ['metal','pearl','gem']:
  triangles=[t for t in mesh.loop_triangles if find(t.vertices[0]) in ids and ('pearl' if find(t.vertices[0])==2295 else 'gem' if find(t.vertices[0])==10716 else 'metal')==role]
  if not triangles: continue
  start=total; remap={}
  for t in triangles:
   for li in t.loops:
    loop=mesh.loops[li]; v=mesh.vertices[loop.vertex_index]; key=(loop.vertex_index,tuple(round(x,6) for x in mesh.corner_normals[li].vector),tuple(mesh.uv_layers.active.data[li].uv))
    if key not in remap:
     remap[key]=len(out['position'])//3; p=convert(obj.matrix_world@v.co)
     if suspended: p=[round(a-b,9) for a,b in zip(p,pivot)]
     normal=obj.matrix_world.to_3x3().inverted().transposed()@mesh.corner_normals[li].vector
     out['position']+=p; out['normal']+=[round(normal.dot(axis),6) for axis in (right,up,front)]; out['uv'] += [round(x,6) for x in mesh.uv_layers.active.data[li].uv]
    out['index'].append(remap[key]); total+=1
  out['groups'].append({'start':start,'count':total-start,'materialIndex':len(out['roles'])}); out['roles'].append(role)
 return out
result={'model':'grab3d-drop-earrings-v1','source':'https://grab3d.com/models/props/earrings/','author':'Grab3D','license':'CC0-1.0','sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'pivot':pivot,'attachment':export(fixed,False),'pendant':export(selected-fixed,True)}
out=root/'apps/web-studio/src/data'; out.mkdir(exist_ok=True)
(out/'grab3d-earrings.json').write_text(json.dumps(result,separators=(',',':'))+'\n')
print('Triangles', {key:len(result[key]['index'])//3 for key in ['attachment','pendant']},'pivot',pivot,'selected components',len(selected))
