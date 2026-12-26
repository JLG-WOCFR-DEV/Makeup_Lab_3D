# « Mon visage », essai : retrouver une forme de visage d'après les repères relevés par photo-shape-collect.mjs.
# A : visage connu, curseurs tirés au hasard. B : visage écarté du calcul, approché depuis les huit autres.
# uv run --no-project --with numpy python scripts/photo-shape-fit.py <dossier> [retenue]
import json,sys,numpy as np
from concurrent.futures import ProcessPoolExecutor
S=sys.argv[1]; N=468
F=['makeup-neutral','vivian','aera','asha','aoi','lani','zuri','ada','tuya']
D={}
for f in F:
    d=json.load(open(f'{S}/{f}.json'))
    d['X']=np.array(d['rest'],float).reshape(N,3); d['B']=np.array(d['fields'],float).reshape(26,N,3)
    d['P']=np.array(d['profiles']); d['S']={(s['profile'],s['view']):(np.array(s['seen'],float).reshape(-1,3)[:N,:2]*[1,-1]+[-.5,.5], s) for s in d['shots'] if s['seen']}
    d['c']=(d['X'][1]+d['X'][168])/2; d['X']=d['X']-d['c']; D[f]=d
IDS=D[F[0]]['ids']; VIEWS=['front','left','right','up','selfie']
def rod(r):
    t=np.linalg.norm(r)+1e-12;k=r/t;K=np.array([[0,-k[2],k[1]],[k[2],0,-k[0]],[-k[1],k[0],0]])
    return np.eye(3)+np.sin(t)*K+(1-np.cos(t))*K@K
def proj(X,cam): # cam: r3, x,y, log size, log distance
    Y=X@rod(cam[:3]).T; d=np.exp(cam[6]); s=np.exp(cam[5])
    return s*(Y[:,:2])/(1-Y[:,2:]/d)+cam[3:5]
C0=np.array([0,0,0,0,0,np.log(1/40),np.log(45)]); CS=np.array([1,1,1,.3,.3,1.,.35])
def fit(X,B,obs,W,lam,sl=True,it=14):
    """obs: liste de (N,2); W: liste de poids (N,). Curseurs communs, une caméra par photo."""
    k=len(B) if sl else 0; m=len(obs); w=np.zeros(k); cams=[C0.copy() for _ in obs]
    for i,o in enumerate(obs): # départ de profil : essaie trois lacets
        best=None
        for yaw in(-.5,0,.5):
            c=C0.copy();c[1]=yaw
            for _ in range(8):
                r=(proj(X,c)-o); J=np.stack([(proj(X,c+e)-proj(X,c-e))/2e-4 for e in np.eye(7)*1e-4],-1)
                ww=np.repeat(W[i],2); A=J.reshape(-1,7); H=(A*ww[:,None]).T@A+np.diag(1/CS**2)
                c=c-np.linalg.solve(H,(A*ww[:,None]).T@r.ravel()+(c-C0)/CS**2)
            e=(W[i][:,None]*(proj(X,c)-o)**2).sum()
            if best is None or e<best[0]: best=(e,c)
        cams[i]=best[1]
    for _ in range(it):
        Xw=X+np.tensordot(w,B,1) if k else X
        H=np.zeros((k+7*m,)*2); g=np.zeros(k+7*m)
        if k: H[:k,:k]+=np.eye(k)*lam; g[:k]+=lam*w
        for i,(o,c) in enumerate(zip(obs,cams)):
            r=proj(Xw,c)-o; e2=(r**2).sum(1)*W[i]; rob=W[i]/(1+e2/9); ww=np.repeat(rob,2)
            Jc=np.stack([(proj(Xw,c+e)-proj(Xw,c-e))/2e-4 for e in np.eye(7)*1e-4],-1).reshape(-1,7)
            Js=np.stack([(proj(Xw+1e-3*b,c)-proj(Xw-1e-3*b,c))/2e-3 for b in B],-1).reshape(-1,k) if k else np.zeros((2*N,0))
            J=np.zeros((2*N,k+7*m)); J[:,:k]=Js; J[:,k+7*i:k+7*i+7]=Jc
            H+=(J*ww[:,None]).T@J; g+=(J*ww[:,None]).T@r.ravel()
            q=slice(k+7*i,k+7*i+7); H[q,q]+=np.diag(1/CS**2); g[q]+=(c-C0)/CS**2
        s=np.linalg.solve(H,-g); w=np.clip(w+s[:k],-1,1) if k else w
        for i in range(m): cams[i]=cams[i]+s[k+7*i:k+7*i+7]
    Xw=X+np.tensordot(w,B,1) if k else X
    e=sum((np.log1p((((proj(Xw,c)-o)**2).sum(1))*W[i]/9)).sum() for i,(o,c) in enumerate(zip(obs,cams)))
    return w,cams,e
def align(A,Bm): # similitude A->B, écart en mm (unités cm)
    a=A-A.mean(0);b=Bm-Bm.mean(0);U,s,Vt=np.linalg.svd(a.T@b);d=np.sign(np.linalg.det(U@Vt));Dg=np.diag([1,1,d])
    R=U@Dg@Vt; k=(s*[1,1,d]).sum()/(a**2).sum(); e=k*a@R-b
    return 10*np.sqrt((e**2).sum(1).mean()),k,e
