"""Ajustement 2D local borné des champs v3 à la référence fournie.
Une erreur de projection n'est pas un score de ressemblance ni une mesure 3D.
Python avec numpy (fourni par Blender), sans réseau.
"""
from pathlib import Path
import json
import numpy as np

root=Path(__file__).resolve().parents[1]
folder=root/'output/sydney-reference'
basis=json.loads((folder/'fit-basis.json').read_text())
reference=json.loads((folder/'reference-landmarks.json').read_text())
ids=basis['ids']; controls=basis['controls']
landmarks=np.array([[p['x'],1-p['y']] for p in reference['landmarks']])
target=landmarks[ids].copy()
# Fermer virtuellement la fente labiale de l'expression sans épaissir les lèvres.
opening=landmarks[13,1]-landmarks[14,1]
for id in [321,314,17,84,91]: target[ids.index(id),1]+=max(0,opening)*.7
weights=np.ones(len(ids))
weights[:36]=.7
# Le front et la tempe sous les cheveux ne sont pas une mesure de peau visible.
weights[:12]=.25
for id in [263,249,390,373,374,380,381,382,362,398,384,385,386,387,388,466]:weights[ids.index(id)]=.6

def rotation(v):
 x,y,z=v;cx,sx=np.cos(x),np.sin(x);cy,sy=np.cos(y),np.sin(y);cz,sz=np.cos(z),np.sin(z)
 return np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])

results=[]
for record in basis['records']:
 points=np.array(record['points']); centre=points.mean(0); points-=centre
 fields=np.array(record['fields'])
 params=np.zeros(32)
 params[29]=np.log(np.ptp(target[:,1])/np.ptp(points[:,1]));params[30:]=target.mean(0)
 def projected(p):return ((points+np.einsum('k,kij->ij',p[:26],fields))@rotation(p[26:29]).T)[:,:2]*np.exp(p[29])+p[30:]
 def residual(p,fit=True):
  # Garder le crâne et la profondeur proches du neutre, la photo ne suffit pas à les contraindre.
  penalty=np.full(26,.002);penalty[[controls.index(k) for k in ['headDepth','headHeight','headWidth','eyeProjection','chinProjection']]]=.006
  return np.r_[((projected(p)-target)*weights[:,None]).ravel(),p[:26]*penalty] if fit else ((projected(p)-target)*weights[:,None]).ravel()
 def optimise(p,shape):
  damping=.00001;active=list(range(32)) if shape else list(range(26,32))
  for _ in range(120):
   r=residual(p);jac=np.column_stack([(residual(p+np.eye(32)[i]*1e-4)-r)/1e-4 for i in active]);
   step=np.linalg.solve(jac.T@jac+np.eye(len(active))*damping,-jac.T@r)
   q=p.copy();q[active]+=step;q[:26]=np.clip(q[:26],-.95,.95);q[26:29]=np.clip(q[26:29],-.8,.8)
   if np.sum(residual(q)**2)<np.sum(r*r):
    p=q;damping=max(1e-8,damping*.5)
    if np.max(np.abs(step))<1e-6:break
   else:damping=min(1,damping*5)
  return p
 params=optimise(params,False);before=np.sqrt(np.mean(residual(params,False)**2));params=optimise(params,True)
 after=np.sqrt(np.mean(residual(params,False)**2))
 result={'base':record['id'],'parameters':dict(zip(controls,np.round(params[:26],3).tolist())),'camera':params[26:].tolist(),'centre':centre.tolist(),'weightedRmsBefore':float(before),'weightedRmsAfter':float(after),'projected':projected(params).tolist(),'target':target.tolist(),'ids':ids}
 results.append(result);print(record['id'],round(before*reference['width'],2),round(after*reference['width'],2),'px')
(folder/'fit-results.json').write_text(json.dumps(results,indent=2)+'\n')
