"""Compose the two new side chambers from local 105 modules, at game resolution."""
from PIL import Image,ImageDraw,ImageEnhance,ImageOps
from pathlib import Path
import random,math,json
root=Path('static/sprites/afang-v1')
out=Path('static/sprites/afang-cast')
def image(name):return Image.open(root/(name+'.png')).convert('RGBA')
def piece(name,x,y,w=None,h=None,light=1):
 a=image(name)
 if w:a=a.resize((w,h),Image.Resampling.NEAREST)
 if light!=1:a=ImageEnhance.Brightness(a).enhance(light)
 canvas.alpha_composite(a,(x,y))
def rect(x,y,w,h,fill):draw.rectangle((x,y,x+w-1,y+h-1),fill)
def band(y,h):
 for offset,color in [(0,'#241722'),(2,'#9a5633'),(4,'#442523'),(h-4,'#1d171e'),(h-2,'#985738')]:
  rect(0,y+offset,600,h-offset,color)
 for x in range(0,600,18):
  draw.line([(x,y+6),(x+11,y+6),(x+11,y+h-6),(x+5,y+h-6),(x+5,y+9)],fill='#93512f')
def flag(x,y,length):
 draw.polygon([(x,y),(x+40,y),(x+40,y+length),(x+20,y+length-12),(x,y+length)],'#752723')
 for dx in [2,37]:rect(x+dx,y,1,length-4,'#c48742')
 for r in (14,11,5):
  draw.line([(x+20,y+28-r),(x+20+r,y+28),(x+20,y+28+r),(x+20-r,y+28),(x+20,y+28-r)],fill='#ce9c56')
 for dx in [3,36]:rect(x+dx,y+length-4,2,19,'#ba8038')
def pillar(x,y):
 piece('hall-pillar-wood',x,y,49,474-y)
def build(name,w):
 global canvas,draw
 canvas=Image.new('RGBA',(w,474),'#291d22');draw=ImageDraw.Draw(canvas)
 if name=='court':
  rect(0,0,548,474,'#cdb888')
  piece('mountain-scroll',-436,36,1200,330,.9)
  piece('distant-palaces',-272,118,1500,185,.88)
  piece('ridge-pavilion',264,83,199,210,.83)
  piece('east-pavilion',90,172,125,130,.77)
  for y in range(291,474):
   t=(y-291)/183;rect(0,y,548,1,(int(129+45*t),int(76+42*t),int(49+33*t)))
  rng=random.Random(106)
  for i in range(3100):
   x,y=rng.randrange(548),rng.randrange(292,474)
   rect(x,y,rng.randrange(1,12),1,rng.choice(['#945d46','#a97251','#88553e']))
  for x in range(-5,550,100):
   piece('roof-run',x,259,104,35)
   rect(x,290,4,150,'#613328')
  for x in [28,398]:
   piece('hall-wall-wood',x,194,66,265,.8)
   flag(x+14,238,119)
  for i in range(5):
   rect(0,439+i*8,548,8,['#c09564','#624639','#795640','#594136','#3c312b'][i])
  for x in [0,437]:pillar(x,38)
  for x in [-69,181,431]:piece('hall-overhead-wood',x,-40)
  band(61,22)
  for x in [52,369]:flag(x,72,116)
 else:
  for x in [0,200,400]:
   piece('hall-wall-wood',x,0,light=.84)
   piece('hall-overhead-wood',x,30,200,155)
  for x in [96,226,356]:
   rect(x,165,121,225,'#2f1920');rect(x+4,170,113,213,'#c2894e')
   for j in range(80):
    rect(x+7,174+j*2,107,2,(166+j//2,83+j//2,48+j//4))
   for y in [185,355]:
    for k in range(7):draw.polygon([(x+12+k*15,y),(x+17+k*15,y-5),(x+22+k*15,y),(x+17+k*15,y+5)],'#774124')
   for dx in [10,106]:rect(x+dx,196,2,145,'#7d4029')
  for i,x in enumerate([110,244,375]):
   a=Image.open(out/'dance.png');w=a.width//6
   a=a.crop((w*i,0,w*(i+1),a.height))
   shade=Image.new('RGBA',a.size,'#481926');shade.putalpha(a.getchannel('A').point(lambda v:v//2))
   canvas.alpha_composite(shade,(x,287))
  piece('hall-dais-wood',64,374,454,80)
  for x in (16,490):pillar(x,110)
  for x in (-16,170,361):
   piece('hall-drape-wood',x,98,133,164)
   piece('hall-drape-right-wood',x+100,98,122,148)
  for x in (0,250,500):piece('hall-roof-wood',x,0)
  band(84,25)
 canvas.save(out/(name+'.png'))
build('court',548)
build('theatre',582)

