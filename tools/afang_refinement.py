"""M3.2 native pixel layers. Coordinates here are in the local room frame."""
import io
from math import sin, cos, pi
from random import Random
from xml.etree.ElementTree import fromstring
from zipfile import ZipFile
from PIL import Image, ImageDraw, ImageChops, ImageColor, ImageOps

rng = Random(105)
N = Image.Resampling.NEAREST
clear = (0,0,0,0)


def blank(w,h):
    return Image.new("RGBA",(w,h))


def layers(folder,key):
    if not folder:
        return {}
    with ZipFile(folder/(key+".ora")) as z:
        return {e.get("name"):Image.open(io.BytesIO(z.read(e.get("src")))).convert("RGBA")
                for e in fromstring(z.read("stack.xml")).iter("layer")}


def color(c):
    return ImageColor.getrgb("#"+c.lstrip("#")) if isinstance(c,str) else c


def mix(a,b,k):
    return tuple(round(x+(y-x)*min(1,max(0,k))) for x,y in zip(color(a),color(b)))


def ramp(im,top,bottom,stops):
    d=ImageDraw.Draw(im)
    for y in range(top,bottom):
        t=(y-top)*(len(stops)-1)/(bottom-top)
        i=int(t)
        d.line((0,y,im.width,y),mix(stops[i],stops[i+1],int((t-i)*20)/20))


def glow(im,x,y,w,h,c,strength=200):
    a=Image.radial_gradient("L").resize((2*w,2*h)).point(
        lambda v: round(strength*max(0,1-v/178)**1.7))
    light=Image.new("RGBA",a.size,color(c))
    light.putalpha(a)
    im.alpha_composite(light,(x-w,y-h))


