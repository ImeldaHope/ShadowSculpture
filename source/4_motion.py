# 10 s vertical shot, 24 fps. usage: blender -b look.blend -P motion.py -- <frames|a-b> <scale> <samples> <outdir> [save.blend]
import bpy,sys,math,numpy as np
from mathutils import Vector
a=sys.argv[sys.argv.index("--")+1:]; F=240; FPS=24
sc=bpy.context.scene; sc.render.engine='CYCLES'; p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='METAL'; p.get_devices()
for d in p.devices: d.use=(d.type=='METAL')
sc.cycles.device='GPU'; sc.cycles.samples=int(a[2]); sc.cycles.use_denoising=True; sc.render.use_persistent_data=True; sc.cycles.use_animated_seed=True
O=bpy.data.objects; key,rim,room=O["key"],O["rim"],O["room"]; S1,S2=O["B"],O["A"]; cam=O["c"]
for n in("wy","wx"):
    for q in O[n].data.vertices:
        if q.co.z>1: q.co.z=18
room.data.volume_factor=0
for n in("gy","gx"): bpy.data.objects.remove(O[n])
fr=np.arange(1,F+1); t=(fr-1)/FPS
AZA=math.degrees(math.atan2(1,-.32)); AZB=math.degrees(math.atan2(-.32,1)); MID=45
# ---- light swing: damped spring, so it overshoots a little and settles exactly on each shadow
T_ON,T_B,T_2,T_END=2.05,5.80,8.35,9.80
ang=np.zeros(F); x,v=MID-12.,0.; w,z=5.4,.66; sub=40
for i in range(F):
    tg=MID-12 if t[i]<T_ON+.12 else (AZA if t[i]<T_B else AZB)
    w=5.4 if t[i]<T_B else 4.7
    for _ in range(sub): v+=(w*w*(tg-x)-2*z*w*v)/(FPS*sub); x+=v/(FPS*sub)
    if abs(tg-x)<.12 and abs(v)<1.2: x,v=tg,0.
    ang[i]=x
on1=((t>=T_ON)&(t<T_END)).astype(float); on2=((t>=T_2)&(t<T_END)).astype(float)
for on,T0 in((on1,T_ON),(on2,T_2)):   # bulb flicker on strike
    i0=int(np.argmax(t>=T0)); on[i0:i0+6]*=[1,.15,.8,.35,1,.9]
plain=(t<T_ON-.10).astype(float); live=(t<T_END).astype(float)
# ---- camera on a cylinder round the heap: azimuth, radius, height, target xyz, lens
K=[(0.0,225,10.4,2.8, 0,0,.72,53),(1.9,227,9.4,2.6, 0,0,.72,51),(3.2,251,8.8,5.9,-1.15,2.7,.55,56),(5.45,253,8.0,5.6,-1.35,3.3,.62,62),(6.95,199,8.8,5.9,2.7,-1.15,.55,56),(8.05,197,8.3,5.7,2.95,-1.2,.60,59),(9.05,225,15.6,4.3,.9,.9,.75,47),(10,225,16.1,4.3,.9,.9,.75,47)]
K=np.array(K); pad=48; tt=(np.arange(-pad,F+pad))/FPS; g=np.exp(-.5*(np.arange(-22,23)/7.5)**2); g/=g.sum()
C=np.stack([np.convolve(np.interp(tt,K[:,0],K[:,c]),g,'same')[pad:pad+F] for c in range(1,8)],1)
sc.render.resolution_x=1080; sc.render.resolution_y=1920; sc.render.resolution_percentage=round(float(a[1])*100); sc.render.fps=FPS; sc.frame_start=1; sc.frame_end=F
cam.data.sensor_fit='HORIZONTAL'; cam.data.sensor_width=36; cam.rotation_mode='QUATERNION'
bk=bpy.data.materials["blk"]
def ring(n,r):   # round hole, sits behind the lamp and turns with it
    m=128; vs=[];f=[]
    for i in range(m):
        q=2*math.pi*i/m
        for R in(r,30): vs.append((-14.9,R*math.cos(q),R*math.sin(q)))
    for i in range(m): j=(i+1)%m; f.append((2*i,2*i+1,2*j+1,2*j))
    me=bpy.data.meshes.new(n); me.from_pydata(vs,[],f); me.materials.append(bk); o=bpy.data.objects.new(n,me); sc.collection.objects.link(o); o.visible_camera=o.visible_diffuse=o.visible_glossy=False; o.location=(-.05,-.05,.85); return o
