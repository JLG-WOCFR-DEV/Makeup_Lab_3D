import bpy, json
from pathlib import Path
root=Path(__file__).resolve().parents[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(root/'assets-source/jewelry/grab3d-earrings/earrings.glb'))
obj=next(o for o in bpy.data.objects if o.type=='MESH'); mesh=obj.data
parent=list(range(len(mesh.vertices)))
def find(i):
 while parent[i]!=i: parent[i]=parent[parent[i]]; i=parent[i]
 return i
# Le glTF double les sommets aux coutures : fusion seulement pour repérer les composantes.
keys={}
for v in mesh.vertices:
 key=tuple(round(x,7) for x in v.co)
 if key in keys: parent[find(v.index)]=find(keys[key])
 else: keys[key]=v.index
for edge in mesh.edges: parent[find(edge.vertices[0])]=find(edge.vertices[1])
groups={}
for v in mesh.vertices: groups.setdefault(find(v.index),[]).append(v.index)
rows=[]
for k,verts in groups.items():
 p=[obj.matrix_world@mesh.vertices[i].co for i in verts]
 lo=[min(v[d] for v in p) for d in range(3)]; hi=[max(v[d] for v in p) for d in range(3)]
 rows.append({'id':k,'vertices':len(verts),'min':lo,'max':hi,'centre':[(a+b)/2 for a,b in zip(lo,hi)]})
(root/'output/jewelry-import-components.json').write_text(json.dumps(sorted(rows,key=lambda x:x['vertices'],reverse=True),indent=2))
print('Components',len(rows),'bounds',obj.dimensions[:])
