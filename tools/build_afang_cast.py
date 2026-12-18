"""Offline palette and pose extraction from the two approved art packs."""
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter, ImageEnhance
import io, json, zipfile, hashlib, sys
src=Path(sys.argv[1]) if len(sys.argv)>1 else Path.home()/'Desktop'
out=Path('static/sprites/afang-cast')
out.mkdir(exist_ok=True)
packs=[zipfile.ZipFile(next(src.glob('*Boss*%s.zip'%i))) for i in (23,24)]
manifest={}
def make(key,prefix,cuts,height,top=0,bottom=270,alt=False,flip=False):
    z=packs[0 if alt else 1]
    file=next(p for p in z.namelist() if Path(p).name.startswith(prefix) and (not prefix.startswith('M') or 'actions' in p))
    data=z.read(file)
    raw=Image.open(io.BytesIO(data)).convert('RGBA')
    parts=[]
    for l,r in zip(cuts,cuts[1:]):
        im=raw.crop((round(raw.width*l/540),int(top*raw.height/270),round(raw.width*r/540),int(bottom*raw.height/270)))
        im.thumbnail((500,460))
        R,G,B,A=im.split()
        mask=ImageChops.darker(A,ImageChops.darker(ImageChops.lighter(R,B).point(lambda v:255 if v>14 else 0),ImageChops.darker(R,B).point(lambda v:255 if v<181 else 0)))
        mask=mask.filter(ImageFilter.MedianFilter(5))
        # Discard disconnected neighbours across the pose cuts before downsampling.
        px=mask.load(); seen=set(); groups=[]
        for yy in range(mask.height):
            for xx in range(mask.width):
                if not px[xx,yy] or (xx,yy) in seen:continue
                queue=[(xx,yy)];seen.add(queue[0])
                for x0,y0 in queue:
                    for pt in ((x0+1,y0),(x0-1,y0),(x0,y0-1),(x0,y0+1)):
                        if 0<=pt[0]<mask.width and 0<=pt[1]<mask.height and px[pt] and pt not in seen:
                            seen.add(pt);queue.append(pt)
                groups.append(queue)
        for group in sorted(groups,key=len,reverse=True)[1:]:
            if len(group)<130 or min(x for x,y in group)<2 or max(x for x,y in group)>=mask.width-2:
                for pt in group:px[pt]=0
        im.putalpha(mask)
        im=im.crop(mask.getbbox())
        w=round(im.width*height/im.height)
        im=im.resize((w,height),Image.Resampling.LANCZOS)
        a=im.getchannel('A').point(lambda v:255 if v>156 else 0)
        colors=ImageEnhance.Color(ImageEnhance.Brightness(im.convert("RGB")).enhance(1.32)).enhance(1.18)
        colors=colors.quantize(38,dither=Image.Dither.NONE).convert('RGBA')
        # Rebuild the outer 1px edge in ink rather than retaining the pale matte.
        edge=ImageChops.subtract(a,a.filter(ImageFilter.MinFilter(3)))
        border=Image.new('RGB',colors.size,'#573537')
        bright=colors.convert('L').point(lambda v:255 if v>167 else 0)
        colors.paste(border,(0,0),ImageChops.darker(edge,bright))
        colors.putalpha(a)
        if flip:colors=colors.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        parts.append(colors)
    width=max(i.width for i in parts)+4
    sheet=Image.new('RGBA',(width*len(parts),height+2))
    for j,i in enumerate(parts):
        x=j*width+(width-i.width)//2
        mask=Image.new('L',(i.width+2,height+2));mask.paste(i.getchannel('A'),(1,1))
        sheet.paste('#261820',(x-1,0,x+i.width+1,height+2),mask.filter(ImageFilter.MaxFilter(3)))
        sheet.paste(i,(x,1),i)
    sheet.save(out/(key+'.png'))
    manifest[key]=dict(source=file,sha256=hashlib.sha256(data).hexdigest(),w=width,h=height+2,n=len(parts))
make('guard','M01',[0,89,172,259,351,438,540],78,61,204)
make('archer','M02',[0,86,177,271,357,441,540],73,50,212)
make('puppet','M03',[0,75,151,235,357,436,540],76,49,218)
make('dance','M04',[0,69,146,249,351,443,540],82,65,203)
make('drum','M05',[0,91,175,265,355,446,540],108,62,204)
make('king','A01',[0,141,237,408,540],151,42,230,True)
make('raise','A02',[0,103,211,317,428,540],151,25,235)
make('gift','A05',[0,105,211,321,433,540],151,28,231)
make('maid','A04',[0,108,215,328,435,540],80,30,232)
make('tail','A06',[0,119,330,540],151,0,139,True)
make('coil','A09',[0,108],180,68,255)
make('lift','A09',[162,281],184,0,160)
make('snake','B10',[0,540],198)
make('rush','A07',[0,89,168,252,345,450,540],114,87,182)
make('ring','A10',[0,89,173,265,356,451,540],195,50,228)
make('gem','C04',[0,184],20,42,140,True)
(out/'cast.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf8')

