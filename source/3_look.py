import bpy,sys,math
from mathutils import Vector
a=sys.argv[sys.argv.index("--")+1:]; jobs=a[0].split(","); q=float(a[1]); spp=int(a[2]); D=a[3]
sc=bpy.context.scene; sc.render.engine='CYCLES'; p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='METAL'; p.get_devices()
for d in p.devices: d.use=(d.type=='METAL')
cy=sc.cycles; cy.device='GPU'; cy.samples=spp; cy.use_denoising=True; sc.render.use_persistent_data=True; cy.max_bounces=6; cy.diffuse_bounces=3; cy.glossy_bounces=3; cy.volume_bounces=0; cy.sample_clamp_indirect=4
sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Punchy'
class N:   # small node helper
    def __init__(s,m): s.m=m; m.use_nodes=True; s.t=m.node_tree; s.t.nodes.clear(); s.o=s.n('OutputMaterial'); s.g=s.n('NewGeometry')
    def n(s,k,**kw):
        x=s.t.nodes.new('ShaderNode'+k)
        for a,b in kw.items(): setattr(x,a,b)
        return x
    def put(s,sock,v):
        if hasattr(v,'is_output'): s.t.links.new(v,sock)
        else: sock.default_value=v
    def noise(s,sc,det=6,rough=.6,vec=None,dist=0):
        x=s.n('TexNoise'); s.put(x.inputs['Vector'],vec or s.g.outputs['Position']); x.inputs['Scale'].default_value=sc; x.inputs['Detail'].default_value=det; x.inputs['Roughness'].default_value=rough; x.inputs['Distortion'].default_value=dist; return x.outputs[0]
    def rng(s,v,a,b,c=0,d=1):
        x=s.n('MapRange'); 
        for i,k in enumerate((v,a,b,c,d)): s.put(x.inputs[i],k)
        return x.outputs[0]
    def math(s,op,a,b=0):
        x=s.n('Math',operation=op); s.put(x.inputs[0],a); s.put(x.inputs[1],b); return x.outputs[0]
    def mix(s,f,a,b,bl='MIX'):
        x=s.n('Mix',data_type='RGBA',blend_type=bl); s.put(x.inputs[0],f); s.put(x.inputs[6],a if hasattr(a,'is_output') else (*a,1)); s.put(x.inputs[7],b if hasattr(b,'is_output') else (*b,1)); return x.outputs[2]
    def fm(s,f,a,b):
        x=s.n('Mix'); s.put(x.inputs[0],f); s.put(x.inputs[2],a); s.put(x.inputs[3],b); return x.outputs[0]
    def bump(s,h,st,dist,nrm=None):
        x=s.n('Bump'); s.put(x.inputs['Height'],h); x.inputs['Strength'].default_value=st; x.inputs['Distance'].default_value=dist
        if nrm: s.put(x.inputs['Normal'],nrm)
        return x.outputs[0]
    def out(s,col,met,ro,nrm,coat=0):
        b=s.n('BsdfPrincipled'); s.put(b.inputs['Base Color'],col); s.put(b.inputs['Metallic'],met); s.put(b.inputs['Roughness'],ro); s.put(b.inputs['Normal'],nrm); s.put(b.inputs['Coat Weight'],coat); s.t.links.new(b.outputs[0],s.o.inputs['Surface'])
def scrap(name,base,met,ro,chip,edge=1.0,coat=0):   # chip: 0 clean .. 1 all rust
    m=bpy.data.materials[name]; k=N(m); isl=k.g.outputs['Random Per Island']
    off=k.n('VectorMath',operation='ADD'); k.put(off.inputs[0],k.g.outputs['Position']); k.put(off.inputs[1],k.n('CombineXYZ').outputs[0]); c=off.inputs[1].links[0].from_node; k.put(c.inputs[0],k.math('MULTIPLY',isl,37)); P=off.outputs[0]
    n1=k.noise(26,9,.68,P); th=.70-.40*chip; ch=k.rng(n1,th,th+.025)
    n2=k.noise(60,6,.7,P); rust=k.mix(k.rng(n2,.38,.62),(.085,.026,.012),(.36,.115,.028)); rust=k.mix(k.rng(k.noise(9,4,.5,P),.55,.7,0,.5),rust,(.45,.19,.06))
    bv=k.n('Bevel',samples=4); bv.inputs['Radius'].default_value=.0035; dt=k.n('VectorMath',operation='DOT_PRODUCT'); k.put(dt.inputs[0],bv.outputs[0]); k.put(dt.inputs[1],k.g.outputs['Normal'])
    ed=k.math('MULTIPLY',k.rng(dt.outputs['Value'],.985,.88),k.rng(n2,.40,.56,0,edge))
    v=k.n('HueSaturation'); k.put(v.inputs['Color'],(*base,1)); k.put(v.inputs['Value'],k.rng(isl,0,1,.62,1.2)); k.put(v.inputs['Hue'],k.rng(k.math('FRACT',k.math('MULTIPLY',isl,7.3)),0,1,.485,.515))
    body=k.mix(k.rng(k.noise(7,5,.6,P),.45,.75,0,.55),v.outputs[0],(.10,.07,.045))   # grime
    col=k.mix(ch,body,rust); col=k.mix(ed,col,(.60,.56,.50))
    k.out(col,k.fm(ed,k.fm(ch,met,.15),.95),k.fm(ed,k.fm(ch,k.rng(n2,.3,.7,ro-.08,ro+.14),.88),.34),k.bump(k.math('SUBTRACT',k.math('MULTIPLY',n2,.35),ch),.55,.0022,bv.outputs[0]),coat)
