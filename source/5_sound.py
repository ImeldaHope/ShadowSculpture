# all sound is synthesised here, so there are no licences to clear
import numpy as np, wave
from scipy.signal import butter,sosfilt,fftconvolve
SR=48000; N=SR*10; rng=np.random.default_rng(4); L=np.zeros(N); R=np.zeros(N); wetL=np.zeros(N); wetR=np.zeros(N)
def bp(x,a,b,o=2): return sosfilt(butter(o,[a,b],'band',fs=SR,output='sos'),x)
def lp(x,a,o=2): return sosfilt(butter(o,a,'low',fs=SR,output='sos'),x)
def add(x,t,g=1,pan=0,wet=.3):
    i=int(t*SR); x=x[:N-i]*g; a=(pan+1)*np.pi/4; l,r=np.cos(a)*1.414,np.sin(a)*1.414
    L[i:i+len(x)]+=x*l; R[i:i+len(x)]+=x*r; wetL[i:i+len(x)]+=x*l*wet; wetR[i:i+len(x)]+=x*r*wet
T=lambda d:np.arange(int(d*SR))/SR
def clunk(p=1):   # big lamp switch: click, body thump, metal ring
    t=T(.9); x=bp(rng.normal(size=len(t)),1500,7000)*np.exp(-t*160)*1.4+np.sin(2*np.pi*(62*p*t+30*p*(1-np.exp(-t*28))/28))*np.exp(-t*13)*1.3
    for f,d,g in((311,9,.22),(743,14,.16),(1187,17,.12),(2093,24,.07)): x+=np.sin(2*np.pi*f*p*t+f)*np.exp(-t*d)*g
    return x
def buzz(d): t=T(d); x=np.sign(np.sin(2*np.pi*100*t))*.3+np.sin(2*np.pi*200*t)*.4+bp(rng.normal(size=len(t)),2500,6000)*.5; return x*(np.interp(t*24,np.arange(7),[1,.15,.8,.35,1,.9,.2]))*np.exp(-t*3)
def creak(d,f0,f1):   # stick-slip: irregular pulses through metal resonances
    t=T(d); n=len(t); rate=np.interp(t,[0,d*.35,d],[38,95,30])*(1+.25*lp(rng.normal(size=n),6)*40); ph=np.cumsum(np.clip(rate,12,200))/SR; pulse=np.diff(np.floor(ph),prepend=0)*rng.uniform(.5,1,n); x=np.zeros(n); g=np.linspace(0,1,n)
    for k,q in((1,1),(2.31,.7),(3.87,.45),(5.9,.25)):
        f=(f0*(1-g)+f1*g)*k; ir=np.exp(-T(.09)*55); s=fftconvolve(pulse,ir)[:n]; x+=s*np.sin(2*np.pi*np.cumsum(f)/SR)*q
    return x*np.sin(np.pi*np.clip(t/d,0,1))**.6
def whoosh(d): t=T(d); n=rng.normal(size=len(t)); e=np.sin(np.pi*t/d)**2; return (bp(n,180,700)*(1-e*.5)+bp(n,600,2200)*e*.8)*e
def horn(ds):   # two-tone matatu horn
    y=[]
    for d,g in ds:
        t=T(d); x=np.zeros(len(t))
        for f in(392,494): 
            for h in range(1,12): x+=np.sin(2*np.pi*f*h*t+h*.7)/h**.85*(1.25 if h in(3,4,5) else 1)
        x=np.tanh(x*.8)*np.clip(t/.012,0,1)*np.clip((d-t)/.03,0,1); y+=[x,np.zeros(int(g*SR))]
    return bp(np.concatenate(y),330,4200)
def kalimba(f,d=1.8): t=T(d); return (np.sin(2*np.pi*f*t)*np.exp(-t*3.2)+.35*np.sin(2*np.pi*f*2.76*t)*np.exp(-t*11)+.18*np.sin(2*np.pi*f*5.4*t)*np.exp(-t*22))*np.clip(t/.002,0,1)
# room tone and hum
t=T(10); add(lp(rng.normal(size=N),220)*.9,0,.22,0,0); on=((t>2.05)&(t<9.8)).astype(float); on=lp(on,25); add((np.sin(2*np.pi*100*t)+.5*np.sin(2*np.pi*200*t)+.3*np.sin(2*np.pi*300*t))*on,0,.012,0,0)
for k in range(16): f=rng.uniform(1400,5200); d=T(.5); add(np.sin(2*np.pi*f*d)*np.exp(-d*rng.uniform(9,20)),rng.uniform(.1,1.8),rng.uniform(.02,.055),rng.uniform(-.8,.8),.6)   # hanging scrap tinkling
add(clunk(1),1.95,.42,0,.35)                                   # plain light cuts out
add(clunk(1.25),2.05,.34,-.1,.4); add(buzz(.45),2.05,.10,-.1,.2)      # lamp strikes
add(creak(1.15,240,330),2.18,.13,-.35,.5); add(whoosh(1.0),2.15,.20,-.3,.3)
add(horn([(.13,.07),(.30,.05)]),3.55,.34,-.45,.45)                     # matatu
add(creak(1.45,320,215),5.80,.13,.25,.5); add(whoosh(1.25),5.80,.20,.2,.3)
for i,f in enumerate((293.7,349.2,440.0,523.3)): add(kalimba(f),7.12+i*.15,.12,.45-.12*i,.6)   # giraffes
add(clunk(1.12),8.35,.40,-.4,.4); add(buzz(.45),8.35,.10,-.4,.2)
for i,f in enumerate((293.7,440.0,587.3,698.5)): add(kalimba(f),8.62+i*.11,.11,-.4+.27*i,.6)
add(clunk(.8),9.78,.60,0,.12)                                   # blackout
irn=int(1.1*SR); ti=np.arange(irn)/SR
for dry,w,s in((L,wetL,1),(R,wetR,2)):
    ir=lp(np.random.default_rng(s).normal(size=irn),3800)*np.exp(-ti*5.5); ir/=np.sqrt((ir**2).sum()); dry+=fftconvolve(w,ir)[:N]*.8
Y=np.stack([L,R],1); Y=np.tanh(Y*1.5); Y*=.84/np.abs(Y).max(); fd=np.ones(N); m=int(.02*SR); fd[-m:]=np.linspace(1,0,m); fd[:m//4]=np.linspace(0,1,m//4); Y*=fd[:,None]
w=wave.open("sound.wav","wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((Y*32767).astype('<i2').tobytes()); w.close()
for a,b,n in((0,1.9,"tinkle"),(1.95,2.15,"clunk"),(2.2,3.3,"swing"),(3.55,4.05,"horn"),(4.6,5.7,"hold"),(5.8,7.0,"swing2"),(7.1,8.2,"kalimba"),(9.78,9.98,"blackout")): s=Y[int(a*SR):int(b*SR)]; print(f"{n:9s} rms {20*np.log10(np.sqrt((s**2).mean())+1e-9):6.1f} dB  peak {20*np.log10(np.abs(s).max()):6.1f}")