R1,R2=ring("ring1",2.32),ring("ring2",2.32)
for o in(S1,S2,R1,R2): o.hide_render=False
def aim(o,az,f): d=Vector((math.cos(math.radians(az)),math.sin(math.radians(az)),0)); o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('-Z','Y'); o.keyframe_insert('rotation_quaternion',frame=f)
aim(S2,AZA,1); R2.rotation_euler=(0,0,math.radians(AZA))
bg=sc.world.node_tree.nodes["Background"]; den=next(n for n in bpy.data.materials["air"].node_tree.nodes if n.type=='VOLUME_SCATTER').inputs['Density']
ca,cb=np.array((1,.64,.29)),np.array((1,.46,.22)); pq=None
for i,f in enumerate(fr):
    f=int(f); az,r,h,X,Y,Z,L=C[i]; q=math.radians(az); loc=Vector((r*math.cos(q),r*math.sin(q),h)); cam.location=loc; rq=(Vector((X,Y,Z))-loc).to_track_quat('-Z','Y')
    if pq and pq.dot(rq)<0: rq.negate()
    pq=rq; cam.rotation_quaternion=rq; cam.data.lens=L; cam.keyframe_insert('location',frame=f); cam.keyframe_insert('rotation_quaternion',frame=f); cam.data.keyframe_insert('lens',frame=f)
    aim(S1,ang[i],f); R1.rotation_euler=(0,0,math.radians(ang[i])); R1.keyframe_insert('rotation_euler',frame=f)
    k=float(np.clip((ang[i]-AZB)/(AZA-AZB),0,1)); S1.data.color=tuple(ca*k+cb*(1-k)); S1.data.keyframe_insert('color',frame=f)
    S1.data.energy=14*on1[i]; S2.data.energy=14*on2[i]; S1.data.keyframe_insert('energy',frame=f); S2.data.keyframe_insert('energy',frame=f)
    R2.hide_render=not on2[i]>0; R2.keyframe_insert('hide_render',frame=f)
    P=plain[i]; lv=live[i]
    for o,day,night in((key,620,300),(rim,380,300),(room,1250,75)): o.data.energy=lv*(day*P+night*(1-P)); o.data.keyframe_insert('energy',frame=f)
    bg.inputs[1].default_value=lv*(.09*P+.02*(1-P)); bg.inputs[1].keyframe_insert('default_value',frame=f); den.default_value=.003*P+.013*(1-P); den.keyframe_insert('default_value',frame=f)
print("SETTLE A",t[np.flatnonzero(np.abs(ang-AZA)<.01)[[0,-1]]],"B",t[np.flatnonzero(np.abs(ang-AZB)<.01)[[0,-1]]],"overshoot",round(ang.max()-AZA,1),round(AZB-ang.min(),1))
if len(a)>4: bpy.ops.wm.save_as_mainfile(filepath=a[4])
if a[0]!='none':
    L=range(int(a[0].split('-')[0]),int(a[0].split('-')[1])+1) if '-' in a[0] else [int(q) for q in a[0].split(',')]
    import os,time
    sc.cycles.denoising_use_gpu=os.environ.get('DGPU','1')=='1'; sc.render.use_motion_blur=os.environ.get('MB','1')=='1'; sc.render.motion_blur_shutter=.35
    for f in L:   # skips finished frames, so a stopped render can resume
        out=f"{a[3]}/{f:04d}.png"
        if os.path.exists(out): continue
        t0=time.time(); sc.frame_set(f); sc.render.filepath=f"{a[3]}/tmp_{f:04d}.png"; bpy.ops.render.render(write_still=True); os.replace(f"{a[3]}/tmp_{f:04d}.png",out); print("FRAME",f,round(time.time()-t0,1),flush=True)