scrap("steel",(.50,.51,.53),1,.30,.30); scrap("dark",(.055,.055,.06),.9,.42,.35); scrap("brass",(.80,.52,.18),1,.27,.12)
scrap("rust",(.30,.11,.035),.2,.8,.95,.35); scrap("rust2",(.16,.06,.03),.2,.85,.9,.35)
scrap("red",(.70,.025,.02),0,.30,.42,1,.5); scrap("yellow",(.92,.46,.015),0,.30,.40,1,.5); scrap("teal",(.01,.36,.38),0,.30,.40,1,.5); scrap("green",(.02,.30,.07),0,.32,.42,1,.4); scrap("cream",(.80,.70,.50),0,.36,.42,1,.3)
def newmat(n): return bpy.data.materials.new(n)
def plaster():
    m=newmat("plaster"); k=N(m); P=k.g.outputs['Position']; big=k.noise(.55,5,.55); mid=k.noise(2.6,8,.62,None,.6); fine=k.noise(45,5,.6)
    col=k.mix(k.rng(big,.35,.68),(.80,.52,.29),(.62,.36,.18)); col=k.mix(k.rng(mid,.48,.72,0,.45),col,(.86,.64,.42))
    st=k.n('Mapping'); k.put(st.inputs['Vector'],P); st.inputs['Scale'].default_value=(2.2,2.2,.18); col=k.mix(k.rng(k.noise(1.1,6,.6,st.outputs[0]),.55,.80,0,.45),col,(.34,.19,.10))
    sep=k.n('SeparateXYZ'); k.put(sep.inputs[0],P); col=k.mix(k.math('MULTIPLY',k.rng(sep.outputs[2],.38,0),k.rng(mid,.35,.65,.25,.75)),col,(.24,.12,.07))
    w=k.n('VectorMath',operation='ADD'); k.put(w.inputs[0],P); nn=k.n('TexNoise'); nn.inputs['Scale'].default_value=2.2; k.put(nn.inputs['Vector'],P); k.put(w.inputs[1],nn.outputs[1]); vo=k.n('TexVoronoi',feature='DISTANCE_TO_EDGE'); vo.inputs['Scale'].default_value=.62; k.put(vo.inputs['Vector'],w.outputs[0])
    cr=k.math('MULTIPLY',k.rng(vo.outputs['Distance'],.0065,.001),k.rng(k.noise(.7,2),.50,.60)); col=k.mix(k.math('MULTIPLY',cr,.7),col,(.14,.07,.04))
    h=k.math('ADD',k.math('ADD',k.math('MULTIPLY',mid,1.0),k.math('MULTIPLY',fine,.10)),k.math('MULTIPLY',cr,-.5)); k.out(col,0,k.rng(mid,.3,.7,.95,.8),k.bump(h,.5,.03)); return m
def floor():   # red oxide cement, worn and dusty
    m=newmat("floor"); k=N(m); big=k.noise(.8,6,.6); mid=k.noise(5,8,.65); col=k.mix(k.rng(mid,.35,.7),(.23,.042,.026),(.33,.075,.042)); du=k.math('MULTIPLY',k.rng(big,.42,.68),k.rng(mid,.3,.65)); col=k.mix(k.math('MULTIPLY',du,.65),col,(.40,.25,.16))
    k.out(col,0,k.fm(du,.27,.72),k.bump(mid,.18,.012)); return m
WX=WY=5.0; T=.32; wall=plaster(); fl=floor()
def plane(n,vs,m):
    me=bpy.data.meshes.new(n); me.from_pydata(vs,[],[tuple(range(len(vs)))]); me.materials.append(m); o=bpy.data.objects.new(n,me); sc.collection.objects.link(o); return o
