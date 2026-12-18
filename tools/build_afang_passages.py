"""Rebuild M3.3's transparent transition modules after build_afang_art.py."""
from pathlib import Path
import json
from math import sin, pi
from random import Random

from PIL import Image, ImageDraw
from afang_refinement import eave, glow, patina, mix, fret, rng

OUT = Path(__file__).resolve().parents[1] / "static/sprites/afang-v1"
random = Random(333)


def module(w, h):
    return Image.new("RGBA", (w, h))


def post(d, x, y, height, w=20, dark=False):
    palette = ["#20181b", "#402426", "#663828", "#a16b40"] if not dark else ["#18141a", "#251d22", "#3f2e2d", "#726051"]
    d.rectangle((x,y,x+w,y+height),palette[0])
    d.rectangle((x+2,y,x+w-5,y+height-9),palette[1])
    for k in range(4,w-5,3):
        d.line((x+k,y,x+k,y+height-9),palette[2 if k%2 else 1])
    d.line((x+3,y,x+3,y+height-8),palette[3])
    for z in (y+10, y+height-28):
        d.rectangle((x-2,z,x+w+2,z+5),palette[0])
        d.line((x-1,z+1,x+w,z+1),palette[3])
    d.polygon([(x,y+height-14),(x+w,y+height-14),(x+w+6,y+height-2),(x-6,y+height-2)],palette[2])
    d.rectangle((x-6,y+height-3,x+w+6,y+height),palette[0])


def beam(d, x, y, w, dark=False):
    d.rectangle((x,y,x+w,y+31),"#21161a" if not dark else "#19151a")
    d.rectangle((x,y+3,x+w,y+22),"#502b22" if not dark else "#312527")
    d.line((x,y+22,x+w,y+22),"#a76e42" if not dark else "#816149",2)
    d.line((x,y+27,x+w,y+27),"#733e2a" if not dark else "#4c3732",2)
    for u in range(x+8,x+w-14,11):
        if (u-x)%43<24:fret(d,u,y+6,"#7a4933" if not dark else "#483531")


def palace():
    back=module(306,474)
    d=ImageDraw.Draw(back)
    for x0,x1 in [(0,105),(216,290)]:
        for y in range(144,474):
            t=y/474
            d.line((x0,y,x1,y),mix("422b23","a26b42",t))
            if y%37<2:d.line((x0,y,x1,y),"#745235")
        for _ in range(115):
            x=random.randint(x0,x1-7);y=random.randrange(155,466);s=random.randrange(2,12)
            d.polygon([(x,y),(x+s,y-1),(x+s+2,y+3),(x+2,y+5)],"#8d6240" if y>275 else "#56372a")
        d.rectangle((x0,425,x1,473),"#57453b")
        for y in range(429,473,13):
            d.line((x0,y,x1,y),"#866a4e")
    d.polygon([(13,0),(241,0),(241,145),(216,184),(105,184),(62,148),(13,148)],"#3e2a26")
    for y in range(29,165,25):
        d.line((14,y,240,y),"#694533",2)
    post(d,108,242,231,24,True)
    post(d,202,241,232,20)
    beam(d,43,222,220)
    d.rectangle((118,434,133,447),"#563422",outline="#ad804b")
    d.ellipse((121,437,130,444),outline="#c39855")
    back.alpha_composite(eave(288,63),(5,168))
    glow(back,177,467,95,22,"ffdd9d",95)
    fore=module(306,474);d=ImageDraw.Draw(fore)
    d.rectangle((114,235,130,473),"#24181c")
    d.line((129,241,129,472),"#8d5d3d",2)
    d.polygon([(113,428),(128,430),(136,471),(108,471)],"#49372d")
    return patina(back,24),fore


