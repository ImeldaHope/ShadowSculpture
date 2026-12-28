# grade every final frame, add caption, join sound. needs final/0001..0240.png, sound.wav
import os,sys,subprocess
from multiprocessing import Pool
from PIL import Image,ImageDraw,ImageFont
from grade import grade
OUT=sys.argv[1]; test=[int(q) for q in sys.argv[2].split(",")] if len(sys.argv)>2 else None
def cap():
    im=Image.new("RGBA",(1080,1920)); d=ImageDraw.Draw(im); f=ImageFont.truetype("/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf",138)
    for i,l in enumerate(["THIS PILE OF JUNK","IS HIDING TWO THINGS"]): d.text((540,375+i*144),l,font=f,fill="white",anchor="mm",stroke_width=7,stroke_fill=(40,18,8,255))
    return im
def one(f):
    m=Image.open(f"final/{f:04d}.png").convert("RGB"); assert m.size==(1080,1920)
    g=grade(m); g=Image.blend(m,g,.5) if f<47 else g      # gentler on the bright opening
    if f<=46:
        a=min(1,(47-f)/3); c=cap(); c.putalpha(c.getchannel("A").point(lambda v:int(v*a))); g=Image.alpha_composite(g.convert("RGBA"),c).convert("RGB")
    g.save(f"graded/{f:04d}.png",compress_level=1); return f
if __name__=="__main__":
    os.makedirs("graded",exist_ok=True); fs=test or list(range(1,241)); miss=[f for f in fs if not os.path.exists(f"final/{f:04d}.png")]
    if miss: sys.exit(f"missing frames: {miss}")
    with Pool(6) as p: print("graded",len(p.map(one,fs)))
    if not test:
        subprocess.run(["ffmpeg","-y","-loglevel","error","-framerate","24","-i","graded/%04d.png","-i","sound.wav","-map","0:v","-map","1:a","-vf","scale=out_color_matrix=bt709:out_range=tv,format=yuv420p","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709","-c:v","libx264","-preset","slow","-crf","15","-c:a","aac","-b:a","256k","-movflags","+faststart",OUT],check=True); print("saved",OUT)