plane("wy",[(-14,WY,0),(WX,WY,0),(WX,WY,8),(-14,WY,8)],wall).visible_shadow=False; plane("wx",[(WX,WY,0),(WX,-14,0),(WX,-14,8),(WX,WY,8)],wall).visible_shadow=False; plane("fl",[(-14,-14,0),(WX,-14,0),(WX,WY,0),(-14,WY,0)],fl)
def link(n,l): o=bpy.data.objects.new(n,l); sc.collection.objects.link(o); return o
def sun(n,d,e,c): l=bpy.data.lights.new(n,'SUN'); l.energy=e; l.angle=math.radians(.25); l.color=c; o=link(n,l); o.rotation_euler=Vector(d).to_track_quat('-Z','Y').to_euler(); return o
sA=sun("A",(-T,1,0),14,(1,.64,.29)); sB=sun("B",(1,-T,0),14,(1,.46,.22))
bk=newmat("blk"); kb=N(bk); kb.out((0,0,0,1),0,1,kb.g.outputs['Normal'])
def gobo(ax,cx,cz,r):
    n=96; v=[];f=[]
    for i in range(n):
        t=2*math.pi*i/n
        for R in(r,30): u,w=cx+R*math.cos(t),cz+R*math.sin(t); v.append((u,-14.2,w) if ax=='y' else (-14.2,u,w))
    for i in range(n): j=(i+1)%n; f.append((2*i,2*i+1,2*j+1,2*j))
    me=bpy.data.meshes.new("g"); me.from_pydata(v,[],f); me.materials.append(bk); o=link("g"+ax,me); o.visible_camera=o.visible_diffuse=o.visible_glossy=False; return o
gA=gobo('y',-.1+T*14.2,.85,2.4); gB=gobo('x',.02+T*14.2,.85,2.3)
def area(n,loc,tgt,size,c,only=True):
    l=bpy.data.lights.new(n,'AREA'); l.shape='DISK'; l.size=size; l.color=c; o=link(n,l); o.location=loc; o.rotation_euler=(Vector(tgt)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    if only: o.light_linking.receiver_collection=bpy.data.collections["scrap"]
    return o
key=area("key",(-5.5,-2.0,4.5),(0,0,.7),1.6,(1,.83,.62)); rim=area("rim",(3.2,3.4,4.2),(0,0,.6),2.2,(.45,.68,1)); room=area("room",(-4.2,-3.4,6.5),(1,1,.3),3.5,(1,.80,.58),False)
w=bpy.data.worlds.new("w"); sc.world=w; w.use_nodes=True; bg=w.node_tree.nodes["Background"]; bg.inputs[0].default_value=(.40,.42,.55,1)
# dusty air
vm=newmat("air"); t=vm.node_tree if vm.use_nodes else None; vm.use_nodes=True; t=vm.node_tree; t.nodes.clear(); vo=t.nodes.new('ShaderNodeVolumeScatter'); vo.inputs['Color'].default_value=(1,.88,.72,1); vo.inputs['Anisotropy'].default_value=-.15; t.links.new(vo.outputs[0],t.nodes.new('ShaderNodeOutputMaterial').inputs['Volume'])
me=bpy.data.meshes.new("air"); X=[-13.9,4.99];Z=[.001,7.9]; me.from_pydata([(x,y,z) for z in Z for y in X for x in X],[],[(0,2,3,1),(4,5,7,6),(0,1,5,4),(1,3,7,5),(3,2,6,7),(2,0,4,6)]); me.materials.append(vm); air=link("air",me)
cam=bpy.data.cameras.new("c"); co=link("c",cam); sc.camera=co
J={ # cam, target, lens, res, A, B, key, rim, room, world, air density
"junk":((-5.2,-5.2,2.0),(-.05,-.05,.74),41,(1600,1000),0,0,620,380,1250,.09,.003),
"matatu":((-6.7,-4.1,2.7),(-1.75,.9,1.0),28.5,(1600,1000),1,0,330,330,75,.02,.017),
"both":((-7.6,-7.6,3.3),(.6,.6,1.0),33,(1600,900),1,1,360,330,75,.02,.014),
"close":((-3.0,-3.0,1.3),(-.35,-.35,.62),60,(1600,1000),0,0,620,380,1250,.09,.003)}
for j in jobs:
    c,tg,L,(rw,rh),A,Bk,K,Ri,Ro,W,dn=J[j]; co.location=c; co.rotation_euler=(Vector(tg)-Vector(c)).to_track_quat('-Z','Y').to_euler(); cam.lens=L
    sA.hide_render=gA.hide_render=not A; sB.hide_render=gB.hide_render=not Bk; key.data.energy=K; rim.data.energy=Ri; room.data.energy=Ro; bg.inputs[1].default_value=W; vo.inputs['Density'].default_value=dn
    sc.render.resolution_x=rw; sc.render.resolution_y=rh; sc.render.resolution_percentage=int(q*100); sc.render.filepath=f"{D}/{j}.png"; bpy.ops.render.render(write_still=True)
if len(a)>4: bpy.ops.wm.save_as_mainfile(filepath=a[4])
