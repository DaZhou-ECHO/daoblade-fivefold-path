"""Build the native Afang sample modules and rebuildable ORA review sources."""
import argparse
import io
import json
import math
from pathlib import Path
import random
from zipfile import ZipFile, ZIP_DEFLATED
from xml.etree.ElementTree import Element, SubElement, tostring

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "static/sprites/afang-v1"
ASSETS = {}


def emit(name, image):
    ASSETS[name] = image
    image.save(OUT / (name + ".png"), optimize=True)


def shade(color, shift):
    return tuple(max(0, min(255, value + shift)) for value in color)


def paper(img, rect, count, seed, tone, size=3):
    rng = random.Random(seed)
    draw = ImageDraw.Draw(img)
    x,y,w,h = rect
    for _ in range(count):
        px,py=rng.randrange(x,x+w),rng.randrange(y,y+h)
        draw.rectangle((px,py,min(x+w-1,px+rng.randrange(size)),py),fill=tone)


def gradient(size, stops, step=2):
    image = Image.new("RGBA",size)
    draw = ImageDraw.Draw(image)
    pairs = list(zip(stops,stops[1:]))
    for y in range(0,size[1],step):
        t=y/(size[1]-1)
        (a,c),(b,d)=next((first,last) for first,last in pairs if first[0] <= t <= last[0])
        ratio=(t-a)/(b-a)
        color=tuple(round(k+(l-k)*ratio) for k,l in zip(c,d))
        draw.rectangle((0,y,size[0]-1,y+step-1),fill=color)
    return image


def ridge(width, points, base, peak, rng):
    line = []
    for x in range(0,width+1,4):
        for a,b in zip(points,points[1:]):
            if a[0]<=x<=b[0]:
                yf=a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0])
                y=round((yf+math.sin(x*.037)*peak+rng.randint(-3,3))/2)*2
                line.append((x,y))
                break
    return line+[(width,base),(0,base)]


def landscape():
    width=1856
    scene=gradient((width,390),[(0,(219,215,175)),(.42,(193,198,166)),(.70,(139,169,149)),(1,(94,131,119))])
    draw=ImageDraw.Draw(scene)
    rng=random.Random(91)
    tiers=[
        ([(0,140),(130,94),(241,122),(374,64),(440,50),(608,143),(744,62),(887,131),(1019,82),(1146,153),(1284,83),(1470,119),(1584,46),(1720,157),(1856,122)],(161,183,160),3),
        ([(0,211),(95,157),(160,152),(288,189),(393,106),(515,143),(633,187),(775,121),(933,183),(1058,124),(1180,174),(1345,107),(1464,170),(1674,94),(1856,184)],(126,160,141),7),
        ([(0,278),(160,209),(249,234),(375,231),(514,133),(574,145),(735,218),(856,187),(940,246),(1079,148),(1371,222),(1484,163),(1670,232),(1819,197),(1856,210)],(91,133,118),9),
    ]
    for i,(points,tone,rough) in enumerate(tiers):
        outline=ridge(width,[(x,y+34) for x,y in points],390,rough,rng)
        draw.polygon(outline,fill=tone)
        for x,y in outline[:-2:4]:
            if rng.random()<.57:
                xf=x+rng.randint(4,38)
                yf=min(388,y+rng.randrange(25,76))
                draw.polygon([(x,y+8),(x+5,y+9),(xf,yf),(max(0,xf-12),max(0,yf-12))],
                             fill=shade(tone,rng.choice((-11,-7,-4,5,9,13))))
        if i<2:
            fade=Image.new("RGBA",scene.size)
            fd=ImageDraw.Draw(fade)
            for _ in range(165):
                x,y=rng.randrange(width),rng.randint(225,382)
                fd.rectangle((x,y,x+rng.randrange(18,140),y+rng.randint(0,3)),fill=(215,220,187,rng.randint(5,24)))
            scene.alpha_composite(fade)
    emit("mountain-scroll",scene)