def calib(train,views):
    """Écart moyen, dans le repère de la tête, entre repère lu et repère de la peinture ; bruit par vue."""
    A=np.zeros((N,3,3));y=np.zeros((N,3));keep=[]
    for f in train:
        d=D[f]
        for v in views:
            o,_=d['S'][(0,v)]; w=np.ones(N)*1e5
            _,c,_=fit(d['X'],d['B'],[o],[w],1,sl=False); c=c[0]; keep.append((f,v,o,c))
            J=np.stack([(proj(d['X']+e,c)-proj(d['X']-e,c))/2e-3 for e in np.eye(3)*1e-3],-1)
            r=o-proj(d['X'],c); A+=np.einsum('nji,njk->nik',J,J); y+=np.einsum('nji,nj->ni',J,r)
    A+=np.eye(3)*A.trace(axis1=1,axis2=2).mean()*.02
    b=np.linalg.solve(A,y[...,None])[...,0]; sd={v:np.zeros(N) for v in views}
    for f,v,o,c in keep: sd[v]+=((proj(D[f]['X']+b,c)-o)**2).sum(1)
    return b,{v:1/(sd[v]/len(train)/2+(.0012)**2) for v in views}
SETS={'1 de face':['front'],'1 selfie':['selfie'],'3 photos':['front','left','right']}
LAM=float(sys.argv[2]) if len(sys.argv)>2 else 6
def job(g):
    out=[];d=D[g];tr=[f for f in F if f!=g];b,W=calib(tr,VIEWS)
    corr=.35 # repères voisins liés : ils ne comptent pas pour autant de mesures
    for name,vs in SETS.items():
        ws=[W[v]*corr*.2 for v in vs]
        # A : visage connu, curseurs au hasard
        for p in range(1,len(d['P'])):
            w,_,_=fit(d['X']+b,d['B'],[d['S'][(p,v)][0] for v in vs],ws,LAM)
            T=d['X']+np.tensordot(d['P'][p],d['B'],1); R=d['X']+np.tensordot(w,d['B'],1)
            out.append(('A',name,g,align(d['X'],T)[0],align(R,T)[0],list(w),list(d['P'][p])))
        # B : visage inconnu, approché depuis les huit autres
        obs=[d['S'][(0,v)][0] for v in vs]; T=d['X']; rows=[]
        for f in tr:
            q=D[f]; _,_,e0=fit(q['X']+b,q['B'],obs,ws,LAM,sl=False); w,_,e1=fit(q['X']+b,q['B'],obs,ws,LAM)
            R=q['X']+np.tensordot(w,q['B'],1)
            rows.append((f,e0,e1+LAM*(w@w)/9,align(q['X'],T)[0],align(R,T)[0],R,w))
        n0=min(rows,key=lambda r:r[1]);n1=min(rows,key=lambda r:r[2])
        # plafond : curseurs réglés sur la vraie forme 3D
        def ceil(f):
            q=D[f];w=np.zeros(26)
            for _ in range(12):
                R=q['X']+np.tensordot(w,q['B'],1);_,k,e=align(R,T)
                a=R-R.mean(0);bb=T-T.mean(0);U,s,Vt=np.linalg.svd(a.T@bb);Rt=U@np.diag([1,1,np.sign(np.linalg.det(U@Vt))])@Vt
                J=np.stack([(k*(x-x.mean(0))@Rt).ravel() for x in q['B']],-1)
                w=np.clip(w-np.linalg.solve(J.T@J+np.eye(26)*.05,J.T@e.ravel()+.05*w),-1,1)
            return align(q['X']+np.tensordot(w,q['B'],1),T)[0]
        near=min(F,key=lambda f:align(n1[5],D[f]['X'])[0])
        out.append(('B',name,g,np.mean([r[3] for r in rows]),min(r[3] for r in rows),n0[0],n0[3],n1[0],n1[4],min(ceil(f) for f in tr),near==g,float(np.abs(n1[6]).max())))
    return out
if __name__=='__main__':
    with ProcessPoolExecutor(5) as ex: R=sum(ex.map(job,F),[])
    for name in SETS:
        a=[r for r in R if r[0]=='A' and r[1]==name]
        w=np.array([r[5] for r in a]);t=np.array([r[6] for r in a])
        print(f"A {name}: visage neutre à {np.mean([r[3] for r in a]):.2f} mm de la vérité -> {np.mean([r[4] for r in a]):.2f} mm après calcul ; pire {max(r[4] for r in a):.2f} ; n={len(a)}")
        c=[np.corrcoef(w[:,k],t[:,k])[0,1] for k in range(26)]
        print('   curseurs suivis (corr>.7):',sum(x>.7 for x in c),'/26 ; perdus:',[f'{IDS[k]} {c[k]:.2f}' for k in range(26) if c[k]<.5])
        b=[r for r in R if r[0]=='B' and r[1]==name]
        print(f"B {name}: base au hasard {np.mean([r[3] for r in b]):.2f} | meilleure base possible {np.mean([r[4] for r in b]):.2f} | base choisie par la photo {np.mean([r[6] for r in b]):.2f} | base+curseurs {np.mean([r[8] for r in b]):.2f} | plafond {np.mean([r[9] for r in b]):.2f} mm ; retrouvé {sum(r[10] for r in b)}/9 ; mieux que base choisie {sum(r[8]<r[6] for r in b)}/9")
        for r in b: print('   ',r[2],'%.2f %.2f'%(r[3],r[4]),r[5],'%.2f'%r[6],r[7],'%.2f'%r[8],'%.2f'%r[9],r[10],'%.2f'%r[11])
