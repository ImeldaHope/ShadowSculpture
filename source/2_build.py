import bpy,bmesh,numpy as np,math,time,random
from mathutils import Matrix,Euler,Vector
import os; D=os.path.dirname(os.path.abspath(__file__))+"/"
rng=np.random.default_rng(7); random.seed(7)
z=np.load(D+"masks.npz"); M,G=z["M"],z["G"]; PX=float(z["px"]); X0=float(z["mx0"]); Y0=float(z["gx0"]); H,WX=M.shape; WY=G.shape[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
TA=TB=.32; DET=1-TA*TB   # light slant: u=x+TA*y (wall A), v=y+TB*x (wall B)
def xy(u,v): return (u-TA*v)/DET,(v-TB*u)/DET
def dil(A):
    B=A.copy(); B[1:]|=A[:-1]; B[:-1]|=A[1:]; B[:,1:]|=A[:,:-1]; B[:,:-1]|=A[:,1:]; return B
Md,Gd=dil(M),dil(G)
# ---- scrap library (unit size about 1)
def mk(name,fn,bev=0):
    bm=bmesh.new(); fn(bm)
    if bev: bmesh.ops.bevel(bm,geom=bm.edges[:],offset=bev,segments=1,affect='EDGES')
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return me
def box(sx,sy,sz): return lambda bm:bmesh.ops.create_cube(bm,size=1,matrix=Matrix.Diagonal((sx,sy,sz,1)))
def cyl(r,h,n=20,r2=None): return lambda bm:bmesh.ops.create_cone(bm,cap_ends=True,segments=n,radius1=r,radius2=r if r2 is None else r2,depth=h)
def ring(outline_o,outline_i,h):
    def f(bm):
        n=len(outline_o); v=[[bm.verts.new((p[0],p[1],s*h/2)) for p in o] for o in(outline_o,outline_i) for s in(-1,1)]
        for i in range(n):
            j=(i+1)%n; ob,ot,ib,it=[(q[i],q[j]) for q in v]
            bm.faces.new((ob[0],ob[1],ot[1],ot[0])); bm.faces.new((ib[1],ib[0],it[0],it[1])); bm.faces.new((ot[0],ot[1],it[1],it[0])); bm.faces.new((ob[1],ob[0],ib[0],ib[1]))
    return f
def circ(r,n): return [(r*math.cos(2*math.pi*i/n),r*math.sin(2*math.pi*i/n)) for i in range(n)]
def gear(t,h,ri):
    n=t*4; o=[((.5 if (i%4) in(1,2) else .40)*math.cos(2*math.pi*i/n),(.5 if (i%4) in(1,2) else .40)*math.sin(2*math.pi*i/n)) for i in range(n)]
    return ring(o,circ(ri,n),h)
def tube(path,r,n=8,closed=False):
    def f(bm):
        P=[Vector(p) for p in path]; rings=[]
        for i,p in enumerate(P):
            t=((P[(i+1)%len(P)]-P[i-1]) if closed or 0<i<len(P)-1 else (P[1]-P[0] if i==0 else P[-1]-P[-2])).normalized()
            a=t.orthogonal().normalized() if i==0 else (a-t*a.dot(t)).normalized(); b=t.cross(a)
            rings.append([bm.verts.new(p+r*(math.cos(2*math.pi*k/n)*a+math.sin(2*math.pi*k/n)*b)) for k in range(n)])
        for i in range(len(P) if closed else len(P)-1):
            A,B=rings[i],rings[(i+1)%len(P)]
            for k in range(n): bm.faces.new((A[k],A[(k+1)%n],B[(k+1)%n],B[k]))
        if not closed: bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    return f
def bolt(bm):
    bmesh.ops.create_cone(bm,cap_ends=True,segments=6,radius1=.2,radius2=.2,depth=.16,matrix=Matrix.Translation((0,0,.42)))
    bmesh.ops.create_cone(bm,cap_ends=True,segments=12,radius1=.1,radius2=.1,depth=.86,matrix=Matrix.Translation((0,0,-.07)))
def ibeam(bm):
    for m in(Matrix.Translation((0,0,.13))@Matrix.Diagonal((1,.26,.05,1)),Matrix.Translation((0,0,-.13))@Matrix.Diagonal((1,.26,.05,1)),Matrix.Diagonal((1,.05,.25,1))): bmesh.ops.create_cube(bm,size=1,matrix=m)
spring=[(.13*math.cos(t),.13*math.sin(t),-.5+t/(2*math.pi*6)) for t in np.linspace(0,2*math.pi*6,90)]
lib=[mk("gear12",gear(12,.14,.16)),mk("gear18",gear(18,.10,.28)),mk("nut",ring(circ(.5,6),circ(.26,6),.36)),mk("washer",ring(circ(.5,24),circ(.24,24),.08)),
 mk("bolt",bolt),mk("pipe",ring(circ(.12,16),circ(.09,16),1)),mk("rod",cyl(.035,1,8)),mk("ibeam",ibeam),mk("spring",tube(spring,.022,6)),
 mk("plate",box(1,.62,.03),.008),mk("plank",box(1,.2,.05),.01),mk("block",box(.7,.5,.45),.03),mk("can",cyl(.26,.8,24),.0),
 mk("elbow",tube([(.35*math.cos(t),.35*math.sin(t),0) for t in np.linspace(0,math.pi/2,12)],.09,12)),mk("ringthin",tube([(.45*math.cos(t),.45*math.sin(t),0) for t in np.linspace(0,2*math.pi,40,endpoint=False)],.03,8,True)),mk("cone",cyl(.3,.7,20,.08))]
def sample(me,n):
    me.calc_loop_triangles(); V=np.array([v.co[:] for v in me.vertices]); T=np.array([t.vertices[:] for t in me.loop_triangles]); a,b,c=V[T[:,0]],V[T[:,1]],V[T[:,2]]
    ar=np.linalg.norm(np.cross(b-a,c-a),axis=1); i=rng.choice(len(T),n,p=ar/ar.sum()); u,v=rng.random((2,n)); f=u+v>1; u[f]=1-u[f]; v[f]=1-v[f]
    return np.vstack([V,a[i]+u[:,None]*(b-a)[i]+v[:,None]*(c-a)[i]])
pts=[sample(m,1500) for m in lib]
# ---- materials
def mat(n,c,met,ro,rust=0):
    m=bpy.data.materials.new(n); m.use_nodes=True; t=m.node_tree; b=t.nodes["Principled BSDF"]; b.inputs["Metallic"].default_value=met; b.inputs["Roughness"].default_value=ro
    no=t.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value=22; no.inputs["Detail"].default_value=8; g=t.nodes.new("ShaderNodeNewGeometry"); t.links.new(g.outputs["Position"],no.inputs["Vector"])
    r=t.nodes.new("ShaderNodeValToRGB"); r.color_ramp.elements[0].position=.5-rust*.25; r.color_ramp.elements[1].position=.62-rust*.25; r.color_ramp.elements[0].color=(*c,1); r.color_ramp.elements[1].color=(.16,.045,.012,1) if rust else (*[k*.7 for k in c],1)
    t.links.new(no.outputs["Factor" if "Factor" in no.outputs else 0],r.inputs[0]); t.links.new(r.outputs[0],b.inputs["Base Color"]); return m
mats=[mat("steel",(.42,.43,.45),1,.32,.3),mat("rust",(.30,.10,.03),.4,.8,.8),mat("rust2",(.20,.07,.03),.4,.85,.9),mat("red",(.62,.04,.02),.1,.4,.18),mat("yellow",(.85,.42,.02),.1,.4,.18),mat("teal",(.02,.32,.33),.1,.4,.18),mat("brass",(.75,.47,.15),1,.28,.1),mat("dark",(.05,.05,.055),.8,.45,.3),mat("green",(.05,.28,.07),.1,.45,.18),mat("cream",(.7,.62,.45),0,.5,.18)]
wt=np.array([.22,.11,.07,.13,.12,.12,.09,.05,.05,.04])
col=bpy.data.collections.new("scrap"); bpy.context.scene.collection.children.link(col)
vers=[[None]*len(mats) for _ in lib]
def inst(i,k,mw):
    if vers[i][k] is None:
        me=lib[i].copy(); me.materials.append(mats[k]); vers[i][k]=me
        if lib[i].name in("pipe","can","rod","elbow","ringthin","spring","cone"): me.shade_auto_smooth(angle=.7) if hasattr(me,"shade_auto_smooth") else [setattr(p,"use_smooth",len(p.vertices)==4) for p in me.polygons]
    o=bpy.data.objects.new(lib[i].name,vers[i][k]); o.matrix_world=mw; col.objects.link(o)
# ---- stage 1: random scrap that stays inside both silhouettes
cM=np.zeros_like(M); cG=np.zeros_like(G); t0=time.time(); n=0
Gy=[np.flatnonzero(r) for r in G]; MP=np.argwhere(M)
def attempt(r,c,y,i,s,R,thr):
    global n
    p0=np.array([*xy(X0+(c+.5)*PX,Y0+(y+.5)*PX),(r+.5)*PX]); P=pts[i][:: (1 if s>.2 else 3)]@R.T*s+p0
    a=np.floor((P[:,0]+TA*P[:,1]-X0)/PX).astype(int); b=np.floor((P[:,1]+TB*P[:,0]-Y0)/PX).astype(int); h=np.floor(P[:,2]/PX).astype(int)
    if a.min()<0 or b.min()<0 or h.min()<0 or a.max()>=WX or b.max()>=WY or h.max()>=H: return
    if not Md[h,a].all() or not Gd[h,b].all(): return
    if thr and max((~cM[h,a]).mean(),(~cG[h,b]).mean())<thr: return
    cM[h,a]=True; cG[h,b]=True; inst(i,int(rng.choice(len(mats),p=wt)),Matrix.Translation(p0)@Matrix(R.tolist()).to_4x4()@Matrix.Scale(s,4)); n+=1
def rot(): return np.array(Euler(rng.uniform(0,6.283,3) if rng.random()<.65 else [rng.integers(4)*math.pi/2+rng.normal(0,.12) for _ in range(3)]).to_matrix())
while time.time()-t0<9 and n<450:
    r,c=MP[rng.integers(len(MP))]; attempt(r,c,Gy[r][rng.integers(len(Gy[r]))],int(rng.integers(len(lib))),float(rng.uniform(.18,.62))*(1-.5*(time.time()-t0)/9),rot(),0)
print("BIG",n)
def place(BUD,size,thr,small):
    t1=time.time(); L=[k for k,m in enumerate(lib) if not small or m.name in("gear12","gear18","nut","washer","bolt","plate","plank","block","pipe","can","ibeam","elbow")]
    while time.time()-t1<BUD:
        f=(time.time()-t1)/BUD; un=np.argwhere(M&~cM); ug=np.argwhere(G&~cG)
        if len(un)+len(ug)<200: break
        for _ in range(300):
            if len(un) and (rng.random()<.5 or not len(ug)):
                r,c=un[rng.integers(len(un))]
                if cM[r,c]: continue
                free=Gy[r][~cG[r][Gy[r]]]; ys=free if len(free) and rng.random()<.6 else Gy[r]; y=ys[rng.integers(len(ys))]
            elif len(ug):
                r,y=ug[rng.integers(len(ug))]
                if cG[r,y]: continue
                xs=np.flatnonzero(M[r]); fr=xs[~cM[r][xs]]; xs=fr if len(fr) and rng.random()<.6 else xs; c=xs[rng.integers(len(xs))]
            else: break
            s=float(size(f)); attempt(r,c,y,L[int(rng.integers(len(L)))],s,rot(),.18 if s>.25 else thr)
place(14,lambda f:rng.uniform(.45,1)*(.6*(1-f)**1.6+.07),.35,False)
print("STAGE1",n,"pieces cover",(cM.sum()/M.sum()).round(3),(cG.sum()/G.sum()).round(3))
# ---- stage 2: small offcuts close every remaining gap
B=[]
def grow(A,r0,r1,c,w):
    ok=A[r0:r1].all(0); a=b=c
    while b-a<w:
        m=False
        if a>0 and ok[a-1]: a-=1;m=True
        if b<len(ok)-1 and ok[b+1]: b+=1;m=True
        if not m: break
    return a,b+1
def fill(P,cP,Q,cQ,flip):
    for r,c in rng.permutation(np.argwhere(P&~cP)):
        if cP[r,c]: continue
        h=int(rng.integers(2,11)); r0=r; r1=r+1
        while r1-r0<h and r1<H and P[r1,c]: r1+=1
        while r1-r0<h and r0>0 and P[r0-1,c]: r0-=1
        while True:
            al=np.flatnonzero(Q[r0:r1].all(0))
            if len(al): break
            if r1-1>r: r1-=1
            else: r0+=1
        fr=al[~cQ[r0:r1][:,al].all(0)]; q=int(rng.choice(fr if len(fr) else al))
        a,b=grow(P,r0,r1,c,int(rng.integers(2,12))); d,e=grow(Q,r0,r1,q,int(rng.integers(1,3)) if rng.random()<.55 else int(rng.integers(12,44)))
        cP[r0:r1,a:b]=True; cQ[r0:r1,d:e]=True; B.append((d,e,a,b,r0,r1) if flip else (a,b,d,e,r0,r1))
from mathutils.bvhtree import BVHTree
def geo():
    global VV,FF,off
    VV=[];FF=[];off=0
    for o in col.objects:
        me=o.data; v=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get("co",v); mw=np.array(o.matrix_world); v=v.reshape(-1,3)@mw[:3,:3].T+mw[:3,3]; VV+=v.tolist(); FF+=[[q+off for q in p.vertices] for p in me.polygons]; off+=len(v)
geo()
def boxgeo():
    A=np.array(B,float); u0,u1,v0,v1,z0,z1=X0+A[:,0]*PX,X0+A[:,1]*PX,Y0+A[:,2]*PX,Y0+A[:,3]*PX,A[:,4]*PX,A[:,5]*PX; V=[]
    for u,v,h in((u0,v0,z0),(u1,v0,z0),(u1,v1,z0),(u0,v1,z0),(u0,v0,z1),(u1,v0,z1),(u1,v1,z1),(u0,v1,z1)): x,y=xy(u,v); V.append(np.c_[x,y,h])
    V=np.stack(V,1).reshape(-1,3); F=(np.array([[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]])[None]+np.arange(len(A))[:,None,None]*8).reshape(-1,4); return V,F
def cast():   # real light rays, one per shadow pixel
    V,F=boxgeo() if B else (np.zeros((0,3)),np.zeros((0,4),int)); t=BVHTree.FromPolygons(VV+V.tolist(),FF+(F+off).tolist()); rc=t.ray_cast
    dA=Vector((-TA,1,0)).normalized(); dB=Vector((1,-TB,0)).normalized(); hA=np.zeros_like(M); hB=np.zeros_like(G)
    for r in range(H):
        h=(r+.5)*PX
        for c in range(WX): u=X0+(c+.5)*PX; hA[r,c]=rc(Vector((u+TA*6,-6,h)),dA)[0] is not None
        for c in range(WY): v=Y0+(c+.5)*PX; hB[r,c]=rc(Vector((-6,v+TB*6,h)),dB)[0] is not None
    return hA,hB
for w_ in range(3):
    hA,hB=cast(); cM=hA&M; cG=hB&G; print("REFINE",w_,n,round(100*cM.sum()/M.sum(),1),round(100*cG.sum()/G.sum(),1)); place(8,lambda f:rng.uniform(.6,1)*(.17-.02*w_-.09*f),.25,True); geo()
for k in range(3):
    hA,hB=cast(); print("RAYCHECK",k,"filled",round(100*(hA&M).sum()/M.sum(),2),round(100*(hB&G).sum()/G.sum(),2),"spill px",int((hA&~Md).sum()),int((hB&~Gd).sum()),"offcuts",len(B),"t",round(time.time()-t0,1))
    if k==2: break
    cM=hA&M; cG=hB&G; fill(M,cM,G,cG,False); fill(G,cG,M,cM,True)
V,F=boxgeo(); me=bpy.data.meshes.new("offcuts"); me.from_pydata(V.tolist(),[],F.tolist())
for m in mats: me.materials.append(m)
me.polygons.foreach_set("material_index",np.repeat(rng.choice(len(mats),len(B),p=wt),6).astype(np.int32)); me.update()
col.objects.link(bpy.data.objects.new("offcuts",me))
bpy.ops.wm.save_as_mainfile(filepath=D+"sculpture.blend")
