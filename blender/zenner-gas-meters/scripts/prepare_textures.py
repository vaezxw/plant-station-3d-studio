"""Procedural 1024px-2048px vector faceplate & label generator for all 21 Zenner gas meter assets."""

from __future__ import annotations

import math
import os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


STUDIO_ROOT = Path(r"E:\antigravity-projects\个人项目\plant-station-3d-studio")
TEX_DIR = STUDIO_ROOT / "blender" / "zenner-gas-meters" / "textures"

FONT_ZH_BOLD = [
    r"C:\Windows\Fonts\msyhbd.ttc",
    r"C:\Windows\Fonts\simhei.ttf",
    r"C:\Windows\Fonts\msyh.ttc",
]
FONT_ZH_REG = [
    r"C:\Windows\Fonts\msyh.ttc",
    r"C:\Windows\Fonts\simhei.ttf",
]
FONT_EN_BOLD = [
    r"C:\Windows\Fonts\arialbd.ttf",
    r"C:\Windows\Fonts\segoeui.ttf",
]


def load_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def draw_barcode(draw: ImageDraw.ImageDraw, x0: int, y0: int, w: int, h: int, color=(20, 24, 30)) -> None:
    pattern = [
        3, 1, 2, 1, 1, 3, 2, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 1,
        3, 1, 2, 2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 2, 1, 3,
    ]
    total = sum(pattern)
    cx = float(x0)
    unit_w = w / total
    for i, units in enumerate(pattern):
        bw = units * unit_w
        if i % 2 == 0:
            draw.rectangle([round(cx), y0, round(cx + bw), y0 + h], fill=color)
        cx += bw


def draw_qr_matrix(draw: ImageDraw.ImageDraw, x0: int, y0: int, size: int, fg=(16, 20, 26), bg=(248, 250, 252)) -> None:
    draw.rectangle([x0, y0, x0 + size, y0 + size], fill=bg)
    n = 21
    cell = size / n
    # Finder patterns at 3 corners
    def finder(r0: int, c0: int) -> None:
        for r in range(7):
            for c in range(7):
                on = (r in (0, 6) or c in (0, 6)) or (2 <= r <= 4 and 2 <= c <= 4)
                if on:
                    draw.rectangle([round(x0 + (c0 + c) * cell), round(y0 + (r0 + r) * cell),
                                    round(x0 + (c0 + c + 1) * cell), round(y0 + (r0 + r + 1) * cell)], fill=fg)

    finder(0, 0)
    finder(0, n - 7)
    finder(n - 7, 0)
    # Deterministic pseudo-data modules
    for r in range(n):
        for c in range(n):
            if (r < 8 and c < 8) or (r < 8 and c >= n - 8) or (r >= n - 8 and c < 8):
                continue
            if ((r * 7 + c * 13 + r * c) % 11) in (0, 2, 3, 5, 7):
                draw.rectangle([round(x0 + c * cell), round(y0 + r * cell),
                                round(x0 + (c + 1) * cell), round(y0 + (r + 1) * cell)], fill=fg)


