# packs the sculpture for the web: 16 shared shapes + one transform per piece + the filler mesh, and flat colour maps for wall and floor
import bpy,json,struct,numpy as np,os,sys
O=sys.argv[-1]; col=bpy.data.collections["scrap"]; mats=["steel","rust","rust2","red","yellow","teal","brass","dark","green","cream"]
libs={}; blob=bytearray(); H={"mats":mats,"shapes":[]}
def put(a): 
    while len(blob)%4: blob.append(0)
    o=len(blob); blob.extend(a.tobytes()); return [o,int(a.size)]
def geo(me):
    me.calc_loop_triangles(); co=np.array([v.co[:] for v in me.vertices],np.float32); cn=np.array([n.vector[:] for n in me.corner_normals],np.float32)
    tl=np.array([t.loops[:] for t in me.loop_triangles]).reshape(-1); vi=np.array([l.vertex_index for l in me.loops]); mi=np.array([me.polygons[t.polygon_index].material_index for t in me.loop_triangles])
    P=co[vi[tl]]; Nn=cn[tl]; key=np.round(np.c_[P*1e5,Nn*127]).astype(np.int64); _,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True)
    return P[ix],np.round(Nn[ix]*127).astype(np.int8),inv.reshape(-1).astype(np.uint32),np.repeat(mi,3)[ix]
tot=0
for o in col.objects:
    if o.data.name.startswith("offcuts"): off=o; continue
    n=o.data.name.split(".")[0]; s=o.matrix_world.to_scale().x
    libs.setdefault(n+"_s" if (n in("elbow","spring","ringthin") and s<.11) else n,[]).append(o)
import math
from mathutils import Vector
def tube(path,r,n,closed=False):   # same shape as the film with fewer sides, a hair thicker so shadows stay closed
    P=[Vector(p) for p in path]; V=[];F=[]; m=len(P); a=None; r=r/math.cos(math.pi/n)**.5
    for i,p in enumerate(P):
        t=((P[(i+1)%m]-P[i-1]) if closed or 0<i<m-1 else (P[1]-P[0] if i==0 else P[-1]-P[-2])).normalized(); a=t.orthogonal().normalized() if a is None else (a-t*a.dot(t)).normalized(); b=t.cross(a)
        V+=[p+r*(math.cos(2*math.pi*k/n)*a+math.sin(2*math.pi*k/n)*b) for k in range(n)]
    for i in range(m if closed else m-1):
        for k in range(n): j=(i+1)%m; F.append((i*n+k,i*n+(k+1)%n,j*n+(k+1)%n,j*n+k))
    if not closed: F+=[tuple(range(n))[::-1],tuple(range((m-1)*n,m*n))]
    me=bpy.data.meshes.new("low"); me.from_pydata(V,[],F); [setattr(q,"use_smooth",len(q.vertices)==4) for q in me.polygons]; return me
def low(n,me):
    if n=="elbow_s": return tube([(.35*math.cos(t),.35*math.sin(t),0) for t in np.linspace(0,math.pi/2,6)],.09,6)
    if n=="spring_s": return tube([(.13*math.cos(t),.13*math.sin(t),-.5+t/(2*math.pi*6)) for t in np.linspace(0,2*math.pi*6,49)],.022,3)
    if n=="ringthin_s": return tube([(.45*math.cos(t),.45*math.sin(t),0) for t in np.linspace(0,2*math.pi,20,endpoint=False)],.03,4,True)
    return me
for n,obs in libs.items():
    P,Nn,I,_=geo(low(n,obs[0].data)); T=[];M=[]
    for o in obs: l,q,s=o.matrix_world.decompose(); T.append([*l,q.x,q.y,q.z,q.w,s.x]); M.append(mats.index(o.data.materials[0].name))
    tot+=len(I)//3*len(obs); print(f"{n:9s} tris {len(I)//3:5d} x {len(obs)}  smallest {min(t[7] for t in T):.3f}")
    H["shapes"].append({"n":n,"p":put(P.astype(np.float32)),"nr":put(np.c_[Nn,np.zeros(len(Nn),np.int8)]),"i":put(I.astype(np.uint16)),"t":put(np.array(T,np.float32)),"m":put(np.array(M,np.uint8))})
V=np.array([v.co[:] for v in off.data.vertices],np.float32).reshape(-1,8,3); nm=[m.name for m in off.data.materials]
H["fill"]={"t":put(np.concatenate([V[:,1]-V[:,0],V[:,3]-V[:,0],V[:,4]-V[:,0],V[:,0]],1).astype(np.float32)),"m":put(np.array([mats.index(nm[off.data.polygons[k*6].material_index]) for k in range(len(V))],np.uint8))}; tot+=12*len(V)
h=json.dumps(H,separators=(',',':')).encode(); h+=b' '*((4-len(h)%4)%4); import base64
raw=struct.pack("<I",len(h))+h+bytes(blob); json.dump({"data":base64.b64encode(raw).decode()},open(O+"/sculpture.json","w")); print("TRIS",tot,"bytes",len(raw))
# colour maps, same procedural plaster and floor as the film
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=4; sc.cycles.use_denoising=False; sc.view_settings.view_transform='Standard'; sc.view_settings.look='None'
for o in sc.objects: o.hide_render=o.name not in("wy","fl")
for n in("plaster","floor"):
    t=bpy.data.materials[n].node_tree; b=next(x for x in t.nodes if x.type=='BSDF_PRINCIPLED'); e=t.nodes.new('ShaderNodeEmission'); t.links.new(b.inputs['Base Color'].links[0].from_socket,e.inputs[0]); t.links.new(e.outputs[0],next(x for x in t.nodes if x.type=='OUTPUT_MATERIAL').inputs['Surface'])
c=bpy.data.cameras.new("w"); c.type='ORTHO'; co=bpy.data.objects.new("w",c); sc.collection.objects.link(co); sc.camera=co; co.animation_data_clear()
from mathutils import Vector
sc.render.image_settings.file_format='JPEG'; sc.render.image_settings.quality=82; sc.render.resolution_percentage=100
def shot(loc,d,up,sz,rx,ry,f): co.location=loc; co.rotation_mode='QUATERNION'; co.rotation_quaternion=Vector(d).to_track_quat('-Z',up); c.ortho_scale=sz; sc.render.resolution_x=rx; sc.render.resolution_y=ry; sc.render.filepath=O+"/"+f; bpy.ops.render.render(write_still=True)
O2=[o for o in sc.objects if o.name=="fl"][0]; O2.hide_render=True; shot((-3,0,4),(0,1,0),'Y',16,1536,768,"wall.jpg")
O2.hide_render=False; bpy.data.objects["wy"].hide_render=True; shot((-3,-3,5),(0,0,-1),'Y',16,1024,1024,"floor.jpg")

# Blender writes the file path into its pictures: remove it, keep the image itself
for n in("wall","floor"):
    p=O+"/"+n+".jpg"; b=open(p,"rb").read(); out=b[:2]; i=2
    while b[i+1]!=0xDA:
        k=int.from_bytes(b[i+2:i+4],"big")
        if not(0xE1<=b[i+1]<=0xEF or b[i+1]==0xFE): out+=b[i:i+2+k]
        i+=2+k
    open(p,"wb").write(out+b[i:])