def roof(width, height, burnt=False, muted=False):
    img=Image.new("RGBA",(width,height))
    draw=ImageDraw.Draw(img)
    tone=(47,57,56) if not burnt else (43,40,39)
    trim=(152,118,70) if not burnt else (112,65,42)
    if muted:
        tone=(70,104,95)
        trim=(104,134,117)
    if burnt:
        lip=[(0,height-19),(23,height-16),(int(width*.40),height-18),(int(width*.43),height-5),
             (int(width*.48),height-15),(int(width*.54),height-10),(int(width*.59),height-20),(width-1,height-22)]
        ridge_path=[(width-1,3),(int(width*.66),0),(int(width*.56),13),(int(width*.48),4),(int(width*.38),10),(0,1)]
    else:
        lip=[(0,height-19),(12,height-15),(width//5,height-9),(width//2,height-7),
             (width-width//5,height-9),(width-13,height-15),(width-1,height-20)]
        ridge_path=[(width-1,3),(width-18,7),(width-width//6,5),(width//2,8),(width//6,5),(11,6),(0,2)]
    draw.polygon(lip+ridge_path,fill=tone)
    texture=Image.new("RGBA",img.size)
    t=ImageDraw.Draw(texture)
    for x in range(1,width,7):
        t.line((x,7,round((x-width/2)*1.08+width/2),height-7),fill=shade(tone,14 if (x//7)%3 else -8),width=2)
    for y in range(13,height-8,9):
        t.line((0,y,width-1,y),fill=shade(tone,-8),width=1)
    img.paste(texture,(0,0),ImageChops_multiply(texture.getchannel("A"),img.getchannel("A")))
    draw.line(lip,fill=trim,width=3)
    draw.line(ridge_path,fill=shade(tone,24),width=2)
    return img


def ImageChops_multiply(first, second):
    from PIL import ImageChops
    return ImageChops.multiply(first,second)


def pavilion(width, height, muted=False):
    img=Image.new("RGBA",(width,height))
    draw=ImageDraw.Draw(img)
    roof_h=max(19,height//5)
    stone=(132,119,85) if not muted else (92,124,109)
    dark=(48,45,38) if not muted else (65,100,91)
    wood=(109,73,49) if not muted else (81,108,97)
    trim=(167,115,68) if not muted else (116,136,111)
    left,right=width//10,width-width//10
    floor=height-26
    draw.polygon([(left-7,floor),(right+7,floor),(width-3,height-1),(2,height-1)],fill=stone)
    draw.line((2,height-5,width-3,height-5),fill=shade(stone,16),width=2)
    draw.rectangle((left,roof_h-5,right,floor),fill=dark)
    for x in range(left+4,right-5, max(18,width//7)):
        draw.rectangle((x,roof_h-3,x+7,floor+2),fill=wood)
        draw.line((x+1,roof_h+4,x+1,floor-1),fill=trim,width=2)
        draw.rectangle((x-2,floor-5,x+9,floor+1),fill=shade(stone,11))
        if not muted and x+19 < right:
            draw.rectangle((x+12,roof_h+16,x+20,min(floor-15,roof_h+45)),fill=(151,103,57))
            draw.line((x+15,roof_h+17,x+15,min(floor-15,roof_h+45)),fill=dark,width=2)
            draw.line((x+12,roof_h+26,x+20,roof_h+26),fill=dark,width=2)
    draw.rectangle((left-5,roof_h-6,right+5,roof_h+2),fill=wood)
    draw.line((left-5,roof_h+4,right+5,roof_h+4),fill=trim,width=2)
    draw.line((left,floor-9,right,floor-9),fill=shade(stone,-21),width=2)
    img.alpha_composite(roof(width,roof_h,muted=muted),(0,0))
    return img


def distant_palaces():
    img=Image.new("RGBA",(2340,212))
    rng=random.Random(58)
    for x in range(0,2160,118):
        w=rng.choice((84,104,124,160))
        h=rng.choice((80,108,139,167))
        pic=pavilion(w,h,True)
        y=206-h-rng.randrange(0,19)
        img.alpha_composite(pic,(x+rng.randrange(0,30),y))
        if h>135:
            img.alpha_composite(pavilion(w*2//3,69,True),(x+w//6,max(0,y-40)))
    emit("distant-palaces",img)


def bridge_piece(kind):
    img=Image.new("RGBA",(96,32))
    d=ImageDraw.Draw(img)
    d.rectangle((0,6,95,23),fill="#684f39")
    d.rectangle((0,11,95,22),fill="#4b3b32")
    d.rectangle((0,4,95,8),fill="#b58b56")
    d.rectangle((0,1,95,3),fill="#d6b17a")
    d.line((0,24,95,24),fill="#302d2a",width=3)
    for x in range(4,96,16):
        d.line((x,5,x,22),fill="#493a31")
        d.rectangle((x+4,13,x+6,15),fill="#9e7c52")
        d.line((x+7,17,x+12,17),fill="#786046")
    if kind!="middle":
        x=7 if kind=="head" else 78
        d.rectangle((x,7,x+11,24),fill="#846548")
        d.line((x,7,x,24),fill="#d0a373",width=2)
    return img


def rail():
    img=Image.new("RGBA",(96,24))
    d=ImageDraw.Draw(img)
    d.rectangle((0,6,95,9),fill="#8e6b48")
    d.rectangle((0,14,95,16),fill="#74573f")
    d.line((0,6,95,6),fill="#bc9464")
    for x in range(5,96,16):
        d.rectangle((x,4,x+3,23),fill="#876341")
        d.rectangle((x-1,3,x+4,6),fill="#b68c55")
        d.line((x+2,8,x+2,19),fill="#59483a")
    return img


def pier():
    img=Image.new("RGBA",(44,72))
    d=ImageDraw.Draw(img)
    d.polygon([(8,0),(39,0),(37,54),(43,67),(0,67),(5,51)],fill="#51564b")
    d.polygon([(8,0),(16,0),(12,57),(3,63),(4,51)],fill="#81806a")
    d.polygon([(32,4),(39,0),(36,55),(42,63),(28,63)],fill="#3c4740")
    d.rectangle((0,61,43,64),fill="#59675a")
    for y in range(14,57,11):
        d.line((7,y,38,y),fill="#38463d")
        d.line((9,y+1,35,y+1),fill="#707360")
    d.rectangle((4,66,42,67),fill="#87917b")
    return img


def walk_support():
    img=Image.new("RGBA",(62,119))
    d=ImageDraw.Draw(img)
    d.polygon([(2,0),(59,0),(59,9),(38,19),(30,38),(21,38),(19,22),(2,15)],fill="#594e3b")
    d.polygon([(18,17),(33,17),(33,106),(38,112),(38,118),(14,118),(14,110),(18,105)],fill="#545442")
    d.rectangle((19,24,23,105),fill="#716448")
    d.rectangle((13,103,39,106),fill="#787060")
    return img


def drapery(burnt):
    img=Image.new("RGBA",(120,151))
    d=ImageDraw.Draw(img)
    if burnt:
        shape=[(0,4),(119,4),(100,16),(88,20),(73,32),(65,21),(41,41),(34,28),(16,72),(8,56),(0,101)]
        colors=("#3b302a","#644031","#956040")
    else:
        shape=[(0,4),(119,4),(103,25),(90,28),(76,35),(62,32),(55,54),(42,62),(37,91),(25,116),(11,146),(0,151)]
        colors=("#59362f","#7d4637","#aa6c44")
    d.polygon(shape,fill=colors[0])
    d.line(shape[2:],fill=colors[2],width=2)
    folds=[(7,9,7,108),(9,9,26,67),(19,8,37,44),(36,7,55,28)]
    if burnt:
        folds=[(5,7,8,56),(11,7,28,23),(31,7,53,18)]
    for fold in folds:
        d.line(fold,fill=colors[1],width=3)
    return img


def balcony_flag():
    img=Image.new("RGBA",(30,53))
    d=ImageDraw.Draw(img)
    d.rectangle((0,1,29,3),fill="#7b6448")
    shape=[(5,4),(25,4),(24,45),(14,50),(6,46)]
    d.polygon(shape,fill="#874937")
    d.line(shape+shape[:1],fill="#a57b4e")
    d.line((7,6,8,43),fill="#ad6049",width=2)
    d.polygon([(14,17),(20,23),(15,29),(10,23)],outline="#be925d")
    return img


def overhead(burnt):
    img=Image.new("RGBA",(250,114))
    d=ImageDraw.Draw(img)
    if burnt:
        d.polygon([(0,35),(84,35),(78,45),(66,44),(54,58),(0,54)],fill="#302b28")
        d.polygon([(143,51),(152,42),(161,42),(167,32),(249,29),(249,59),(178,65),(165,59)],fill="#332b28")
        d.line((28,55,54,58,67,44),fill="#825031",width=2)
        d.line((145,51,156,41,167,34),fill="#9c5e39",width=2)
        for x,y in [(11,47),(53,57),(163,50),(215,60)]:
            d.line((x,y,x+8,y-1),fill="#a2693c")
    else:
        d.rectangle((0,48,249,66),fill="#513a2d")
        d.line((0,49,249,49),fill="#805438",width=3)
        d.line((0,62,249,62),fill="#352a25",width=4)
        for x in range(7,250,28):
            d.polygon([(x,0),(x+9,0),(x+18,47),(x+7,47)],fill="#504031")
            d.rectangle((x,68,x+10,74),fill="#946342")
    return img


def dais(burnt):
    img=Image.new("RGBA",(354,62))
    d=ImageDraw.Draw(img)
    base,edge=(("#514139","#756149") if burnt else ("#6e4833","#b48653"))
    d.rectangle((5,0,348,14),fill=base)
    d.rectangle((0,15,353,30),fill=base)
    d.rectangle((0,31,353,51),fill=base)
    for y in (0,15,31,48):
        d.line((0,y,353,y),fill=edge,width=2)
    for x in range(32,335,52):
        d.rectangle((x,36,x+24,43),outline=edge)
    return img


def deck_texture(kind):
    colors={"stone":((92,80,63),(123,106,81),(169,140,94)),
            "hall":((93,67,48),(123,84,54),(165,122,75)),
            "burnt":((55,50,44),(78,67,58),(137,112,80)),
            "step":((93,63,44),(128,86,57),(188,138,82))}
    base,mid,edge=colors[kind]
    h=24 if kind=="step" else 80
    img=Image.new("RGBA",(96,h),base)
    d=ImageDraw.Draw(img)
    d.rectangle((0,0,95,3),fill=edge)
    d.rectangle((0,4,95,9),fill=mid)
    for row,y in enumerate(range(11,h,12)):
        for x in range(-24 if row%2 else 0,96,32):
            d.rectangle((x,y,x+30,y+10),fill=shade(mid,-11+((x//4+row*3)%5)*2))
            d.line((x,y,x+30,y),fill=shade(mid,9))
            d.line((x,y+10,x+30,y+10),fill=shade(base,-12))
    paper(img,(0,12,96,h-12),61,21,shade(base,6),6)
    return img


def hall_panel(burnt):
    stops=[(0,(40,38,37)),(.35,(65,57,50)),(.65,(106,91,76)),(.89,(121,108,97)),(1,(73,62,55))] if burnt else [
        (0,(49,42,35)),(.35,(81,58,44)),(.66,(141,104,73)),(.89,(139,109,82)),(1,(93,67,54))]
    img=gradient((200,474),stops)
    d=ImageDraw.Draw(img)
    dark=(53,47,42) if burnt else (71,49,40)
    trim=(93,79,63) if burnt else (147,102,66)
    for offset in (9,106):
        d.rectangle((offset,196,offset+85,404),fill=dark)
        d.rectangle((offset+5,202,offset+80,397),outline=trim,width=2)
        d.line((offset+42,202,offset+42,398),fill=trim,width=3)
        for y in range(212,396,16):
            d.line((offset+6,y,offset+79,y),fill=shade(trim,-12 if burnt else -3))
    for y in (158,184,419,447):
        d.rectangle((0,y,199,y+7),fill=dark)
        d.line((0,y+1,199,y+1),fill=trim)
    return img


def column(burnt):
    img=Image.new("RGBA",(52,325))
    d=ImageDraw.Draw(img)
    dark=(55,49,45) if burnt else (68,44,35)
    wood=(75,63,53) if burnt else (132,78,50)
    trim=(120,85,53) if burnt else (182,126,77)
    if burnt:
        silhouette=[(14,37),(21,42),(26,31),(29,51),(36,44),(41,77),(41,304),(10,304),(10,71)]
        d.polygon(silhouette,fill=dark)
        d.polygon([(16,46),(21,53),(20,213),(18,298),(13,303)],fill=wood)
        d.line((15,80,16,146,12,218),fill=trim,width=2)
        d.line((30,91,27,174,34,238,29,305),fill=(130,64,38))
        d.line((31,203,34,226),fill=(201,105,52),width=2)
    else:
        d.rectangle((11,1,40,306),fill=dark)
        d.rectangle((12,1,24,306),fill=wood)
        d.rectangle((25,1,30,306),fill=shade(wood,-20))
        d.line((14,3,15,298),fill=trim,width=2)
        for y in (6,18,285,294):
            d.rectangle((8,y,44,y+4),fill=wood)
            d.line((8,y,44,y),fill=trim)
    d.polygon([(8,304),(44,304),(49,313),(49,321),(3,321),(3,313)],fill=shade(dark,25))
    d.line((3,313,49,313),fill=trim,width=2)
    return img


def backdrop(burnt):
    img=Image.new("RGBA",(358,236))
    d=ImageDraw.Draw(img)
    for radius in range(178,0,-3):
        fraction=1-radius/178
        tone=(156,117,87,round(27+fraction*66)) if burnt else (231,164,88,round(25+fraction*130))
        d.ellipse((179-radius,118-radius*.62,179+radius,118+radius*.62),fill=tone)
    return img


def curtain(burnt):
    img=Image.new("RGBA",(320,199))
    d=ImageDraw.Draw(img)
    if burnt:
        outline=[(0,5),(320,5),(318,137),(298,139),(287,174),(278,157),(251,190),(232,165),(215,177),
                 (213,142),(201,154),(183,130),(175,175),(164,181),(153,157),(145,179),(127,146),
                 (116,180),(95,151),(75,188),(52,169),(41,174),(27,151),(13,183),(0,165)]
        d.polygon(outline,fill=(89,68,58,228))
        d.line(outline[2:],fill=(141,86,57,255),width=2)
        for x,y,w,h in [(32,108,22,38),(95,89,34,41),(155,101,23,44),(230,113,24,29),(259,70,15,50)]:
            d.polygon([(x,y+8),(x+8,y),(x+w,y+12),(x+w-5,y+h),(x+6,y+h-4)],fill=(0,0,0,0))
        fabric=(167,130,95,120)
    else:
        outline=[(0,5),(70,9),(158,16),(246,10),(319,5),(317,183),(250,184),(158,195),(67,185),(3,182)]
        d.polygon(outline,fill=(225,178,104,222))
        fabric=(140,88,56,127)
        for y in (25,160):
            d.rectangle((8,y,311,y+12),fill=(117,71,44,172))
            for x in range(14,307,14):
                d.line([(x,y+8),(x+4,y+3),(x+9,y+8),(x+5,y+10)],fill=(241,196,116,198),width=1)
        for x,sign in [(14,1),(306,-1)]:
            for y in (55,67,80,114,130,147):
                d.arc((x-4,y,x+20*sign,y+14) if sign==1 else (x-20,y,x+4,y+14),
                      10,310,fill=(107,64,46,153),width=2)
    for x in range(17,309,31):
        d.line((x,15,x-2,103,x+3,150),fill=fabric)
    d.line(outline[:5],fill=(204,149,85,230),width=2)
    return img


def clip_environment(name, effect, archive, shrink):
    prefix=f"effects/{effect}/strict/grid/"
    meta=json.loads(archive.read(prefix+"manifest.json"))
    rgba=Image.open(io.BytesIO(archive.read(prefix+"sprite-sheet.png"))).convert("RGBA")
    width,height=rgba.size
    if shrink>1:
        rgba=rgba.resize((width//shrink,height//shrink),Image.Resampling.NEAREST)
    emit(name,rgba)
    frames=[[(frame["sheet"][k]//shrink) for k in ("x","y","width","height")] for frame in meta["frames"]]
    first=meta["frames"][0]["duration"]
    return {"image":name,"pivot":[x//shrink for x in meta["pivot"]],"step":first["numerator_ms"]/first["denominator"]/1000,
            "frames":frames}


def pack_ora(dest, placements, left, width):
    root=Element("image",{"w":str(width),"h":"540","name":dest.stem})
    stack=SubElement(root,"stack")
    composed=Image.new("RGBA",(width,540))
    keys=[]
    for index,item in enumerate(placements):
        layer=ASSETS[item["image"]]
        if "extent" in item:
            w,h=item["extent"]
            layer=layer.crop((0,0,w,h))
        x,y=item["x"]-left,item["y"]
        composed.alpha_composite(layer,(x,y))
        keys.append((index,item,layer,x,y))
    with ZipFile(dest,"w",ZIP_DEFLATED) as archive:
        archive.writestr("mimetype","image/openraster")
        for index,item,layer,x,y in reversed(keys):
            name=f"data/layer{index}.png"
            SubElement(stack,"layer",{"name":item["id"],"src":name,"x":str(x),"y":str(y),"opacity":"1.0","visibility":"visible"})
            image=io.BytesIO()
            layer.save(image,format="PNG")
            archive.writestr(name,image.getvalue())
        archive.writestr("stack.xml",tostring(root,encoding="utf-8"))
        image=io.BytesIO()
        composed.save(image,format="PNG")
        archive.writestr("mergedimage.png",image.getvalue())


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("pvfx",type=Path)
    parser.add_argument("--editor",type=Path)
    parser.add_argument("--sources",type=Path,help="Initial M3 ORA directory")
    args=parser.parse_args()
    OUT.mkdir(parents=True,exist_ok=True)
    landscape()
    distant_palaces()
    emit("ridge-pavilion",pavilion(218,233))
    emit("bridge-gate",pavilion(138,174))
    emit("roof-run",roof(200,48))
    emit("bridge-rail",rail())
    emit("bridge-pier",pier())
    emit("walk-support",walk_support())
    emit("balcony-flag",balcony_flag())
    for kind in ("head","middle","tail"):
        emit("bridge-"+kind,bridge_piece(kind))
    for kind in ("stone","step","hall","burnt"):
        emit("floor-"+kind,deck_texture(kind))
    for burnt,key in [(False,"wood"),(True,"burnt")]:
        emit("hall-wall-"+key,hall_panel(burnt))
        emit("hall-roof-"+key,roof(250,86,burnt))
        emit("hall-pillar-"+key,column(burnt))
        emit("hall-backlight-"+key,backdrop(burnt))
        emit("hall-curtain-"+key,curtain(burnt))
        emit("hall-overhead-"+key,overhead(burnt))
        emit("hall-drape-"+key,drapery(burnt))
        emit("hall-drape-right-"+key,drapery(burnt).transpose(Image.Transpose.FLIP_LEFT_RIGHT))
        emit("hall-dais-"+key,dais(burnt))
    with ZipFile(args.pvfx) as archive:
        effects={name:clip_environment(name,effect,archive,shrink) for name,effect,shrink in [
            ("lantern-flame","ambient/wall-torch",1),("airborne-ash","smoke/ash-drift",2)]}

    def place(key,x,y,tag=None):
        return {"id":tag or f"{key}-{x}-{y}","image":key,"x":x,"y":y}
    scenery=[place("ridge-pavilion",548,185),place("bridge-gate",765,219),place("ridge-pavilion",1378,182),
             place("roof-run",889,239),place("roof-run",1089,239),place("roof-run",1289,239)]
    scenery += [place("walk-support",x,351) for x in (915,1056,1196,1330)]
    scenery += [place("balcony-flag",x,277) for x in (917,1060,1202,1343)]
    scenery += [place("bridge-pier",x,473) for x in (644,808,972,1136,1300,1464)]
    scenery += [place("bridge-rail",x,450) for x in range(600,1465,96)]
    scenery += [place("bridge-rail",x,320) for x in range(900,1320,96)]
    backgrounds=[{**place("mountain-scroll",0,0),"parallax":.26},
                 {**place("distant-palaces",0,187),"parallax":.57}]
    pair={}
    for key in ("wood","burnt"):
        placements=[place("hall-wall-"+key,x,0,f"wall-{i}") for i,x in enumerate(range(2100,3100,200))]
        placements += [place("hall-overhead-"+key,x,23,f"overhead-{i}") for i,x in enumerate(range(2100,3100,250))]
        placements += [place("hall-roof-"+key,x,93,f"roof-{i}") for i,x in enumerate(range(2100,3100,250))]
        placements += [place("hall-backlight-"+key,2421,167,"backlight")]
        placements += [place("hall-dais-"+key,2423,381,"dais"),
                       place("hall-curtain-"+key,2440,188,"curtain"),
                       place("hall-drape-"+key,2379,161,"drape-left"),
                       place("hall-drape-right-"+key,2700,161,"drape-right")]
        placements += [place("hall-pillar-"+key,x,149,f"pillar-{i}") for i,x in enumerate((2124,2277,2380,2770,2872,3026))]
        pair[key]=placements
    from afang_refinement import refine
    refine(ASSETS,emit,pair,place,args.sources,scenery,backgrounds)
    slices={k:{"file":k+".png","width":i.width,"height":i.height} for k,i in ASSETS.items()}
    art={"images":slices,"backgrounds":backgrounds,"scenery":scenery,**pair,
         "ground":{"stone":"floor-stone","bridge":"bridge-middle","bridge-head":"bridge-head","bridge-tail":"bridge-tail","step":"floor-step","hall":"floor-hall","burnt":"floor-burnt"},
         "effects":effects}
    (OUT/"art.json").write_text(json.dumps(art,indent=2)+"\n",encoding="utf8")
    if args.editor:
        args.editor.mkdir(parents=True,exist_ok=True)
        def strip(start,stop,y,h,k):
            return [{**place(k,x,y,f"{k}-{x}-{y}"),"extent":(min(96,stop-x),h)}
                    for x in range(start,stop,96)]
        decks=(strip(600,696,474,22,"bridge-head")+strip(696,1404,474,22,"bridge-middle")+
               strip(1404,1500,474,22,"bridge-tail")+strip(735,930,410,20,"floor-step")+
               strip(900,1390,344,24,"floor-step")+strip(1350,1490,410,20,"floor-step"))
        horizon=[{**item,"x":1050-ASSETS[item["image"]].width//2} for item in backgrounds]
        pack_ora(args.editor/"r2-bridge.ora",horizon+scenery+decks,600,900)
        for key,layers in pair.items():
            floor=strip(2100,3100,474,66,art["ground"]["hall" if key=="wood" else "burnt"])
            pack_ora(args.editor/("hall-"+key+".ora"),layers[:-1]+floor+layers[-1:],2100,1000)
    print(len(slices),"native PNG modules; both hall states share",len(pair["wood"]),"placement IDs.")


if __name__=="__main__":
    main()