def patina(im,n=9):
    # Sparse 1–4px brush marks. Never add alpha around a silhouette.
    a=im.getchannel("A")
    d=ImageDraw.Draw(im)
    for _ in range(im.width*im.height//n):
        x,y=rng.randrange(im.width),rng.randrange(im.height)
        c=im.getpixel((x,y))
        if not c[3]: continue
        v=rng.choice([-10,-6,5,8])
        d.line((x,y,x+rng.randrange(4),y),tuple(max(0,min(255,t+v)) for t in c[:3]))
    im.putalpha(a)
    return im


def fret(d,x,y,c):
    d.line((x,y+8,x,y,x+8,y,x+8,y+6,x+3,y+6,x+3,y+3,x+5,y+3),c)
    d.line((x+2,y+8,x+10,y+8,x+10,y),c)


def skies(b):
    im=blank(1000,474)
    ramp(im,0,474,["413e43","827b72","423834","272123","573e32"] if b else
         ["120f14","301a19","392020","261a20","714334"])
    d=ImageDraw.Draw(im)
    if b:
        glow(im,369,42,305,232,"f9e5c3",238)
        for i in range(750):
            x,y=rng.randrange(1000),rng.randrange(220)
            w=rng.randrange(6,75)
            if x<210 or x>590: continue
            c=mix(im.getpixel((x,y)),rng.choice(["413a38","efe4d3"]),.015)
            d.ellipse((x,y,x+w,y+w//5),c)
        for x in [115,248,470,528,843]:
            d.line((x,290,x+32,127,x+31,98),fill="#403737",width=9)
        d.line((20,103,460,159,537,161,806,92),fill="#3b3333",width=9)
        for x in (220,365,413,540,735,819):
            glow(im,x,367,140,115,"e05522",180)
    for x in [0,93,185,277,630,722,814,906]:
        y=214 if b else 181
        if b and 150<x<350: continue
        d.rectangle((x,y,x+88,414),"#261c1f" if not b else "#241f22")
        for j in range(8):
            u=x+7+10*j
            d.rectangle((u,y+9,u+7,374),"#633427" if not b else "#372b29")
            for k in range(y+14,370,12):
                d.line((u,k,u+4,k+5,u+8,k,u+4,k-6,u,k),"#372022" if not b else "#241f22")
        for k in (y+3,304,381,402):
            d.rectangle((x,k,x+89,k+4),"#191619")
            d.line((x,k,x+89,k),"#794533" if not b else "#513125")
    for x in (108,238,736,855):
        glow(im,x,371,129,195,"ff882b" if b else "ffb64c",145)
        d.rectangle((x-2,381,x+2,427),"#291e1a")
        d.rectangle((x-11,424,x+11,429),"#2a1e19")
        if not b:
            d.rectangle((x-6,361,x+6,382),"#d38136",outline="#291e1a",width=2)
            d.rectangle((x-2,364,x+2,378),"#ffeb95")
            d.polygon([(x-11,361),(x,354),(x+11,361)],"#251c1c")
    for y,w in [(415,1000),(436,1000),(454,1000)]:
        d.line((0,y,w,y),"#2d2120",3)
        d.line((0,y+2,w,y+2),"#875840" if not b else "#695345")
    glow(im,500,457,410,105,"ffc076" if not b else "d8ab8a",209 if not b else 134)
    return patina(im)


def beams(b,upper):
    im=blank(1000,114 if upper else 86)
    d=ImageDraw.Draw(im)
    wood=["#150f12","#301919","#532721","#8a4930","#be7946"]
    soot=["#151418","#221f20","#322b2a","#493933","#765242"]
    c=soot if b else wood
    if upper:
        d.rectangle((0,0,999,88),c[0])
        for x in range(-66,1090,44):
            u=x+(500-x)//8
            d.polygon([(x,0),(x+16,0),(u+10,89),(u,89)],c[1])
            d.line((x+16,0,u+10,89),c[2],2)
    else:
        d.rectangle((0,0,999,47),c[1])
        for x in range(0,1000,17):
            d.line((x,0,x,54),c[0],6)
    for y,h in ([(11,33),(83,23)] if upper else [(15,19),(51,23)]):
        d.rectangle((0,y,1000,y+h),c[0])
        d.rectangle((0,y+2,1000,y+h-6),c[2])
        d.rectangle((0,y+4,1000,y+h-8),c[1])
        d.line((0,y+h-4,999,y+h-4),c[3],2)
        for x in range(0,998,11):
            if x%250<61 or x%250>190:
                fret(d,x,y+5,c[3])
        for x in (50,203,306,694,797,950):
            for k in range(4):
                w=46-9*k
                t=y+h+k*7
                d.rectangle((x-w,t,x+w,t+7),c[0])
                d.line((x-w+1,t+2,x+w-1,t+2),c[3],2)
    if b:
        # Asymmetric roof failure, one continuous cut across two spans.
        if upper:
            path=[(201,-1),(236,22),(196,26),(251,41),(258,70),(287,82),(259,107),(306,99),
                  (294,116),(478,116),(491,89),(447,74),(541,63),(497,51),(586,30),(533,25),(601,-1)]
        else:
            path=[(275,-1),(343,22),(293,19),(314,24),(257,57),(300,52),(262,87),
                  (404,87),(411,64),(469,47),(423,48),(500,13),(453,14),(481,-1)]
        d.polygon(path,clear)
        for x,y,sign in [(235,33,-1),(530,34,1),(481,89,1)] if upper else [(294,53,-1),(446,29,1)]:
            d.polygon([(x,y),(x-27*sign,y+5),(x+19*sign,y+12),(x+47*sign,y+10)],"#4f3326")
            d.line((x,y+7,x+36*sign,y+10),"#b95025",2)
        for x in (82,674,839):
            d.polygon([(x,0),(x+6,18),(x-5,19),(x+4,31),(x-16,48)],clear)
    return patina(im,6)


def panel(b):
    light=blank(358,236)
    ramp(light,0,236,["393033","80452b","d9692a"] if b else ["87522c","ecb765","fff2bc","aa6334"])
    glow(light,183,140,224,190,"ffb23e" if b else "fffdea",255)
    if b:
        d=ImageDraw.Draw(light)
        for x in range(0,358,3):
            y=round(172+9*sin(x*.12)+17*sin(x*.042)+rng.randrange(17))
            d.line((x,y,x,236),"#392126",5)
        for i in range(12):
            x=rng.randrange(358)
            d.line((x,225,x+rng.randrange(-45,36),rng.randrange(120,210)),"#281f21",rng.randrange(4,10))
        d.line((11,94,141,162,246,124,285,134,358,78),"#39292a",6)
        glow(light,142,168,102,82,"f75d20",170)
        glow(light,277,132,98,104,"ec4c1c",105)
    cloth,trim=blank(320,199),blank(320,199)
    d=ImageDraw.Draw(cloth)
    ink=ImageDraw.Draw(trim)
    for x in range(320):
        t=x/320
        top=int(7*sin(t*pi)+2*sin(8*pi*t))
        bottom=int(183+11*sin(t*pi)+3*sin(t*24))
        k=.4*sin(x*.17)+.26*cos(x*.47)+.3*sin(x*.07)
        if b:
            bottom-=int(22+12*sin(x*.12)+6*sin(x*.33)+rng.randrange(8)+103*max(0,1-abs(x-129)/52)+58*max(0,1-abs(x-242)/30))
        c=mix("281e21" if b else "a46842","744335" if b else "fbe2ad",.5+.42*k)
        d.line((x,top,x,bottom),(*c,220 if b else 98))
        if b:
            d.line((x,bottom,x,bottom+rng.randrange(1,7)),rng.choice(["#382221","#c45a24","#763624"]))
        else:
            ink.line((x,bottom-2,x,bottom),"#8e522b")
    for x in range(5,307,11):
        for y in [8+round(7*sin(x/100)),167+round(11*sin(x/100))]:
            fret(ink,x,y,(118,61,29,188))
    for x in [6,304]:
        for y in range(20,170,10):
            fret(ink,x,y,(123,66,26,167))
    for flip in [False,True]:
        side=blank(320,199)
        s=ImageDraw.Draw(side)
        for y,sign in [(21,1),(170,-1)]:
            for k in [0,5,11]:
                s.line((16,y+sign*(43-k),62-k,y),fill="#a56737",width=2)
            for i,j,r in [(23,10,7),(36,9,4),(24,24,5),(13,42,4)]:
                s.arc((i-r,y+j*sign-r,i+r,y+j*sign+r),0,321,fill="#9a562b",width=2)
        trim.alpha_composite(side.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if flip else side)
    if b:
        for x,y,w,h in [(51,78,29,67),(90,38,11,24),(147,4,26,45),(200,105,29,48),(251,50,14,29),(287,66,25,75)]:
            d.polygon([(x,y),(x+w//2,y-6),(x+w,y+9),(x+w-5,y+19),(x+w,y+h-11),(x+w//2,y+h),(x,y+h-9),(x+3,y+16)],clear)
        trim.putalpha(ImageChops.multiply(trim.getchannel("A"),cloth.getchannel("A")).point(lambda a:a//3))
    return light,patina(cloth),trim


def tone(im,dark,bright):
    out=ImageOps.colorize(im.convert("L"),"#"+dark,"#"+bright,blackpoint=36,whitepoint=186).convert("RGBA")
    out.putalpha(im.getchannel("A"))
    return out


def hall(assets,emit,pair,place,sources):
    for key in ("wood","burnt"):
        b=key=="burnt"
        base=layers(sources,"hall-"+key)
        items=pair[key]
        def old(name):
            return base.get(name,assets[next(i["image"] for i in items if i["id"]==name)])
        for tag,frame,n in [("wall",skies(b),5),("roof",beams(b,False),4),("overhead",beams(b,True),4)]:
            for i in range(n):
                item=next(r for r in items if r["id"]==tag+"-"+str(i))
                w=1000//n
                item["image"]+=("-"+str(i) if i else "")
                emit(item["image"],frame.crop((w*i,0,w*(i+1),frame.height)))
        light,cloth,trim=panel(b)
        emit("hall-backlight-"+key,light)
        emit("hall-curtain-"+key,cloth)
        emit("hall-trim-"+key,trim)
        ix=next(i for i,r in enumerate(items) if r["id"]=="curtain")
        items.insert(ix+1,place("hall-trim-"+key,2440,188,"trim"))
        # Keep the original bases and dais geometry. Break only the tops.
        for i in range(6):
            pillar=tone(old("pillar-"+str(i)),"131114" if b else "1c0f14","574237" if b else "a35229")
            d=ImageDraw.Draw(pillar)
            for j in range(12):
                y=29+j*22
                d.line((15,y,15,y+16),"#473633" if b else "#ab5d34")
            for y in [20,263,282]:
                d.rectangle((9,y,42,y+4),"#25171b")
                d.line((9,y,42,y),"#8f4c2a" if b else "#e6a458",2)
                fret(d,21,y+4,"#6c3828" if b else "#b47436")
            if b:
                h=[21,121,173,46,0,27][i]
                if h:
                    d.polygon([(0,-1),(52,-1),(52,h+22),(38,h+12),(35,h+35),(26,h),(20,h+31),(13,h+1),(0,h+9)],clear)
                    d.line((26,h,30,h+23,35,h+35),"#b54e20")
                for j in range(10):
                    x=rng.randint(14,32);y=rng.randint(h+37,289)
                    d.line((x,y,x+3,y+4,x-2,y+16),rng.choice(["#161213","#251416","#713420"]))
            name="hall-pillar-"+key+("-"+str(i) if i else "")
            emit(name,patina(pillar))
            next(r for r in items if r["id"]=="pillar-"+str(i))["image"]=name
        dais=tone(old("dais"),"1d1a1c" if b else "2b1516","725246" if b else "b27440")
        d=ImageDraw.Draw(dais)
        for j in range(4):
            d.rectangle((84-j*14,20+j*9,270+j*14,28+j*9),"#31252a" if b else "#502921")
            d.line((84-j*14,20+j*9,270+j*14,20+j*9),"#735242" if b else "#cb8748",2)
        emit("hall-dais-"+key,patina(dais))
        for side in ["left","right"]:
            fabric=blank(120,151)
            d=ImageDraw.Draw(fabric)
            for y in range(151):
                w=int(24+86*(1-y/151)**3+16*abs(y-113)/113)
                x0=int(10*sin(y/64))
                for x in range(w):
                    lum=.42+.3*cos(x/w*32-y*.019)+.25*sin(x/w*12)
                    d.point((x+x0,y),mix("120f13" if b else "210d14","482522" if b else "922c1f",lum))
                d.point((x0+w,y),"#542c21" if b else "#c58440")
            d.line((9,114,39,110),"#8d5427",6)
            d.line((9,112,39,108),"#ffc262",1)
            if b:
                d.polygon([(0,87),(16,107),(22,53),(27,78),(36,59),(82,66),(85,151),(0,151)],clear)
            if side=="right":fabric=fabric.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            emit("hall-drape-"+("right-" if side=="right" else "")+key,patina(fabric))
        debris=blank(1000,474)
        d=ImageDraw.Draw(debris)
        for i in ([0,1] if not b else [1]):
            for j in range(3):
                y=44+49*j;x=49+j*75
                if b and j==1:continue
                for k in range(5):
                    u=x+4*k;v=y+11*k
                    if i:u=1000-u
                    d.rectangle((u-37+k*5,v,u+37-k*5,v+10),"#221519")
                    d.line((u-36+k*5,v,u+36-k*5,v),"#633324" if b else "#ae6634",2)
        if b:
            for x,y,dx,dy in [(139,37,141,77),(611,31,-131,105),(311,127,54,90),(757,16,56,102),
                              (181,453,176,-50),(903,440,-164,-124),(635,428,126,-25),(83,315,98,113)]:
                d.line((x,y,x+dx,y+dy),"#151318",15)
                d.line((x,y+2,x+dx,y+dy+2),"#372728",4)
                d.line((x+dx,y+dy,x+dx+9,y+dy+1),"#c84b1b",4)
                for off in range(5):
                    u=x+dx+off-4
                    d.line((u,y+dy,u+dx//rng.randint(6,20),y+dy+dy//12),rng.choice(["#191619","#412425","#87341e"]),2)
                d.line((x+dx-2,y+dy,x+dx+3,y+dy-1),"#fba345")
            for _ in range(173):
                x=rng.randrange(42,962);y=rng.randrange(432,473)
                if 365<x<623:continue
                w=rng.randrange(3,29)
                d.polygon([(x,y),(x+w//2,y-w//3),(x+w,y+1)],rng.choice(["#261f22","#412827","#19181c","#54362a"]))
                if rng.random()<.12:d.line((x,y,x+w//3,y-2),"#fa6927",2)
        else:
            for side in [0,1]:
                for j in range(22):
                    pts=[]
                    for x in range(0,241,2):
                        y=round(73+(53+j*2)*sin(x*pi/240)**.75)
                        pts.append((1000-x if side else x,y))
                    d.line(pts,mix("390f17","8b2f23",.5+.45*cos(j*.65)),width=4)
                d.line(pts,"#c48241",2)
        if b:
            d.line((195,65,374,123,450,113),"#1e191b",9)
            for x in [104,202,592,772,871]:
                glow(debris,x,420-x%44,66,85,"ee551d",155)
        # Translucent edge shade over the architecture, below the sprite plane.
        edge=blank(1000,474)
        d=ImageDraw.Draw(edge)
        for x in range(1000):
            k=abs(x-500)/500
            d.line((x,0,x,473),(12,8,18,round((k**1.8)*(125 if not b else 100))))
        debris.alpha_composite(edge)
        # Composite separately so the shade never erases the foreground timbers.
        emit("hall-accents-"+key,debris)
        items.append(place("hall-accents-"+key,2100,0,"accents"))
        floor=tone(assets["floor-"+("burnt" if b else "hall")],"241f23" if b else "28191c","725e51" if b else "a26238")
        d=ImageDraw.Draw(floor)
        d.rectangle((0,0,95,3),"#84634d" if b else "#daa058")
        d.line((0,6,95,6),"#22191c",2)
        if b:
            d.line((0,1,95,1),"#a58568")
        emit("floor-"+("burnt" if b else "hall"),patina(floor,5))
        apron=blank(1000,66)
        d=ImageDraw.Draw(apron)
        for x in range(1000):
            d.line((x,0,x,65),(18,12,17,round(145*abs(x-500)/500)))
        if b:
            for x in [39,161,247,355,648,760,813,919]:
                y=2
                for i in range(rng.randrange(3,10)):
                    u=x+rng.randrange(-19,22);v=y+rng.randrange(3,14)
                    d.line((x,y,u,v),"#1a1516",4)
                    if i<2:d.line((x,y,u,v),"#c95125")
                    x,y=u,v
        smoke=blank(480,120)
        if b:
            for _ in range(49):
                glow(smoke,rng.randint(10,470),rng.randrange(105),rng.randrange(32,100),rng.randrange(13,49),
                     rng.choice(["61544d","d4cdc0","3c3433"]),rng.randrange(90,190))
        emit("hall-smoke-"+key,smoke)
        items.append(place("hall-smoke-"+key,2270,0,"smoke"))
        emit("hall-apron-"+key,apron)
        items.append(place("hall-apron-"+key,2100,474,"floor-shade"))


def refine(assets,emit,pair,place,sources,scenery,backgrounds):
    rng.seed(105)
    hall(assets,emit,pair,place,sources)
    bridge(assets,emit,place,sources,scenery,backgrounds)


def eave(width,h,metal=True):
    im=blank(width,h)
    d=ImageDraw.Draw(im)
    for i in range(width):
        t=abs(i-width/2)/(width/2)
        top=int(h*(.07+.57*min(1,(t/.87)**1.6)-.33*t**13))
        bottom=int(h*(.97-.59*t**6))
        tile=(i+int((i-width/2)*-.2))%8
        c=["#162126","#222b30","#334040","#374441","#263335","#212d33","#172429","#142126"][tile]
        d.line((i,top,i,bottom),c)
        for j in range(top+6,bottom-4,9):d.point((i,j),"#10191d")
        d.line((i,bottom-4,i,bottom-2),"#171a1c")
        d.point((i,bottom-3),"#626255" if i%5 else "#b38a4f")
        d.point((i,bottom),"#daa656" if metal else "#907452")
        d.line((i,top,i,top+1),"#646256")
    for x,s in [(3,1),(width-4,-1)]:
        y=round(h*.34)
        d.polygon([(x,y),(x-s*3,y-10),(x+s*3,y-6),(x+s*6,y+2)],"#161f24")
        d.line((x,y-9,x+s*2,y,x+s*11,y+7),"#c49253")
    return im


def tower(w,h,tiers):
    im=blank(w,h)
    d=ImageDraw.Draw(im)
    # Bracket sets, recessed screens, a larger central opening and a stone plinth.
    foot=h-26
    for j in range(6):
        margin=19-j*3
        d.rectangle((margin,foot+4*j,w-margin,foot+4*j+4),"#745946")
        d.line((margin,foot+4*j,w-margin,foot+4*j),"#c69965")
    for i in range(tiers):
        y=round(i*(h-35)/tiers)
        ww=w-29*(tiers-1-i)
        x=(w-ww)//2
        ht=min(68,round(ww*.29))
        end=foot if i==tiers-1 else round((i+1)*(h-35)/tiers)+32
        a=x+23
        d.rectangle((a,y+ht//2,w-a,end),"#231e1c")
        for u in range(a+3,w-a-5,8):
            if i==tiers-1 and abs(u-w/2)<w*.14:continue
            d.rectangle((u,y+ht+12,u+4,end-5),"#713f28")
            d.line((u+1,y+ht+17,u+1,end-22),"#c78443")
        for n in range(5):
            u=a+round(n*(w-a*2)/4)
            d.rectangle((u-6,y+ht-9,u+5,end),"#211e1b")
            d.rectangle((u-4,y+ht-9,u+2,end),"#723420")
            d.line((u-3,y+ht,u-3,end),"#b36837",2)
            d.rectangle((u-7,end-6,u+6,end),"#4f4539")
            d.line((u-6,end-6,u+6,end-6),"#ae9365",2)
            for k in range(3):
                z=16-k*4
                v=y+ht-7+k*5
                d.rectangle((u-z,v,u+z,v+4),"#52291e")
                d.line((u-z,v,u+z,v),"#ae6133")
        d.rectangle((a-12,y+ht-19,w-a+12,y+ht-6),"#45231c")
        im.alpha_composite(eave(ww,ht),(x,y))
        d.polygon([(x+ww//4,y+3),(x+ww*3//4,y+3),(x+ww*3//4+9,y+ht//3),(x+ww//4-9,y+ht//3)],"#1a2628")
        d.line((x+ww//4,y+3,x+ww*3//4,y+3),"#222726",6)
        for u in (x+ww//4,x+ww*3//4):
            d.rectangle((u-2,y,u+2,y+6),"#d2a05b")
        if i==tiers-1:
            d.rectangle((w//2-13,y+ht,w//2+13,y+ht+13),"#34261d",outline="#b59250")
            for u in (w//2-8,w//2,w//2+8):
                d.polygon([(u,y+ht+2),(u+2,y+ht+6),(u,y+ht+10),(u-2,y+ht+6)],"#d8a855")
    return patina(im)


def pine(d,x,y,h,ink):
    d.line((x,y,x+7,y-h*.48,x-4,y-h*.75,x,y-h),ink,4)
    for i in range(14):
        v=y-h+i*h//17
        a=x+int(h*.044*(i+1)*rng.uniform(.5,1)*(-1)**i)
        d.line((x,v+8,a,v-4),ink,2)
        for _ in range(9):
            u=a+rng.randint(-14,15); k=v+rng.randint(-9,1)
            d.ellipse((u,k,u+rng.randint(7,17),k+rng.randrange(3,9)),ink)


def landscape(assets,emit):
    im=assets["mountain-scroll"].copy()
    ramp(im,0,390,["94b7ad","d7d9ba","f2dcb2","abbe9f","668a78"])
    glow(im,1048,88,374,140,"fff2cb",222)
    d=ImageDraw.Draw(im)
    for i,(base,c,amp) in enumerate([(150,"91ad9e",59),(205,"688f82",92),(300,"467465",115)]):
        y=base
        noise=0
        for x in range(im.width):
            noise=noise*.974+rng.uniform(-2,2)
            y=int(base+amp*(.59*cos(x*.015+i*3.25)+.31*sin(x*.034+i)+.13*sin(x*.09))+noise)
            if i==2:y+=int(69*max(0,1-abs(x-933)/270))
            d.line((x,y,x,390),color(c))
            shift=sin(x*.14)+cos(x*.47)
            for k in range(0,140,5):
                a=x-k//3
                d.line((a,y+k,a-2,y+k+6),mix(c,"b0bea2",.045*(2+shift)+.27*k/140))
        for _ in range(125):
            x=rng.randrange(230,1620);y=rng.randint(base+7,base+77)
            w=rng.randrange(12,39)
            d.line((x,y,x+w,y),mix(im.getpixel((x,y)),"e0dbc2",rng.random()*.22),rng.randrange(1,5))
        for x in [512,716,903,1124,1360]:
            glow(im,x,base+48,202,68,"eee3c9",109)
    emit("mountain-scroll",patina(im,22))
    far=blank(2340,212)
    for x,y,w,h in [(660,85,119,131),(806,30,201,187),(962,118,170,104),(1105,98,90,123),
                    (1237,62,115,160),(1352,4,183,210),(1517,85,131,140)]:
        p=tower(w,h,2 if h>140 else 1)
        p=tone(p,"3f625d","aba680")
        far.alpha_composite(p,(x,y))
    d=ImageDraw.Draw(far)
    for x in range(657,1677,25):
        d.rectangle((x,167,x+3,211),"#445e51")
    d.rectangle((640,162,1700,169),"#465f53")
    for x in [756,944,1214,1460]:
        glow(far,x,203,250,87,"ccd0b0",172)
    far.putalpha(far.getchannel("A").point(lambda a:round(a*.78)))
    emit("distant-palaces",far)


def bridge(assets,emit,place,sources,scenery,backgrounds):
    base=layers(sources,"r2-bridge")
    landscape(assets,emit)
    backgrounds[1]["y"]=122
    emit("ridge-pavilion",tower(218,233,2))
    emit("bridge-gate",tower(138,174,1))
    emit("east-pavilion",tower(214,207,1))
    emit("roof-run",patina(eave(200,48)))
    lake=blank(900,234)
    ramp(lake,0,234,["8bb6a1","9cc5a9","579d8e","31796e","37615c"])
    d=ImageDraw.Draw(lake)
    for n in range(880):
        x=rng.randrange(900);y=rng.randrange(234)
        d.line((x,y,x+rng.randrange(3,53),y),mix(lake.getpixel((x,y)),"eedca7" if n%3 else "214e4c",rng.random()*.42))
    for left in [False,True]:
        for j in range(3):
            line=[(0,200)]
            for x in range(0,412-j*100,3):
                y=int(10+j*28+x*.23+13*sin(x*.033+j)+rng.randrange(3))
                line.append((x if left else 899-x,y))
            line[0]=(0 if left else 899,line[-1][1]+9)
            c=["#618d77","#3a695b","#23453d"][j]
            d.polygon(line,c)
            for u,v in line[1::3]:
                r=rng.randrange(6,21)
                d.ellipse((u-r,v-r,u+r,v+4),mix(c,"9aa565",rng.random()*.18))
            for k in range(56):
                u=rng.randrange(10,397-j*100)
                if not left:u=899-u
                y=line[0][1]+rng.randrange(-4,9)
                d.line((u,y,u+rng.randrange(7,32),y),mix(c,"b7daba",rng.random()*.71))
    for x in (141,396,680):
        glow(lake,x,2,245,66,"d7dabc",178)
    emit("lake",lake)
    trees=blank(900,270)
    d=ImageDraw.Draw(trees)
    for x,y,h in [(16,166,87),(152,143,128),(223,194,97),(269,198,46),(671,132,92),(721,175,144),(878,192,98)]:
        pine(d,x,y,h,"#224238")
    emit("pine-bank",patina(trees))
    scenery[:]=[place("lake",600,306),place("pine-bank",600,180),place("ridge-pavilion",569,177),
                place("bridge-gate",751,236),place("east-pavilion",1329,203)]
    # Carved supports end below the walkway. Leave the centre bay open.
    roof=blank(506,78)
    d=ImageDraw.Draw(roof)
    for i in range(506):
        t=abs(i-253)/253
        a=round(19-18*t**8)
        z=round(61-32*t**9)
        d.line((i,a,i,z),["#152629","#263839","#394241","#47534b","#253538","#1d2c2f"][i%6])
        d.line((i,z-4,i,z),"#1c2325")
        d.point((i,z-1),"#eda659" if i%3 else "#755237")
        d.line((i,a,i,a+2),"#243636")
        if 19<i<487:
            d.line((i,z+1,i,z+11),"#63311e")
            d.point((i,z+9),"#b67439")
    emit("upper-eaves",patina(roof))
    scenery.append(place("upper-eaves",892,209))
    support=base.get("walk-support-915-351",assets["walk-support"]).copy()
    d=ImageDraw.Draw(support)
    d.rectangle((23,5,38,117),"#502e21")
    d.rectangle((24,5,27,117),"#98532d")
    d.rectangle((33,5,38,117),"#271e1b")
    for y in [14,35,104]:
        d.rectangle((20,y,41,y+6),"#403028")
        d.line((20,y,41,y),"#b68148",2)
    for x in [0,61]:
        d.line((x,11,31,44),"#321e17",9)
        d.line((x,14,31,47),"#87522e",2)
    emit("walk-support",support)
    for i,x in enumerate([922,980,1240,1307]):
        scenery.append(place("walk-support",x,355))
        post=blank(30,74)
        d=ImageDraw.Draw(post)
        d.rectangle((8,0,21,74),"#311f18")
        d.rectangle((9,0,14,74),"#9e6037")
        for j in range(3):
            d.rectangle((j*4,2+j*5,29-j*4,6+j*5),"#47271d")
            d.line((j*4,6+j*5,29-j*4,6+j*5),"#be8143")
        emit("upper-post",post)
        scenery.append(place("upper-post",x+16,270))
        if i in [0,3]:scenery.append(place("balcony-flag",x+29,278))
    for start,stop,y in [(600,1500,450),(900,1390,320)]:
        for x in range(start,stop-95,96):
            if y==450 and (x in [696,1272,1368]):continue
            scenery.append(place("bridge-rail",x,y))
    for j in ("head","middle","tail"):
        deck=blank(96,32)
        d=ImageDraw.Draw(deck)
        for y,c in enumerate(["#f6d99a","#d5bd8e","#ab9374","#926e4f","#5a4939","#403932"]):
            d.line((0,y,96,y),c)
        for r in range(2):
            for x in range(-r*16,96,32):
                d.rectangle((x,6+7*r,x+31,12+7*r),"#665a47",outline="#3b3830")
                d.line((x+1,7+r*7,x+30,7+r*7),"#a78b64")
        d.rectangle((0,20,95,21),"#252824")
        emit("bridge-"+j,patina(deck,6))
    pier=blank(44,72)
    d=ImageDraw.Draw(pier)
    for j in range(7):
        w=[22,21,19,15,14,16,18][j]
        y=16+j*5
        d.rectangle((22-w,y,21+w,y+4),"#333831" if j<3 else "#595844")
        d.line((22-w,y,22+w,y),"#94835f")
        d.rectangle((22+w//2,y,22+w,y+4),"#313831")
    for y in range(51,72):
        pier.alpha_composite(pier.crop((0,100-y,44,101-y)),(int(3*sin(y*1.7)),y))
    for y in range(51,72):
        for x in range(44):
            c=pier.getpixel((x,y))
            if c[3]:pier.putpixel((x,y),(*mix(c,"448579",.43+(y-51)*.018),255))
    emit("bridge-pier",pier)
    footing=blank(900,75)
    d=ImageDraw.Draw(footing)
    for side in [False,True]:
        for y in range(64):
            width=round((203 if not side else 151)-y*.55)
            x=900-width if side else 0
            d.line((x,y,x+width,y),mix("a57447","5e4333",y/63))
            if y%11==0:d.line((x,y,x+width,y),"#533b31")
            if y%11==1:d.line((x,y,x+width,y),"#bb925c")
            for i in range(0,width,49):
                u=x+i+(y//11%2)*15;d.point((u,y),"#64432c")
    for u in [51,850]:
        d.rectangle((u-28,9,u+28,63),"#39251f")
        d.pieslice((u-28,1,u+28,33),180,360,"#39251f")
        d.arc((u-32,0,u+32,47),180,358,"#9d7548",3)
        for j in range(-22,23,5):
            d.line((u+j,11,u+j,63),"#6c3826")
            for v in (24,40,56):
                d.point((u+j,v),"#c99549")
        d.line((u,8,u,63),"#1a1917",2)
    emit("abutments",patina(footing))
    scenery.append(place("abutments",600,410))
    for x in (640,804,980,1216,1385):
        scenery.append(place("bridge-pier",x,473))

