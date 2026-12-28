import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi
PX=0.005; SS=4; H=1.6
class C:
    def __init__(s,x0,x1):
        s.x0=x0; s.k=SS/PX; s.W=round((x1-x0)/PX); s.Hn=round(H/PX)
        s.im=Image.new("L",(s.W*SS,s.Hn*SS),0); s.d=ImageDraw.Draw(s.im)
    def p(s,x,z): return ((x-s.x0)*s.k,(H-z)*s.k)
    def poly(s,pts,f=255): s.d.polygon([s.p(*q) for q in pts],fill=f)
    def circ(s,x,z,r,f=255):
        a,b=s.p(x,z); r*=s.k; s.d.ellipse([a-r,b-r,a+r,b+r],fill=f)
    def ell(s,x,z,rx,rz,f=255):
        a,b=s.p(x,z); s.d.ellipse([a-rx*s.k,b-rz*s.k,a+rx*s.k,b+rz*s.k],fill=f)
    def rr(s,x0,z0,x1,z1,r,f=255):
        a,b=s.p(x0,z1); c,d=s.p(x1,z0); s.d.rounded_rectangle([a,b,c,d],r*s.k,fill=f)
    def stroke(s,pts,f=255):   # pts: (x,z,halfwidth), catmull-rom, tapered
        P=np.array(pts,float); P=np.vstack([2*P[0]-P[1],P,2*P[-1]-P[-2]])
        for i in range(1,len(P)-2):
            a,b,c,d=P[i-1:i+3]
            for t in np.linspace(0,1,60):
                q=.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3)
                s.circ(q[0],q[1],max(q[2],.004),f)
    def out(s): return np.array(s.im.resize((s.W,s.Hn),Image.BOX))[::-1]>127   # row 0 = floor
# ---- matatu, facing right
m=C(-1.95,1.75)
o=-1.45
m.poly([(o+x,z) for x,z in [(0,.24),(0,1.22),(.03,1.29),(.10,1.32),(2.28,1.32),(2.40,1.29),(2.50,1.20),(2.74,.84),(2.98,.74),(3.05,.66),(3.07,.42),(3.10,.38),(3.10,.24)]])
for wx in(.66,2.46):
    m.circ(o+wx,.215,.275,0); m.circ(o+wx,.215,.215); m.circ(o+wx,.215,.085,0); m.circ(o+wx,.215,.04)