def bridge():
    back=module(300,474);d=ImageDraw.Draw(back)
    for x in range(166,300):
        for y in range(279,474):
            d.point((x,y),mix("392527","795037",min(1,max(0,(x-166)/90))*(y-257)/217))
    for x in [183,227,271]:
        d.rectangle((x,301,x+31,423),"#392427")
        for u in range(x+5,x+31,6):
            d.line((u,308,u,413),"#81573c",2)
        for v in range(321,417,21):
            d.line((x+1,v,x+31,v),"#98704b")
    d.polygon([(135,0),(299,0),(299,279),(172,279),(170,221),(156,158)],"#2b2023")
    for y in (49,115,177,233):
        beam(d,148+(242-y)//8,y,151-(242-y)//8,True)
    for x in [88,156,219,277]:post(d,x,323,150,17)
    beam(d,15,291,277)
    back.alpha_composite(eave(278,58),(13,243))
    glow(back,131,370,53,83,"f5a84d",124)
    glow(back,232,379,83,112,"d78746",105)
    d=ImageDraw.Draw(back)
    for x in [118,234]:
        d.line((x,324,x,350),"#503228",2)
        d.polygon([(x-10,356),(x-5,349),(x+5,349),(x+10,356)],"#3b2522")
        d.rectangle((x-7,356,x+7,373),"#bb5a2a")
        d.rectangle((x-3,359,x+3,370),"#ffcf70")
        d.line((x-9,373,x+9,373),"#43271f",3)
    fore=module(300,474);d=ImageDraw.Draw(fore)
    post(d,157,328,145,9,True)
    return patina(back,24),fore


def screen(d,x,y,w,h,c):
    d.rectangle((x,y,x+w,y+h),"#251c20")
    d.rectangle((x+3,y+5,x+w-3,y+h-7),c)
    d.rectangle((x+9,y+18,x+w-9,y+h-23),outline="#a1764c",width=1)
    for j in range(4):
        v=y+27+j*25
        r=8+j%2*4
        d.arc((x+19,v,x+19+r*2,v+r),35,265,fill="#815a44",width=1)
        d.line((x+13,v+r,x+w-15,v+r,x+w-19,v+r-2),"#735240")
    for u in (x+1,x+w-2):
        d.rectangle((u,y,u+2,y+h+22),"#624535")
        d.line((u,y+1,u,y+h+21),"#aa7b4c")
    d.line((x-4,y+3,x+w+4,y+3),"#b18755",2)
    d.line((x,y+h-13,x+w,y+h-13),"#715039",2)


def hall():
    back=module(300,474);d=ImageDraw.Draw(back)
    d.rectangle((0,16,299,474),"#20171c")
    for y in (54,91,133):
        beam(d,0,y,299,True)
    for x in range(0,300,15):
        d.line((x,214,x,467),"#33262b")
    beam(d,0,196,300,True)
    for y in range(236,474):
        d.line((189,y,205+(y-233)//22,y),mix("6a422e","f7bc70",(y-236)/238))
    glow(back,190,421,76,106,"ffa95b",147)
    d=ImageDraw.Draw(back)
    screen(d,59,298,72,150,"#51403a")
    screen(d,126,335,60,113,"#463437")
    post(d,204,219,254,20,True)
    d.line((1,473,299,473),"#956850",2)
    fore=module(300,474);d=ImageDraw.Draw(fore)
    for x in range(226,262):
        t=(x-220)/50
        d.polygon([(x,218),(x+1,218),(x+round(19*sin(t*pi)),470),(x+round(19*sin(t*pi))+1,470)],
                  mix("3b1921","844431",.5+.38*sin(t*28)))
    d.line((239,443,257,442),"#ac784a",2)
    return patina(back,30),fore


def main():
    rng.seed(333)
    art_path=OUT/"art.json"
    art=json.loads(art_path.read_text(encoding="utf8"))
    placements=[]
    for name,x,frames in [("east-passage",1500,bridge()),("west-passage",600,palace()),("screen-passage",2100,hall())]:
        for plane,im in zip(("back","front"),frames,strict=True):
            key=f"{name}-{plane}"
            im.save(OUT/(key+".png"),optimize=True)
            art["images"][key]={"file":key+".png","width":im.width,"height":im.height}
            placements.append({"id":key,"image":key,"x":x-150,"y":0,"boundary":x,"plane":plane})
    art["transitions"]=placements
    art_path.write_text(json.dumps(art,indent=2)+"\n",encoding="utf8")


if __name__=="__main__":
    main()

