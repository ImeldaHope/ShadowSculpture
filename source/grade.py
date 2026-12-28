import numpy as np
from PIL import Image
def sm(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def grade(im):
    x=np.asarray(im.convert("RGB")).astype(np.float32)/255; l=(x@np.array([.2126,.7152,.0722],np.float32))[...,None]
    sat=(x.max(-1,keepdims=True)-x.min(-1,keepdims=True))
    warm=np.clip((x[...,0:1]-x[...,2:3])*2.2,0,1)*(x[...,0:1]>=x[...,1:2])   # brown haze only, keeps coloured scrap
    sh=1-sm(l,.06,.34); m=sh*warm*.72
    x=x*(1-m)+(l*np.array([.62,.90,1.30],np.float32))*m                       # shadows go cool blue-grey
    l2=(x@np.array([.2126,.7152,.0722],np.float32))[...,None]
    y=np.clip((l2-.028)/(.80-.028),0,1); y=y*(1-.38)+.38*sm(y,0,1); y=y+.030*np.exp(-((y-.07)/.05)**2); x=x*(y/np.maximum(l2,1e-3))    # black and white point, contrast
    g=(x@np.array([.2126,.7152,.0722],np.float32))[...,None]; x=g+(x-g)*1.12
    return Image.fromarray((np.clip(x,0,1)*255+.5).astype(np.uint8))
