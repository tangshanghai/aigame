"""生成《灵墟疾行》PWA 图标（无需外部素材）。"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

S = 1024  # 2x 超采样


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(len(a)))


def draw_icon():
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    px = img.load()

    # 黄昏天空渐变
    top = (18, 22, 62)
    mid = (72, 48, 116)
    low = (184, 96, 110)
    for y in range(S):
        t = y / S
        if t < 0.55:
            c = lerp(top, mid, t / 0.55)
        elif t < 0.78:
            c = lerp(mid, low, (t - 0.55) / 0.23)
        else:
            c = lerp(low, (44, 34, 78), (t - 0.78) / 0.22)
        for x in range(S):
            # 中心微亮
            dx = (x - S * 0.5) / (S * 0.62)
            glow = max(0.0, 1.0 - dx * dx) * 18
            px[x, y] = (min(255, c[0] + int(glow)), min(255, c[1] + int(glow * 0.8)), min(255, c[2] + int(glow)), 255)

    draw = ImageDraw.Draw(img, "RGBA")

    # 太阳光晕
    sun_cx, sun_cy, sun_r = 735, 335, 150
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for r, a in [(520, 26), (380, 40), (270, 58), (190, 82)]:
        gd.ellipse((sun_cx - r, sun_cy - r, sun_cx + r, sun_cy + r), fill=(255, 186, 110, a))
    glow = glow.filter(ImageFilter.GaussianBlur(46))
    img.alpha_composite(glow)
    draw = ImageDraw.Draw(img, "RGBA")
    draw.ellipse((sun_cx - sun_r, sun_cy - sun_r, sun_cx + sun_r, sun_cy + sun_r), fill=(255, 226, 165, 255))
    draw.ellipse((sun_cx - sun_r + 26, sun_cy - sun_r + 22, sun_cx + sun_r - 34, sun_cy + sun_r - 40), fill=(255, 242, 208, 235))

    # 远山
    def mountain(points, color):
        draw.polygon(points, fill=color)

    mountain([(0, 720), (120, 600), (260, 690), (400, 610), (560, 705), (700, 640), (860, 700), (1024, 615), (1024, 1024), (0, 1024)], (92, 66, 124, 255))
    mountain([(0, 790), (170, 690), (330, 770), (520, 690), (690, 780), (860, 710), (1024, 775), (1024, 1024), (0, 1024)], (62, 46, 98, 255))

    # 云海
    for cy, alpha in [(815, 88), (860, 110), (905, 130)]:
        draw.rounded_rectangle((-80, cy, S + 80, cy + 90), radius=60, fill=(246, 170, 150, alpha))

    # 通往落日的石道
    draw.polygon([(330, 1024), (694, 1024), (585, 812), (439, 812)], fill=(43, 45, 82, 255))
    draw.polygon([(360, 1024), (664, 1024), (574, 812), (450, 812)], fill=(54, 56, 98, 255))
    # 金边与发光边线
    for off, col, w in [(0, (244, 197, 111, 255), 12), (34, (108, 235, 221, 255), 8)]:
        draw.line([(330 + off, 1024), (439 + off * 0.36, 812)], fill=col, width=w)
        draw.line([(694 - off, 1024), (585 - off * 0.36, 812)], fill=col, width=w)
    # 中道金线
    draw.line([(512, 1024), (512, 812)], fill=(244, 197, 111, 190), width=8)
    for (y, half) in [(980, 44), (925, 34), (880, 25), (845, 17)]:
        draw.polygon([(512, y - half * 0.55), (512 + half, y), (512, y + half * 0.55), (512 - half, y)], outline=(108, 235, 221, 220), width=6)

    # 古殿牌坊剪影
    gate_col = (72, 28, 40, 255)
    draw.rectangle((398, 676, 436, 826), fill=gate_col)
    draw.rectangle((588, 676, 626, 826), fill=gate_col)
    draw.rectangle((360, 650, 664, 696), fill=(104, 36, 46, 255))
    draw.rectangle((364, 692, 660, 710), fill=(232, 184, 102, 255))
    draw.polygon([(326, 650), (512, 590), (698, 650)], fill=(31, 78, 89, 255))
    draw.rectangle((484, 712, 540, 770), fill=(28, 28, 54, 255), outline=(232, 184, 102, 255), width=6)
    # 小灯笼
    for lx in (330, 694):
        draw.ellipse((lx - 22, 700, lx + 22, 756), fill=(255, 170, 84, 255))

    # 行书「灵」字
    font_path = Path("C:/Windows/Fonts/STXINGKA.TTF")
    if not font_path.exists():
        font_path = Path("C:/Windows/Fonts/STKAITI.TTF")
    font = ImageFont.truetype(str(font_path), 560)
    text = "灵"
    bbox = draw.textbbox((0, 0), text, font=font, stroke_width=10)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = (S - tw) // 2 - bbox[0]
    ty = 352 - th // 2 - bbox[1] - 30

    # 阴影
    shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.text((tx + 14, ty + 22), text, font=font, fill=(40, 14, 18, 190), stroke_width=12, stroke_fill=(40, 14, 18, 190))
    shadow = shadow.filter(ImageFilter.GaussianBlur(10))
    img.alpha_composite(shadow)
    draw = ImageDraw.Draw(img, "RGBA")

    # 文字遮罩 + 金色渐变
    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    md.text((tx, ty), text, font=font, fill=255, stroke_width=10, stroke_fill=255)

    grad = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gp = grad.load()
    for y in range(S):
        t = max(0.0, min(1.0, (y - 120) / 560))
        if t < 0.45:
            c = lerp((255, 250, 232), (255, 223, 150), t / 0.45)
        else:
            c = lerp((255, 223, 150), (208, 130, 48), (t - 0.45) / 0.55)
        for x in range(S):
            gp[x, y] = (*c, 255)
    img.paste(grad, (0, 0), mask)
    draw = ImageDraw.Draw(img, "RGBA")
    # 字的高光描边
    draw.text((tx, ty), text, font=font, fill=None, stroke_width=6, stroke_fill=(255, 247, 222, 110))

    return img


base = draw_icon().resize((512, 512), Image.LANCZOS)


def rounded_icon(src, radius=104):
    mask = Image.new("L", src.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, src.size[0] - 1, src.size[1] - 1), radius=radius, fill=255)
    out = Image.new("RGBA", src.size, (0, 0, 0, 0))
    out.paste(src, (0, 0), mask)
    return out


any_icon = rounded_icon(base)
any_icon.resize((512, 512), Image.LANCZOS).save(OUT / "icon-512.png")
any_icon.resize((192, 192), Image.LANCZOS).save(OUT / "icon-192.png")
any_icon.resize((180, 180), Image.LANCZOS).save(OUT / "apple-touch-icon.png")

# Maskable：背景铺满、主体缩进安全区
bg = base.resize((512, 512), Image.LANCZOS).copy()
# 用边缘颜色铺底
edge = bg.getpixel((256, 500))
full = Image.new("RGBA", (512, 512), edge[:3] + (255,))
inner = any_icon.resize((430, 430), Image.LANCZOS)
full.alpha_composite(inner, (41, 41))
full.convert("RGB").save(OUT / "icon-maskable-512.png")

print("icons generated:", sorted(p.name for p in OUT.iterdir()))