def draw_mechanical_drums(
    draw: ImageDraw.ImageDraw,
    x0: int,
    y0: int,
    w: int,
    h: int,
    int_digits: list[str],
    dec_digits: list[str],
    digit_font_size: int,
) -> None:
    """Draw 3D shaded black/red gas meter counter drums."""
    total_digits = len(int_digits) + len(dec_digits)
    draw.rounded_rectangle([x0, y0, x0 + w, y0 + h], radius=max(8, h // 12), fill=(18, 20, 24), outline=(58, 62, 70), width=4)
    pad = 10
    slot_w = (w - pad * 2) / total_digits
    all_digits = [(d, False) for d in int_digits] + [(d, True) for d in dec_digits]
    f_digit = load_font(FONT_EN_BOLD, digit_font_size)

    dec_x0 = int(x0 + pad + len(int_digits) * slot_w) - 3
    draw.rounded_rectangle(
        [dec_x0, y0 + 4, x0 + w - pad + 4, y0 + h - 4],
        radius=max(6, h // 16),
        fill=(186, 30, 26),
        outline=(232, 74, 64),
        width=3,
    )

    for idx, (ch, is_dec) in enumerate(all_digits):
        sx0 = int(x0 + pad + idx * slot_w) + 3
        sx1 = int(x0 + pad + (idx + 1) * slot_w) - 3
        sy0 = y0 + 10
        sy1 = y0 + h - 10

        base_fill = (164, 26, 24) if is_dec else (22, 25, 30)
        hi_fill = (206, 44, 40) if is_dec else (44, 49, 58)
        edge_col = (238, 92, 82) if is_dec else (64, 70, 80)

        draw.rectangle([sx0, sy0, sx1, sy1], fill=base_fill, outline=edge_col, width=2)
        mid_y0 = sy0 + int((sy1 - sy0) * 0.28)
        mid_y1 = sy0 + int((sy1 - sy0) * 0.68)
        draw.rectangle([sx0 + 2, mid_y0, sx1 - 2, mid_y1], fill=hi_fill)

        bbox = draw.textbbox((0, 0), ch, font=f_digit)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        draw.text(((sx0 + sx1 - tw) // 2 - bbox[0], (sy0 + sy1 - th) // 2 - bbox[1]), ch, font=f_digit, fill=(246, 248, 250))

    comma_x = int(x0 + pad + len(int_digits) * slot_w)
    r_dot = max(4, h // 18)
    draw.ellipse([comma_x - r_dot, y0 + h - 14 - r_dot, comma_x + r_dot, y0 + h - 14 + r_dot], fill=(245, 245, 245))


def draw_cmc_badge(draw: ImageDraw.ImageDraw, cx: int, cy: int, w: int, h: int, font) -> None:
    x0, y0, x1, y1 = cx - w // 2, cy - h // 2, cx + w // 2, cy + h // 2
    draw.arc([x0, y0, x1, y1], 0, 360, fill=(25, 30, 38), width=4)
    bbox = draw.textbbox((0, 0), "CMC", font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    draw.text((cx - tw // 2 - bbox[0], cy - th // 2 - bbox[1]), "CMC", font=font, fill=(25, 30, 38))


def draw_lcd_box(
    draw: ImageDraw.ImageDraw,
    x0: int,
    y0: int,
    w: int,
    h: int,
    reading: str,
    top_left_lbl: str,
    top_right_lbl: str,
    digits_size: int = 104,
) -> None:
    draw.rounded_rectangle([x0, y0, x0 + w, y0 + h], radius=24, fill=(190, 194, 186), outline=(238, 240, 234), width=4)
    draw.rounded_rectangle([x0 + 20, y0 + 20, x0 + w - 20, y0 + h - 20], radius=16, fill=(22, 26, 26), outline=(58, 62, 60), width=4)
    draw.rectangle([x0 + 48, y0 + 48, x0 + w - 48, y0 + h - 48], fill=(74, 90, 70))

    f_lbl = load_font(FONT_ZH_REG, max(24, digits_size // 3))
    f_val = load_font(FONT_EN_BOLD, digits_size)
    draw.text((x0 + 76, y0 + 62), top_left_lbl, font=f_lbl, fill=(22, 32, 22))
    rb = draw.textbbox((0, 0), top_right_lbl, font=f_lbl)
    draw.text((x0 + w - 76 - (rb[2] - rb[0]), y0 + 62), top_right_lbl, font=f_lbl, fill=(22, 32, 22))
    vb = draw.textbbox((0, 0), reading, font=f_val)
    vw, vh = vb[2] - vb[0], vb[3] - vb[1]
    draw.text((x0 + (w - vw) // 2 - vb[0], y0 + int(h * 0.62) - vh // 2 - vb[1]), reading, font=f_val, fill=(16, 26, 16))


# ==============================================================================
# Existing 4 Prototype Textures (2048px / 1024px)
# ==============================================================================


def draw_counter_plate(
    filename: str,
    model_str: str,
    title_str: str,
    left_params: list[str],
    mid_params: list[str],
    date_str: str,
    serial_str: str,
    int_digits: list[str],
    dec_digits: list[str],
) -> None:
    """Shared 2048x940 crisp silver nameplate generator for base & module mechanical counters."""
    w, h = 2048, 940
    img = Image.new("RGB", (w, h), (228, 232, 237))
    d = ImageDraw.Draw(img)

    for y in range(h):
        shade = int(226 + 10 * math.sin(y / h * math.pi))
        d.line([(0, y), (w, y)], fill=(shade, shade + 2, shade + 5))
    d.rounded_rectangle([18, 18, w - 19, h - 19], radius=28, outline=(96, 104, 118), width=6)
    d.rounded_rectangle([26, 26, w - 27, h - 27], radius=24, fill=(232, 235, 240))

    f_logo = load_font(FONT_EN_BOLD, 82)
    f_head = load_font(FONT_ZH_BOLD, 58)
    f_param = load_font(FONT_ZH_REG, 34)
    f_cmc = load_font(FONT_EN_BOLD, 32)
    f_serial = load_font(FONT_EN_BOLD, 32)
    f_unit = load_font(FONT_ZH_BOLD, 70)
    f_unit_s = load_font(FONT_ZH_BOLD, 40)
    f_comp = load_font(FONT_ZH_BOLD, 52)

    d.text((135, 52), "ZENNER", font=f_logo, fill=(14, 94, 192))
    d.text((530, 62), f"{model_str}  {title_str}", font=f_head, fill=(22, 26, 34))
    draw_cmc_badge(d, 1745, 98, 140, 66, f_cmc)

    for idx, line in enumerate(left_params[:4]):
        d.text((135, 174 + idx * 54), line, font=f_param, fill=(32, 38, 46))
    for idx, line in enumerate(mid_params[:4]):
        d.text((545, 174 + idx * 54), line, font=f_param, fill=(32, 38, 46))

    d.text((1490, 162), date_str, font=f_serial, fill=(30, 35, 42))
    draw_barcode(d, 1280, 214, 620, 114)
    d.text((1340, 342), serial_str, font=f_serial, fill=(26, 30, 38))

    d.text((88, 558), "×1", font=f_unit_s, fill=(36, 42, 50))
    draw_mechanical_drums(d, 210, 460, 1520, 256, int_digits, dec_digits, digit_font_size=128)
    d.text((1770, 540), "m³", font=f_unit, fill=(20, 24, 30))

    for rx in (52, w - 52):
        d.ellipse([rx - 14, 425 - 14, rx + 14, 425 + 14], fill=(176, 182, 192), outline=(120, 128, 138), width=3)

    comp = "上海真兰仪表科技股份有限公司"
    cb = d.textbbox((0, 0), comp, font=f_comp)
    d.text(((w - (cb[2] - cb[0])) // 2, 772), comp, font=f_comp, fill=(20, 24, 32))
    img.save(TEX_DIR / filename, optimize=True)


def draw_zenner_378_counter() -> None:
    draw_counter_plate(
        "tex_378_counter.png",
        "G2.5S",
        "膜式燃气表",
        ["Qn: 2.5m³/h", "Qmax: 4m³/h", "Qmin: 0.025m³/h", "V: 1.2dm³"],
        ["最大工作压力: 50kPa", "工作温度: -10℃ ~ +40℃", "准确度等级: 1.5级", "执行标准: GB/T 6968-2019"],
        "2025.03.18",
        "No. 2503080168",
        ["0", "0", "0", "0", "0"],
        ["0", "5", "7"],
    )


def draw_zenner_378_ctrl() -> None:
    w, h = 2048, 1680
    beige = (214, 211, 198)
    img = Image.new("RGB", (w, h), beige)
    d = ImageDraw.Draw(img)

    f_zenner = load_font(FONT_EN_BOLD, 92)
    f_title = load_font(FONT_ZH_BOLD, 72)
    f_sub = load_font(FONT_ZH_REG, 46)
    f_comp = load_font(FONT_ZH_BOLD, 68)

    d.text((290, 62), "ZENNER", font=f_zenner, fill=(32, 34, 38))
    draw_lcd_box(d, 395, 224, 1258, 402, "00005.70  m³", "累计用气量", "阀门: 开", digits_size=122)

    btn_cx, btn_cy = 1430, 760
    d.rounded_rectangle([btn_cx - 120, btn_cy - 86, btn_cx + 120, btn_cy + 86], radius=26, fill=(192, 188, 176), outline=(232, 229, 218), width=4)

    pts_seam = [(0, 825), (275, 825), (382, 922), (1666, 922), (1773, 825), (w, 825)]
    d.line(pts_seam, fill=(38, 36, 34), width=8)
    d.line([(px, py + 7) for px, py in pts_seam], fill=(236, 233, 224), width=5)

    lines = [
        ("无线远传膜式燃气表", f_title, 1020, (24, 24, 24)),
        ("（燃气表智能模块 QCM-NB-01）", f_sub, 1138, (40, 40, 40)),
        ("电池型号：LR6 1.5V×4", f_sub, 1226, (34, 34, 34)),
        ("潜在静电电荷危险，见使用说明书", f_sub, 1312, (34, 34, 34)),
        ("上海真兰仪表科技股份有限公司", f_comp, 1456, (20, 22, 24)),
    ]
    for txt, font, y_pos, col in lines:
        bb = d.textbbox((0, 0), txt, font=font)
        d.text(((w - (bb[2] - bb[0])) // 2 - bb[0], y_pos), txt, font=font, fill=col)

    img.save(TEX_DIR / "tex_378_ctrl_front.png", optimize=True)


def draw_zenner_379_front() -> None:
    w, h = 2048, 1280
    abs_white = (234, 238, 243)
    img = Image.new("RGB", (w, h), abs_white)
    d = ImageDraw.Draw(img)

    f_zenner = load_font(FONT_EN_BOLD, 74)
    f_model = load_font(FONT_ZH_BOLD, 54)
    f_sub = load_font(FONT_ZH_REG, 36)
    f_xs = load_font(FONT_ZH_REG, 30)
    f_xs_b = load_font(FONT_ZH_BOLD, 34)
    f_badge = load_font(FONT_EN_BOLD, 28)

    d.line([(1378, 0), (1378, h)], fill=(198, 204, 214), width=5)
    d.line([(1384, 0), (1384, h)], fill=(248, 250, 252), width=3)

    for zy in (110, 1170):
        d.ellipse([235, zy - 46, 327, zy + 46], fill=(224, 228, 234), outline=(190, 196, 206), width=4)
        d.text((266, zy - 24), "Z", font=load_font(FONT_EN_BOLD, 42), fill=(138, 146, 158))

    d.text((370, 62), "ZENNER", font=f_zenner, fill=(24, 28, 34))
    d.text((712, 74), "UG1.6S-NB(III) 超声波燃气表", font=f_model, fill=(24, 28, 34))
    d.text((374, 154), "Qmax: 2.5m³/h   Qmin: 0.016m³/h   Qt: 0.16m³/h   Pmax: 50kPa", font=f_sub, fill=(38, 42, 48))

    draw_lcd_box(d, 408, 232, 810, 256, "00012.68 m³", "工况总气量", "NB-IoT", digits_size=94)

    draw_barcode(d, 448, 520, 490, 74)
    d.text((548, 600), "No. 2502480066", font=load_font(FONT_EN_BOLD, 30), fill=(26, 30, 36))

    d.rounded_rectangle([180, 560, 320, 790], radius=16, fill=(240, 243, 247), outline=(80, 88, 98), width=4)
    d.text((206, 616), "((•))", font=load_font(FONT_EN_BOLD, 44), fill=(36, 40, 48))
    d.text((196, 720), "NB-IoT", font=f_badge, fill=(36, 40, 48))

    d.ellipse([444, 676, 562, 794], fill=(238, 242, 246), outline=(196, 202, 212), width=4)
    d.ellipse([802, 660, 930, 788], fill=(214, 218, 224), outline=(188, 194, 204), width=3)

    d.ellipse([484, 838, 842, 1196], fill=(228, 233, 239), outline=(186, 192, 202), width=5)
    d.ellipse([596, 950, 730, 1084], fill=(24, 28, 32), outline=(88, 94, 104), width=5)

    d.rounded_rectangle([995, 650, 1110, 886], radius=24, fill=(214, 219, 226), outline=(176, 182, 192), width=4)
    d.rounded_rectangle([1030, 718, 1074, 822], radius=12, fill=(22, 25, 30))

    d.rounded_rectangle([1188, 668, 1304, 756], radius=16, outline=(28, 32, 38), width=4)
    d.text((1222, 694), "Ex", font=load_font(FONT_EN_BOLD, 34), fill=(28, 32, 38))
    draw_cmc_badge(d, 1246, 828, 126, 62, load_font(FONT_EN_BOLD, 28))
    d.text((1166, 874), "2025F-088-31", font=load_font(FONT_EN_BOLD, 24), fill=(36, 40, 48))

    for i, line in enumerate(["准确度等级: 1.5级", "工作温度: -25℃ ~ +55℃", "工作电源: DC 6V (LR6×4)", "防护等级: IP65"]):
        d.text((180, 916 + i * 52), line, font=f_xs, fill=(32, 36, 42))
    for i, line in enumerate(["气体介质: 天然气 / 人工煤气", "回转/脉冲当量: 0.01 m³", "防爆标志: Ex ia IIB T4 Gb", "执行标准: GB/T 39841-2020"]):
        d.text((888, 932 + i * 52), line, font=f_xs, fill=(32, 36, 42))
    d.text((878, 1164), "上海真兰仪表科技股份有限公司", font=f_xs_b, fill=(18, 22, 28))

    for ry in (415, 640, 865):
        d.rectangle([1445, ry - 10, 1985, ry + 10], fill=(214, 220, 228))

    img.save(TEX_DIR / "tex_379_front.png", optimize=True)


def draw_zenner_207() -> None:
    cw, ch = 1024, 720
    c_img = Image.new("RGB", (cw, ch), (242, 245, 248))
    cd = ImageDraw.Draw(c_img)
    cd.rounded_rectangle([14, 14, cw - 15, ch - 15], radius=32, fill=(244, 246, 249), outline=(42, 96, 178), width=8)
    cd.text((52, 42), "ZENNER", font=load_font(FONT_EN_BOLD, 60), fill=(20, 90, 184))
    cd.text((332, 54), "G25  膜式燃气表", font=load_font(FONT_ZH_BOLD, 42), fill=(24, 28, 36))
    cd.text((56, 132), "Qmax: 40m³/h   Qmin: 0.25m³/h", font=load_font(FONT_ZH_REG, 30), fill=(40, 46, 54))
    cd.text((56, 178), "V: 12dm³   Pmax: 50kPa   1.5级", font=load_font(FONT_ZH_REG, 30), fill=(40, 46, 54))
    draw_barcode(cd, 600, 136, 356, 72)
    cd.text((628, 218), "No. 2409881026", font=load_font(FONT_EN_BOLD, 28), fill=(32, 38, 46))
    draw_mechanical_drums(cd, 82, 284, 804, 172, ["0", "0", "1", "2", "8"], ["3", "5", "4"], digit_font_size=68)
    cd.text((904, 336), "m³", font=load_font(FONT_ZH_BOLD, 42), fill=(22, 26, 32))
    cd.line([(48, 528), (cw - 48, 528)], fill=(195, 204, 218), width=4)
    cd.text((108, 566), "上海真兰仪表科技股份有限公司", font=load_font(FONT_ZH_BOLD, 38), fill=(26, 32, 42))
    cd.text((260, 634), "2024  CMC  沪制01110112号", font=load_font(FONT_ZH_REG, 30), fill=(68, 74, 84))
    c_img.save(TEX_DIR / "tex_207_meter_counter.png", optimize=True)

    vw, vh = 1024, 1536
    z_blue = (46, 98, 178)
    v_img = Image.new("RGB", (vw, vh), z_blue)
    vd = ImageDraw.Draw(v_img)
    vd.rounded_rectangle([28, 28, vw - 29, 976], radius=48, fill=z_blue, outline=(36, 80, 152), width=8)
    vd.rounded_rectangle([108, 88, vw - 108, 448], radius=24, fill=(242, 245, 248), outline=(28, 66, 134), width=8)
    vd.rectangle([124, 104, 396, 168], fill=(24, 90, 182))
    vd.text((152, 112), "ZENNER", font=load_font(FONT_EN_BOLD, 44), fill=(250, 252, 255))
    vd.text((420, 116), "IC卡智能燃气控制器", font=load_font(FONT_ZH_BOLD, 36), fill=(24, 30, 38))
    vd.text((136, 192), "型号: IC-G25V   工作电压: DC 6V", font=load_font(FONT_ZH_REG, 30), fill=(42, 48, 58))
    draw_barcode(vd, 144, 248, 480, 68)
    vd.text((652, 256), "IP65  Ex ia", font=load_font(FONT_ZH_REG, 30), fill=(36, 42, 50))
    vd.text((184, 352), "上海真兰仪表科技股份有限公司", font=load_font(FONT_ZH_BOLD, 36), fill=(24, 62, 132))
    vd.rounded_rectangle([176, 512, 768, 776], radius=20, fill=(38, 44, 42), outline=(22, 48, 98), width=10)
    vd.rectangle([208, 544, 736, 744], fill=(82, 98, 76))
    vd.text((240, 564), "剩余气量  m³", font=load_font(FONT_ZH_REG, 28), fill=(20, 30, 20))
    vd.text((268, 628), "0128.50", font=load_font(FONT_EN_BOLD, 68), fill=(16, 26, 16))
    vd.ellipse([824, 664, 912, 752], fill=(188, 34, 32), outline=(110, 20, 18), width=6)
    vd.rounded_rectangle([36, 868, vw - 36, vh - 32], radius=48, fill=(214, 210, 196), outline=(168, 164, 148), width=8)
    vd.line([(44, 876), (vw // 2, 844), (vw - 44, 876)], fill=(232, 229, 218), width=10)
    vd.rounded_rectangle([272, 940, vw - 272, 972], radius=12, fill=(138, 134, 120))
    vd.text((336, 1068), "IC卡刷卡 / 电池仓", font=load_font(FONT_ZH_BOLD, 40), fill=(50, 48, 44))
    vd.text((304, 1148), "请将用户卡芯片朝上插入", font=load_font(FONT_ZH_REG, 32), fill=(66, 64, 58))
    vd.rounded_rectangle([392, 1300, vw - 392, 1360], radius=20, fill=(194, 190, 176), outline=(154, 150, 136), width=4)
    vd.text((292, 1412), "ZENNER · 上海真兰仪表", font=load_font(FONT_ZH_REG, 32), fill=(54, 52, 48))
    v_img.save(TEX_DIR / "tex_207_valve_ctrl.png", optimize=True)


def draw_zenner_610() -> None:
    w, h = 2048, 2048
    cx, cy = w * 0.5, h * 0.5
    top_white = (240, 243, 248)
    bot_blue = (13, 88, 218)

    img = Image.new("RGB", (w, h), top_white)
    px = img.load()

    def wave_y(x: int) -> float:
        nx = abs(x - cx) / (w * 0.25)
        if nx >= 1.0:
            return h * 0.486
        drop = 0.5 * (1.0 + math.cos(nx * math.pi))
        return h * (0.486 + 0.148 * drop)

    for x in range(w):
        wy = int(wave_y(x))
        for y in range(wy, h):
            px[x, y] = bot_blue

    d = ImageDraw.Draw(img)
    d.rounded_rectangle([cx - 280, -30, cx + 280, 180], radius=48, fill=(246, 248, 252), outline=(210, 216, 226), width=5)
    f_zn = load_font(FONT_EN_BOLD, 92)
    zb = d.textbbox((0, 0), "ZENNER", font=f_zn)
    d.text((cx - (zb[2] - zb[0]) // 2, 48), "ZENNER", font=f_zn, fill=(18, 24, 32))

    ring_r, ring_w = 186, 24
    ring_box = [cx - ring_r, cy - ring_r, cx + ring_r, cy + ring_r]
    for a0, a1 in [(12, 78), (102, 168), (192, 258), (282, 348)]:
        d.arc(ring_box, a0, a1, fill=(18, 22, 26), width=ring_w)

    btn_box = [1310, 1390, 1646, 1716]
    d.rounded_rectangle(btn_box, radius=42, fill=bot_blue, outline=(12, 20, 34), width=8)
    f_btn = load_font(FONT_ZH_BOLD, 96)
    bb = d.textbbox((0, 0), "自检", font=f_btn)
    d.text(
        ((btn_box[0] + btn_box[2] - (bb[2] - bb[0])) // 2 - bb[0], (btn_box[1] + btn_box[3] - (bb[3] - bb[1])) // 2 - bb[1]),
        "自检",
        font=f_btn,
        fill=(248, 250, 255),
    )

    hole_r = 16
    radii = [430 + i * 54 for i in range(15)]
    for rr in radii:
        count = max(12, round((2.0 * math.pi * rr) / 60))
        for k in range(count):
            ang = (2.0 * math.pi * k) / count
            hx = cx + rr * math.cos(ang)
            hy = cy + rr * math.sin(ang)
            if hx < 105 or hx > w - 105 or hy < 105 or hy > h - 105:
                continue
            dx_c = max(0.0, 410 - hx, hx - (w - 410))
            dy_c = max(0.0, 410 - hy, hy - (h - 410))
            if math.hypot(dx_c, dy_c) > 395:
                continue
            if abs(hx - cx) < 330 and hy < 245:
                continue
            if btn_box[0] - 46 <= hx <= btn_box[2] + 46 and btn_box[1] - 46 <= hy <= btn_box[3] + 46:
                continue
            if 1250 <= hy <= 1465 and 560 <= hx <= 1360:
                continue
            if 1465 <= hy <= 1890 and 620 <= hx <= 995:
                continue
            is_blue_zone = hy >= wave_y(int(hx))
            rim_col = (26, 112, 238) if is_blue_zone else (255, 255, 255)
            pit_col = (5, 26, 78) if is_blue_zone else (174, 182, 194)
            d.ellipse([hx - hole_r, hy - hole_r, hx + hole_r, hy + hole_r], fill=pit_col, outline=rim_col, width=3)

    f_arc = load_font(FONT_ZH_BOLD, 40)
    arc_chars = ["报", "警", "红", " ", "故", "障", "黄", " ", "工", "作", "绿"]
    r_text = 355.0
    for idx, ch in enumerate(arc_chars):
        if ch == " ":
            continue
        ang_deg = 132.0 + (48.0 - 132.0) * (idx / (len(arc_chars) - 1))
        ang_rad = math.radians(ang_deg)
        tx, ty = cx + r_text * math.cos(ang_rad), cy + r_text * math.sin(ang_rad)
        tile = Image.new("RGBA", (96, 96), (0, 0, 0, 0))
        td = ImageDraw.Draw(tile)
        cb = td.textbbox((0, 0), ch, font=f_arc)
        td.text(((96 - (cb[2] - cb[0])) // 2 - cb[0], (96 - (cb[3] - cb[1])) // 2 - cb[1]), ch, font=f_arc, fill=(248, 250, 255, 255))
        rot = tile.rotate(90.0 - ang_deg, resample=Image.Resampling.BICUBIC)
        img.paste(rot, (int(tx - 48), int(ty - 48)), rot)

    d.arc([cx - 405, cy - 405, cx + 405, cy + 405], 44, 136, fill=(235, 245, 255), width=4)
    f_led = load_font(FONT_ZH_BOLD, 44)
    for lx, ly, lcol, label in [(795, 1510, (220, 38, 38), "状态"), (745, 1645, (234, 179, 8), "失效"), (695, 1780, (34, 197, 94), "通讯")]:
        d.ellipse([lx - 22, ly - 22, lx + 22, ly + 22], fill=lcol, outline=(12, 28, 68), width=5)
        d.text((lx + 42, ly - 26), label, font=f_led, fill=(248, 250, 255))
    img.save(TEX_DIR / "tex_610_front.png", optimize=True)


# ==============================================================================
# Remaining 17 Products Vector Textures
# ==============================================================================


def draw_remaining_base_and_commercial_counters() -> None:
    # #197 Wide-Range Base Meter
    draw_counter_plate(
        "tex_197_counter.png", "WG4S", "膜式燃气表",
        ["Qn: 4m³/h", "Qmax: 6m³/h", "Qmin: 0.016m³/h", "V: 1.2dm³"],
        ["最大工作压力: 50kPa", "准确度等级: 1.5级", "工作温度: -25℃ ~ +55℃", "执行标准: GB/T 6968-2019"],
        "2025.11.01", "No. 25110169726",
        ["0", "0", "0", "0", "0"], ["0", "4", "2"],
    )
    # #198 Compact Steel SM Base Meter
    draw_counter_plate(
        "tex_198_counter.png", "G2.5SM(II)", "膜式燃气表",
        ["Qn: 2.5m³/h", "Qmax: 4m³/h", "Qmin: 0.025m³/h", "V: 0.8dm³"],
        ["最大工作压力: 50kPa", "准确度等级: 1.5级", "压力损失: ≤160Pa", "执行标准: GB/T 6968-2019"],
        "2025.11.04", "No. 25110491055",
        ["0", "0", "0", "0", "0"], ["0", "0", "8"],
    )
    # #199 Mechanical Temperature-Compensated Base Meter
    draw_counter_plate(
        "tex_199_counter.png", "G2.5S-JT", "温补燃气表",
        ["Qn: 2.5m³/h", "Qmax: 4m³/h", "Qmin: 0.025m³/h", "Tb: 20℃"],
        ["最大工作压力: 50kPa", "工作温度: -10℃ ~ +40℃", "示值误差(±5℃): ±2%", "执行标准: GB/T 6968-2019"],
        "2025.11.02", "No. 25110178201",
        ["0", "0", "0", "0", "0"], ["0", "0", "6"],
    )
    # #243 Aluminum Case Base Meter
    draw_counter_plate(
        "tex_243_counter.png", "G2.5AM", "铝壳燃气表",
        ["Qn: 2.5m³/h", "Qmax: 4m³/h", "Qmin: 0.025m³/h", "V: 0.8dm³"],
        ["壳体材质: 压铸铝合金", "最大工作压力: 50kPa", "压力损失: ≤160Pa", "执行标准: GB/T 6968-2019"],
        "2025.11.04", "No. 25110491054",
        ["0", "0", "0", "0", "0"], ["0", "0", "4"],
    )
    # #256 Upgrade Base Counter (aluminum-like G2.5AM with external IoT module)
    draw_counter_plate(
        "tex_256_counter.png", "G2.5AM", "膜式燃气表",
        ["Qn: 2.5m³/h", "Qmax: 4m³/h", "Qmin: 0.025m³/h", "V: 0.8dm³"],
        ["最大工作压力: 50kPa", "工作温度: -10℃ ~ +40℃", "准确度等级: 1.5级", "执行标准: GB/T 6968-2019"],
        "2025.09.18", "No. 25420420269",
        ["0", "0", "1", "4", "1"], ["3", "5", "2"],
    )
    # #208 Wide-Range Commercial Base Meter
    draw_counter_plate(
        "tex_208_counter.png", "WG25S(II)", "工商业燃气表",
        ["Qn: 25m³/h", "Qmax: 40m³/h", "Qmin: 0.16m³/h", "Pmax: 50kPa"],
        ["压力损失: ≤300Pa", "准确度等级: 1.5级", "中心距: 335mm", "执行标准: GB/T 6968-2019"],
        "2025.10.22", "No. 25108892014",
        ["0", "0", "0", "2", "8", "5"], ["4", "2"],
    )


def draw_smart_integrated_face(
    filename: str,
    upper_bg: tuple[int, int, int],
    lower_bg: tuple[int, int, int],
    upper_light_text: bool,
    lower_light_text: bool,
    model_str: str,
    subtitle_str: str,
    param_line_1: str,
    param_line_2: str,
    serial_str: str,
    drums_int: list[str],
    drums_dec: list[str],
    lcd_reading: str,
    lcd_lbl_left: str,
    lcd_lbl_right: str,
    flap_title: str,
    flap_sub: str,
    split_arch: bool = True,
    show_ir_left: bool = False,
    show_ic_slot: bool = False,
    drums_top: bool = True,
) -> None:
    """Shared 1536x2048 crisp faceplate for front-mounted smart diaphragm meters."""
    w, h = 1536, 2048
    img = Image.new("RGB", (w, h), upper_bg)
    d = ImageDraw.Draw(img)

    split_y = int(h * 0.64)  # Bottom 36% matches 3D battery/card flap!
    d.rectangle([0, split_y, w, h], fill=lower_bg)
    if split_arch:
        # Smooth upward arch curve matching #233/#202/#204/#205 flip door
        d.chord([80, split_y - 95, w - 80, split_y + 95], 180, 360, fill=lower_bg)
        d.arc([80, split_y - 95, w - 80, split_y + 95], 180, 360, fill=(24, 30, 38), width=7)
        d.line([(0, split_y), (80, split_y)], fill=(24, 30, 38), width=7)
        d.line([(w - 80, split_y), (w, split_y)], fill=(24, 30, 38), width=7)
    else:
        d.line([(0, split_y), (w, split_y)], fill=(24, 30, 38), width=7)

    fg_u = (246, 250, 255) if upper_light_text else (22, 26, 34)
    fg_u_accent = (246, 250, 255) if upper_light_text else (16, 86, 178)
    fg_l = (246, 250, 255) if lower_light_text else (46, 48, 52)

    f_logo = load_font(FONT_EN_BOLD, 66)
    f_mod = load_font(FONT_ZH_BOLD, 42)
    f_p = load_font(FONT_ZH_REG, 30)
    f_s = load_font(FONT_EN_BOLD, 28)

    if not upper_light_text:
        # #233 large white-grey nameplate layout
        d.text((130, 96), "ZENNER", font=f_logo, fill=fg_u_accent)
        d.text((445, 108), f"{model_str} {subtitle_str}", font=f_mod, fill=fg_u)
        d.text((135, 186), param_line_1, font=f_p, fill=fg_u)
        d.text((135, 232), param_line_2, font=f_p, fill=fg_u)
        draw_cmc_badge(d, 1340, 125, 128, 60, load_font(FONT_EN_BOLD, 28))
        draw_mechanical_drums(d, 180, 326, 1070, 165, drums_int, drums_dec, digit_font_size=82)
        d.text((1285, 376), "m³", font=load_font(FONT_ZH_BOLD, 56), fill=fg_u)
        draw_barcode(d, 360, 540, 560, 74)
        d.text((475, 622), serial_str, font=f_s, fill=fg_u)
        comp = "上海真兰仪表科技股份有限公司"
        cb = d.textbbox((0, 0), comp, font=load_font(FONT_ZH_BOLD, 34))
        d.text(((w - (cb[2] - cb[0])) // 2, 690), comp, font=load_font(FONT_ZH_BOLD, 34), fill=fg_u)
    else:
        # White inset counter nameplate framed cleanly in blue upper shell (#203/#202/#204/#205/#206)
        plate_box = [130, 118, w - 130, 685]
        d.rounded_rectangle(plate_box, radius=28, fill=(241, 244, 248), outline=(22, 62, 126), width=8)
        d.text((178, 152), "ZENNER", font=load_font(FONT_EN_BOLD, 56), fill=(18, 92, 184))
        d.text((462, 162), f"{model_str} {subtitle_str}", font=load_font(FONT_ZH_BOLD, 36), fill=(24, 28, 36))
        draw_cmc_badge(d, 1296, 182, 112, 52, load_font(FONT_EN_BOLD, 24))

        if drums_top:
            draw_mechanical_drums(d, 185, 240, 1020, 155, drums_int, drums_dec, digit_font_size=76)
            d.text((1232, 288), "m³", font=load_font(FONT_ZH_BOLD, 50), fill=(24, 28, 36))
            d.text((185, 424), param_line_1, font=load_font(FONT_ZH_REG, 28), fill=(36, 42, 50))
            d.text((185, 468), param_line_2, font=load_font(FONT_ZH_REG, 28), fill=(36, 42, 50))
            draw_barcode(d, 825, 424, 480, 68)
            d.text((905, 502), serial_str, font=load_font(FONT_EN_BOLD, 25), fill=(32, 38, 46))
        else:
            d.text((185, 240), param_line_1, font=load_font(FONT_ZH_REG, 28), fill=(36, 42, 50))
            d.text((185, 286), param_line_2, font=load_font(FONT_ZH_REG, 28), fill=(36, 42, 50))
            draw_barcode(d, 825, 240, 480, 74)
            d.text((905, 324), serial_str, font=load_font(FONT_EN_BOLD, 25), fill=(32, 38, 46))
            draw_mechanical_drums(d, 185, 380, 1020, 158, drums_int, drums_dec, digit_font_size=76)
            d.text((1232, 428), "m³", font=load_font(FONT_ZH_BOLD, 50), fill=(24, 28, 36))

        comp = "上海真兰仪表科技股份有限公司"
        cb = d.textbbox((0, 0), comp, font=load_font(FONT_ZH_BOLD, 34))
        d.text(((w - (cb[2] - cb[0])) // 2, 608), comp, font=load_font(FONT_ZH_BOLD, 34), fill=(24, 58, 124))

    # Optional IR black oval window (#233 left side)
    if show_ir_left:
        d.rounded_rectangle([142, 865, 260, 1015], radius=45, fill=(22, 24, 28), outline=(140, 146, 156), width=5)

    # LCD Screen centered horizontally, positioned cleanly at y=795..1115 (matching 3D button next to it)
    lcd_x0 = 335 if show_ir_left else 245
    draw_lcd_box(d, lcd_x0, 795, 840, 320, lcd_reading, lcd_lbl_left, lcd_lbl_right, digits_size=92)

    # Button socket recess ring on right (x_px ~ 1280, y_px ~ 960 -> matches 3D u=0.833, v_z~0.53)
    d.ellipse([1208, 888, 1352, 1032], fill=upper_bg, outline=(160, 170, 185) if not upper_light_text else (22, 56, 118), width=5)

    # Lower cover flap markings / IC slot
    if show_ic_slot:
        d.rounded_rectangle([390, split_y + 72, w - 390, split_y + 114], radius=14, fill=(142, 138, 126), outline=(92, 88, 78), width=4)

    f_ft = load_font(FONT_ZH_BOLD, 54)
    f_fs = load_font(FONT_ZH_REG, 36)
    tb = d.textbbox((0, 0), flap_title, font=f_ft)
    d.text(((w - (tb[2] - tb[0])) // 2, split_y + 210), flap_title, font=f_ft, fill=fg_l)
    sb = d.textbbox((0, 0), flap_sub, font=f_fs)
    d.text(((w - (sb[2] - sb[0])) // 2, split_y + 305), flap_sub, font=f_fs, fill=fg_l)

    comp_l = "ZENNER · 上海真兰仪表"
    clb = d.textbbox((0, 0), comp_l, font=f_fs)
    d.text(((w - (clb[2] - clb[0])) // 2, h - 140), comp_l, font=f_fs, fill=fg_l)

    img.save(TEX_DIR / filename, optimize=True)


def draw_remaining_smart_and_special_faces() -> None:
    # #233 NB-IoT Grey-White Full Front (purple button)
    draw_smart_integrated_face(
        "tex_233_front.png", (230, 230, 224), (218, 216, 208), False, False,
        "IG2.5S-G", "NB-IoT 燃气表", "Qmax: 4m³/h  Qmin: 0.025m³/h", "Pmax: 50kPa  V: 1.2dm³  1.5级",
        "No. 25025100001008", ["0", "0", "0", "0", "0"], ["1", "0", "8"],
        "00001.08 m³", "当前余额", "NB在线", "NB-IoT 物联网电池仓", "工作电压: DC 6V (LR6×4)",
        split_arch=True, show_ir_left=True, show_ic_slot=False,
    )
    # #203 SM/AM Compact Smart Meter (blue upper + beige lower flap, red button)
    draw_smart_integrated_face(
        "tex_203_front.png", (46, 98, 178), (220, 217, 206), True, False,
        "IG2.5SM-G", "物联网燃气表", "Qmax: 4m³/h  Qmin: 0.025m³/h", "Pmax: 50kPa  V: 0.8dm³  1.5级",
        "No. 2510491004", ["0", "0", "0", "0", "0"], ["0", "8", "5"],
        "00000.85 m³", "累计用气", "阀门: 开", "智能通信与电池仓", "电池型号: 4节5号碱性电池",
        split_arch=False, show_ir_left=False, show_ic_slot=False, drums_top=True,
    )
    # #202 GPRS IoT Meter (blue upper + arched beige lower flap, green button)
    draw_smart_integrated_face(
        "tex_202_front.png", (48, 102, 182), (220, 217, 207), True, False,
        "IG2.5S-GI", "GPRS 燃气表", "Qmax: 4m³/h  Qmin: 0.025m³/h", "Pmax: 50kPa  V: 1.2dm³  1.5级",
        "No. 25173188205", ["0", "0", "0", "0", "1"], ["3", "4", "0"],
        "00001.34 m³", "GPRS 远传", "信号良", "无线远传电池仓", "GPRS / 干簧管双脉冲采样",
        split_arch=True, show_ir_left=False, show_ic_slot=False, drums_top=False,
    )
    # #204 LoRa Meter (blue upper + iconic bright yellow lower flap, red button)
    draw_smart_integrated_face(
        "tex_204_front.png", (48, 102, 182), (248, 202, 21), True, False,
        "IG2.5S-WI", "LoRa 燃气表", "Qmax: 4m³/h  Qmin: 0.025m³/h", "Pmax: 50kPa  V: 1.2dm³  1.5级",
        "No. 25190832110", ["0", "0", "0", "0", "1"], ["3", "8", "2"],
        "00001.38 m³", "LoRaWAN", "阀门: 开", "LoRa 扩频无线电池仓", "工作频率 470~510MHz",
        split_arch=True, show_ir_left=False, show_ic_slot=False, drums_top=False,
    )
    # #205 Residential IC Card (CPU Card) Meter (blue upper + arched beige IC slot cover, red button)
    draw_smart_integrated_face(
        "tex_205_front.png", (48, 102, 182), (224, 221, 210), True, False,
        "IG2.5S", "IC卡智能燃气表", "Qmax: 4m³/h  Qmin: 0.025m³/h", "Pmax: 50kPa  V: 1.2dm³  1.5级",
        "No. 25180614902", ["0", "0", "0", "1", "1"], ["2", "7", "0"],
        "00002.20 m³", "剩余气量", "CPU卡", "IC卡 / CPU卡读卡仓", "请将CPU卡芯片朝上插入",
        split_arch=True, show_ir_left=False, show_ic_slot=True, drums_top=True,
    )
    # #206 Commercial IoT Meter Control Box (compact module mounted on large commercial tank)
    draw_smart_integrated_face(
        "tex_206_front.png", (46, 98, 178), (222, 219, 209), True, False,
        "IG16S(II)", "工商业物联网", "Qmax: 25m³/h  Qmin: 0.16m³/h", "Pmax: 30kPa  V: 6.0dm³  1.5级",
        "No. 25168831045", ["0", "0", "0", "0", "8"], ["3", "2", "0"],
        "00008.32 m³", "工商业远传", "阀门: 开", "工商业物联网电源仓", "双锂电 / 外部DC6V",
        split_arch=False, show_ir_left=False, show_ic_slot=False, drums_top=True,
    )

    # #256 Side-mounted Blue NB-IoT Upgrade Add-on Box (1024 x 640)
    mw, mh = 1024, 640
    m_blue = (38, 98, 192)
    m_img = Image.new("RGB", (mw, mh), m_blue)
    md = ImageDraw.Draw(m_img)
    md.rounded_rectangle([18, 18, mw - 19, mh - 19], radius=36, fill=(44, 108, 206), outline=(24, 68, 146), width=8)
    md.rounded_rectangle([54, 46, 560, 142], radius=16, fill=(238, 242, 248))
    md.text((76, 62), "ZENNER  NB-IoT", font=load_font(FONT_EN_BOLD, 44), fill=(18, 78, 174))
    md.text((62, 182), "外挂式物联网远传模组", font=load_font(FONT_ZH_BOLD, 34), fill=(246, 250, 255))
    md.text((62, 236), "型号: ZR-AMR-N01   DC 3.6V", font=load_font(FONT_ZH_BOLD, 28), fill=(224, 236, 252))
    draw_barcode(md, 62, 310, 480, 96, color=(240, 246, 255))
    md.text((132, 422), "No. 1980303153", font=load_font(FONT_EN_BOLD, 34), fill=(246, 250, 255))
    draw_qr_matrix(md, 635, 225, 310)
    md.ellipse([805, 58, 905, 158], fill=(32, 82, 166), outline=(22, 58, 124), width=5)
    md.text((62, 520), "上海真兰仪表科技股份有限公司", font=load_font(FONT_ZH_BOLD, 36), fill=(246, 250, 255))
    m_img.save(TEX_DIR / "tex_256_module.png", optimize=True)

    # #380 Commercial Ultrasonic Gas Meter Wide Electronics Panel (2048 x 1152)
    uw, uh = 2048, 1152
    u_white = (232, 236, 242)
    u_blue = (52, 112, 198)
    u_img = Image.new("RGB", (uw, uh), u_white)
    ud = ImageDraw.Draw(u_img)

    # Right 32% rounded Zenner blue racetrack battery bay door (x ~ 1390..2048)
    ud.rounded_rectangle([1395, 28, uw - 28, uh - 28], radius=160, fill=u_blue, outline=(34, 78, 152), width=8)
    # 4 corner green/teal tamper caps on blue door
    for bx, by in [(1460, 115), (uw - 125, 115), (1460, uh - 115), (uw - 125, uh - 115)]:
        ud.ellipse([bx - 30, by - 30, bx + 30, by + 30], fill=(16, 158, 128), outline=(22, 54, 112), width=5)
    ud.text((1495, 490), "双锂电池仓", font=load_font(FONT_ZH_BOLD, 66), fill=(246, 250, 255))
    ud.text((1515, 580), "DC 3.6V × 2", font=load_font(FONT_EN_BOLD, 46), fill=(224, 238, 255))

    # Left 68% light grey-white electronic display panel
    ud.text((100, 62), "ZENNER  上海真兰仪表科技股份有限公司", font=load_font(FONT_ZH_BOLD, 46), fill=(24, 30, 38))
    ud.text((100, 128), "UG16S 工商业超声波燃气表   Qmax: 25m³/h", font=load_font(FONT_ZH_REG, 36), fill=(42, 48, 56))
    draw_lcd_box(ud, 110, 200, 1160, 290, "00000.00  m³", "标况累计", "温度/压力补偿", digits_size=98)

    # Two circular function buttons + large dark optical transceiver + bottom compliance badges
    ud.ellipse([360, 560, 505, 705], fill=(216, 222, 230), outline=(146, 154, 166), width=5)
    ud.ellipse([580, 560, 725, 705], fill=(216, 222, 230), outline=(146, 154, 166), width=5)
    ud.text((408, 616), "查询", font=load_font(FONT_ZH_REG, 28), fill=(36, 42, 50))
    ud.text((628, 616), "功能", font=load_font(FONT_ZH_REG, 28), fill=(36, 42, 50))

    ud.ellipse([400, 745, 700, 1045], fill=(220, 226, 234), outline=(150, 158, 170), width=6)
    ud.ellipse([485, 830, 615, 960], fill=(22, 26, 30), outline=(72, 78, 86), width=6)

    specs_380 = [
        "准确度等级: 1.5级",
        "最大压力: 100kPa",
        "工作温度: -20℃ ~ +55℃",
        "防爆标志: Ex ib IIB T3 Gb",
        "防护等级: IP65",
    ]
    for i, line in enumerate(specs_380):
        ud.text((820, 565 + i * 58), line, font=load_font(FONT_ZH_REG, 34), fill=(28, 34, 42))
    draw_cmc_badge(ud, 235, 950, 140, 68, load_font(FONT_EN_BOLD, 30))
    ud.text((820, 910), "执行标准: GB/T 39841-2020", font=load_font(FONT_ZH_REG, 34), fill=(28, 34, 42))
    u_img.save(TEX_DIR / "tex_380_front.png", optimize=True)


def draw_pipe_label_strip() -> None:
    """2048 x 512 high-contrast sleeve label for #686 yellow flame-retardant PVC pipe."""
    w, h = 2048, 512
    yellow = (248, 204, 24)
    img = Image.new("RGB", (w, h), yellow)
    d = ImageDraw.Draw(img)
    txt = "ZENNER 真兰  RLB-ZL-CS-DN10×300  CJ/T 197  "
    f_p = load_font(FONT_ZH_BOLD, 68)
    tb = d.textbbox((0, 0), txt, font=f_p)
    tx = max(16, (w - (tb[2] - tb[0])) // 2)
    for row_y in (68, 232, 386):
        d.text((tx, row_y), txt, font=f_p, fill=(18, 20, 24))
    img.save(TEX_DIR / "tex_686_pipe_text.png", optimize=True)


def main() -> None:
    os.makedirs(TEX_DIR, exist_ok=True)
    # Phase 1 prototypes
    draw_zenner_378_counter()
    draw_zenner_378_ctrl()
    draw_zenner_379_front()
    draw_zenner_207()
    draw_zenner_610()
    # Phase 2 remaining 17 products
    draw_remaining_base_and_commercial_counters()
    draw_remaining_smart_and_special_faces()
    draw_pipe_label_strip()

    for name in sorted(os.listdir(TEX_DIR)):
        p = TEX_DIR / name
        im = Image.open(p)
        print(f"GENERATED TEXTURE {name}: {im.size} ({p.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