for a,b in((.10,.50),(.57,.97),(1.04,1.44),(1.51,1.91)): m.rr(o+a,.86,o+b,1.21,.04,0)
m.poly([(o+x,z) for x,z in [(1.98,.86),(1.98,1.21),(2.36,1.21),(2.60,.86)]],0)
f=ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Black.ttf",int(.30*m.k))
m.d.text(m.p(o+1.56,.655),"NAIROBI",font=f,fill=0,anchor="mm")
# roof rack + luggage
m.rr(o+.16,1.375,o+2.16,1.40,.01)
for x in(.2,.68,1.16,1.64,2.10): m.rr(o+x,1.30,o+x+.03,1.40,.004)
m.rr(o+.24,1.39,o+.66,1.56,.03); m.rr(o+.36,1.55,o+.54,1.60,.02); m.rr(o+.40,1.555,o+.50,1.58,.005,0)
m.ell(o+.90,1.47,.21,.105); m.rr(o+1.14,1.39,o+1.36,1.60,.02); m.ell(o+1.60,1.46,.20,.09); m.rr(o+1.83,1.39,o+2.08,1.53,.02)
# tout hanging off the back
m.rr(o-.10,.27,o+.02,.31,.005)
m.stroke([(o-.03,.31,.032),(o-.05,.48,.036),(o-.12,.66,.05)]); m.stroke([(o-.13,.36,.028),(o-.17,.50,.034),(o-.13,.66,.05)])
m.stroke([(o-.12,.66,.06),(o-.17,.82,.066),(o-.21,.95,.072)]); m.circ(o-.255,1.10,.062); m.stroke([(o-.21,.98,.03),(o-.24,1.05,.03)])
m.stroke([(o-.19,.96,.03),(o-.09,1.02,.026),(o+.02,1.06,.024)]); m.stroke([(o-.23,.95,.03),(o-.34,.90,.026),(o-.44,1.00,.022),(o-.46,1.08,.024)])
M=m.out()
# ---- giraffe, calf and acacia, facing right
g=C(-1.6,1.65)
def giraffe(ox,k):
    s=lambda pts:g.stroke([(ox+a*k,b*k,c*k) for a,b,c in pts])
    s([(.28,.80,.115),(.45,.83,.135),(.62,.87,.135)]); s([(.64,.88,.125),(.75,1.08,.075),(.84,1.28,.056),(.90,1.43,.050)])
    s([(.89,1.47,.054),(1.00,1.43,.040),(1.10,1.385,.030)]); s([(.875,1.50,.018),(.87,1.58,.015)]); g.circ(ox+.87*k,1.583*k,.019*k); s([(.915,1.50,.016),(.925,1.57,.014)]); g.circ(ox+.925*k,1.575*k,.018*k)
    s([(.86,1.48,.022),(.80,1.50,.024),(.765,1.485,.010)])
    for L in([(.22,.76,.085),(.20,.56,.048),(.165,.38,.030),(.185,.18,.024),(.18,.035,.026)],[(.33,.74,.075),(.33,.54,.042),(.31,.37,.029),(.335,.18,.023),(.335,.035,.026)],[(.60,.78,.080),(.60,.56,.044),(.59,.38,.030),(.59,.18,.024),(.60,.035,.026)],[(.70,.80,.070),(.735,.58,.042),(.745,.40,.030),(.765,.19,.023),(.785,.035,.026)]): s(L)
    for x in(.18,.335,.60,.785): g.rr(ox+(x-.028)*k,0,ox+(x+.034)*k,.05*k,.006)
    s([(.185,.86,.018),(.12,.74,.012),(.115,.58,.011)]); g.ell(ox+.112*k,.53*k,.02*k,.05*k)
giraffe(-1.55,.80); giraffe(.86,.50)
T=g.stroke
T([(.47,0,.075),(.45,.12,.052),(.50,.45,.045),(.47,.72,.046)]); T([(.47,.70,.042),(.30,.95,.030),(.02,1.22,.020),(-.2,1.36,.014)]); T([(.47,.70,.040),(.58,.98,.030),(.62,1.38,.02)]); T([(.55,.88,.028),(.85,1.06,.022),(1.15,1.24,.016)]); T([(.30,.95,.022),(.34,1.2,.016),(.30,1.40,.014)])
for e in((.45,1.385,1.02,.085),(.10,1.46,.55,.085),(.62,1.50,.55,.10),(1.12,1.42,.44,.075),(1.22,1.25,.36,.055),(-.12,1.33,.42,.055)): g.ell(*e)
rs=np.random.default_rng(3)
for x in rs.uniform(-.55,1.6,90): g.circ(x,1.40+rs.uniform(-.09,.12)*(1-abs(x-.5)/1.4),rs.uniform(.025,.05))
for x0 in(-.45,-.30,.12,.72,1.52):
    for a in(-.05,-.02,.015,.05): T([(x0+a*.3,0,.010),(x0+a,.06,.007),(x0+a*2,.12+.02*(a>0),.004)])
G=g.out()
print(M.shape,G.shape,"empty rows",(~M.any(1)).sum(),(~G.any(1)).sum())
np.savez("masks.npz",M=M,G=G,px=PX,mx0=m.x0,gx0=g.x0)
a=Image.fromarray(np.where(M[::-1],20,235).astype('uint8')); b=Image.fromarray(np.where(G[::-1],20,235).astype('uint8'))
c=Image.new("L",(a.width+b.width+10,a.height),128); c.paste(a,(0,0)); c.paste(b,(a.width+10,0)); c.save("masks.png")
