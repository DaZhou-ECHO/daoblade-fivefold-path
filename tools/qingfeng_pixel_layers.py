"""Hard-edged Qingfeng body layers and editable OpenRaster export."""
from functools import lru_cache
from io import BytesIO
from math import hypot
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

from PIL import Image, ImageDraw

SIZE = (64, 96)
INK = "#17161a"
FAR = "#25273a"
INDIGO = "#343951"
CLOTH = "#444963"
EDGE = "#626988"
CUFF = "#89664e"
SKIN = "#c19879"
LIGHT = "#e1be9f"
SASH = "#662e34"
BOOT = "#252735"
BOOT_LIGHT = "#494b60"


def limb(draw, joints, widths, fill):
    """Taper a pixel polygon at each joint, retaining a rounded one-pixel corner."""
    for a, b, wa, wb in zip(joints, joints[1:], widths, widths[1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        length = hypot(dx, dy)
        if length == 0:
            continue
        nx, ny = -dy / length, dx / length
        corners = [(round(x + nx*w), round(y + ny*w))
                   for (x,y),w in ((a,wa),(b,wb),(b,-wb),(a,-wa))]
        draw.polygon(corners, fill=fill, outline=INK)
    for (x,y), w in zip(joints[1:-1], widths[1:-1]):
        draw.rectangle((x-w+1,y-w+1,x+w-1,y+w-1), fill=fill)


@lru_cache(maxsize=4)
def head_pixels(size, rgba):
    head = Image.frombytes("RGBA",size,rgba)
    colors = sorted(head.getcolors(),reverse=True)
    palette = [c for _,c in colors if c[3] and c[:3] != (93,83,79)][:19]
    mapping = {c: min(palette,key=lambda ref: sum((a-b)**2 for a,b in zip(c,ref)))
               for _,c in colors if c[3] and c not in palette}
    head.putdata([mapping.get(c,c) for c in head.getdata()])
    return head


def render_layers(pose, head, hand_in_front):
    (hx,hy), (sx,sy), knee, foot, far_knee, far_foot, elbow, hand, _, *off = pose
    off_elbow, wrist = off or ((sx-10,sy+10),(hx-10,hy-1))
    names = ("Far leg", "Far sleeve", "Coat and sash", "Near leg", "Head",
             "Free forearm", "Sword arm")
    layers = {name: Image.new("RGBA", SIZE) for name in names}
    for name, joint, shoe, offset, color in (
        ("Far leg",far_knee,far_foot,-4,FAR), ("Near leg",knee,foot,5,INDIGO)
    ):
        draw = ImageDraw.Draw(layers[name])
        bx,by = shoe
        kx,ky = joint
        limb(draw, [(hx+offset,hy+2),joint,(bx,by-4)], [5,4,3], color)
        draw.polygon([(bx-4,by-5),(bx+2,by-5),(bx+5,by-2),
                      (bx+5,by),(bx-4,by)], fill=BOOT, outline=INK)
        draw.line([(bx-2,by-4),(bx+1,by-4),(bx+3,by-2)],
                  fill=BOOT_LIGHT)
        if offset > 0:
            draw.line([(kx+1,ky-4),(kx+1,ky),(kx-1,ky+3)],fill=CLOTH)

    far = ImageDraw.Draw(layers["Far sleeve"])
    limb(far,[(sx-6,sy+1),off_elbow],[4,3],FAR)
    arm = ImageDraw.Draw(layers["Free forearm"]) if hand_in_front else far
    wx,wy = wrist
    ox,oy = off_elbow
    length = max(hypot(wx-ox,wy-oy),1)
    cuff = (round(wx-3*(wx-ox)/length),round(wy-3*(wy-oy)/length))
    limb(arm,[off_elbow,cuff,wrist],[3,2,1],CLOTH if hand_in_front else INDIGO)
    arm.line([(ox,oy),(cuff[0],cuff[1])], fill=EDGE if hand_in_front else CLOTH)
    arm.rectangle((wx-2,wy-2,wx+2,wy+1),fill=INK)
    arm.rectangle((wx-1,wy-2,wx+1,wy),fill=SKIN)
    arm.point((wx,wy-1),fill=LIGHT)
    arm.point(cuff,fill=CUFF)

    coat = ImageDraw.Draw(layers["Coat and sash"])
    coat.polygon([(sx-8,sy-5),(sx+7,sy-5),(hx+8,hy-3),(hx+12,hy+7),
                  (hx+4,hy+10),(hx-1,hy+6),(hx-9,hy+11),(hx-12,hy+7),
                  (hx-7,hy-4)],fill=FAR,outline=INK)
    coat.polygon([(sx-5,sy-3),(sx+5,sy-4),(sx+6,sy+5),(hx+4,hy-4),
                  (hx-6,hy-3),(sx-3,sy+8)],fill=INDIGO)
    coat.line([(sx-4,sy-4),(sx,sy+3),(sx+5,sy-4)],fill=CUFF)
    coat.line([(sx+3,sy+7),(hx+1,hy-9),(hx-2,hy-6)],fill=CLOTH)
    coat.line([(hx-7,hy-3),(hx+7,hy-4)],fill=SASH,width=2)
    coat.line([(hx-7,hy-1),(hx-9,hy+7)],fill=CLOTH)
    coat.line([(hx+5,hy-1),(hx+8,hy+5)],fill=INDIGO)
    coat.point((hx+1,hy-3),fill=CUFF)

    layers["Head"].alpha_composite(head_pixels(head.size,head.tobytes()),(sx-22,sy-26))
    armed = ImageDraw.Draw(layers["Sword arm"])
    x,y = hand
    ex,ey = elbow
    limb(armed,[(sx+4,sy),elbow,hand],[4,3,2],CLOTH)
    armed.line([(sx+5,sy-2),(ex+1,ey-1)],fill=EDGE)
    armed.line([(ex,ey),(x,y)],fill=CUFF,width=2)
    armed.rectangle((x-1,y-1,x+1,y+1),fill=LIGHT)
    armed.point((x-1,y+1),fill=SKIN)
    return layers


def flatten(layers):
    body = Image.new("RGBA", SIZE)
    for layer in layers.values():
        body.alpha_composite(layer)
    return body


def png_bytes(image):
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def export_layers(out, clips):
    for name, frames in clips.items():
        folder = out / name
        folder.mkdir(parents=True,exist_ok=True)
        w,h = SIZE
        size = (w*len(frames),h)
        source = ET.Element("image",w=str(size[0]),h=str(h),name=name,version="0.0.3")
        stack = ET.SubElement(source,"stack")
        sheet = Image.new("RGBA",size)
        with ZipFile(folder/"source.ora","w") as archive:
            archive.writestr("mimetype","image/openraster")
            for i, layer_name in enumerate(reversed(frames[0][0])):
                layer = Image.new("RGBA",size)
                for index, (layers, _) in enumerate(frames):
                    layer.alpha_composite(layers[layer_name],(index*w,0))
                dest = f"data/layer{i}.png"
                ET.SubElement(stack,"layer",{"name":layer_name,"src":dest,"x":"0","y":"0",
                                             "composite-op":"svg:src-over","opacity":"1.0"})
                archive.writestr(dest,png_bytes(layer),compress_type=ZIP_DEFLATED)
            for index, (_, body) in enumerate(frames):
                sheet.alpha_composite(body,(index*w,0))
                body.save(folder/f"{index+1:02d}.png")
            archive.writestr("stack.xml",ET.tostring(source,encoding="utf-8"))
            archive.writestr("mergedimage.png",png_bytes(sheet),compress_type=ZIP_DEFLATED)
