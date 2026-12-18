"""Render original, silent motion studies; no downloaded media or brand assets."""

import math
import os
import shutil
import subprocess
import tempfile
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


STUDIES = [
    ("Aperture", "OPTICAL IRIS", "#FF7749", "#241D25", "#F9E1C1"),
    ("Relay", "SIGNAL PATCH", "#8BA5FF", "#202034", "#F6E9CA"),
    ("Fold", "PAPER ENGINE", "#F5D354", "#20282A", "#F5EED9"),
    ("Spool", "TAPE ARCHIVE", "#BAA1ED", "#302037", "#F9E5CE"),
    ("Index", "TYPE SPECIMEN", "#A7E182", "#19322B", "#F0EED7"),
    ("Flute", "ACOUSTIC TILE", "#FFABAB", "#302328", "#F9ECCB"),
    ("Gauge", "POCKET DIAL", "#58D8C6", "#172C30", "#DFE9D6"),
    ("Raster", "DOT MATRIX", "#F47893", "#342337", "#F4DCC2"),
    ("Facet", "PRISM SET", "#F2935C", "#222735", "#ECEAD6"),
    ("Latch", "MODULAR CLASP", "#CFEA66", "#273423", "#F3EEDA"),
    ("Comb", "FREQUENCY KEY", "#9CCDEE", "#1B2637", "#EEEBDE"),
    ("Orbit", "FIELD COMPASS", "#E29DEC", "#27213A", "#ECE9CE"),
]
W, H, FPS = 640, 480, 20


@lru_cache(maxsize=8)
def _font(size, bold=False):
    try:
        return ImageFont.truetype("DejaVuSans-Bold.ttf" if bold else "DejaVuSansMono.ttf", size)
    except OSError:
        return ImageFont.load_default()


def _object(draw, kind, x, y, k, t, ink, paper, accent):
    def pts(points):
        return [(round(x + a*k), round(y + b*k)) for a, b in points]

    def oval(a, b, r, fill, outline=None, w=1):
        draw.ellipse(pts([(a-r, b-r), (a+r, b+r)]), fill, outline, max(1, round(w*k)))

    def box(a, b, c, d, r, fill):
        draw.rounded_rectangle(pts([(a, b), (c, d)]), round(r*k), fill)

    def poly(points, fill):
        draw.polygon(pts(points), fill)

    def rotor(n, radius, phase):
        return [(radius*math.cos(phase+i*math.tau/n), radius*math.sin(phase+i*math.tau/n)) for i in range(n)]

    if kind == 0:
        oval(0, 0, 102, ink)
        for n in range(6):
            a = n*math.pi/3 + t*.25
            poly([(r*math.cos(a+d), r*math.sin(a+d)) for r, d in [(91, 0), (90, .94), (37, 1.68), (51, .8)]], accent)
        oval(0, 0, 23, paper)
    elif kind == 1:
        box(-125, -65, 125, 65, 20, ink)
        for n in range(4):
            oval(-80+n*53, 0, 19, accent)
            oval(-80+n*53, 0, 9, ink)
        draw.arc(pts([(-81, -45), (27, 1)]), 180, 360, paper, round(6*k))
    elif kind == 2:
        for n in range(5):
            a = -113+45*n
            poly([(a,-61+n%2*22),(a+45,-61+(1-n%2)*22),(a+45,67+(1-n%2)*22),(a,67+n%2*22)], [ink, accent][n%2])
    elif kind == 3:
        box(-120, -74, 120, 74, 14, ink)
        box(-102, -49, 102, 31, 34, accent)
        for a in [-60, 60]:
            oval(a,-8,27,paper)
            poly([(a+u,-8+v) for u,v in rotor(6,15,t)],ink)
        box(-54, 48, 54, 54, 3, paper)
    elif kind == 4:
        for n in range(4):
            a, b = -90+n*12, -44-n*14
            box(a,b,a+160,b+134,7, [ink,accent,ink,accent][n])
        for n in range(3):
            box(-32,-55+n*20,39+n*18,-49+n*20,2,ink)
    elif kind == 5:
        for n in range(10):
            a = -116+n*24
            v = round(22*math.sin(n*.5+t*1.5))
            box(a,-60+v,a+20,64+v,10,ink)
            box(a+3,-51+v,a+8,27+v,2,accent)
    elif kind == 6:
        oval(0,0,103,ink)
        oval(0,0,87,paper)
        for n in range(21):
            a = (n/20*1.5+.75)*math.pi
            draw.line(pts([(r*math.cos(a),r*math.sin(a)) for r in [71,80]]),ink,round(3*k))
        a = -2.2+1.2*t
        poly([(-7,5),(72*math.cos(a),72*math.sin(a)),(8,-3)],ink)
        oval(0,0,12,accent)
    elif kind == 7:
        box(-110,-78,110,78,12,ink)
        for j in range(6):
            for i in range(9):
                oval(-83+i*21,-51+j*21,4+3*(1+math.sin(i*.75-j*.8+t)),accent)
    elif kind == 8:
        for n in range(3):
            a, b = -69+n*64, 17*math.sin(n+t)
            poly([(a-36,b+40),(a-2,b-64),(a+40,b+40)],ink)
            poly([(a-2,b-64),(a+40,b+40),(a+13,b+20)],accent)
    elif kind == 9:
        for a,b,c in [(-47,17,ink),(47,-17,accent)]:
            box(a-57,b-62,a+57,b+62,26,c)
            box(a-34,b-40,a+34,b+40,13,paper)
        box(-34,-8,31,8,8,ink)
    elif kind == 10:
        box(-115,-48,115,-14,14,ink)
        for n in range(9):
            a=-109+n*25
            box(a,-31,a+16,29+(n*17)%53,8,ink)
        oval(-91,-31,6,accent)
    else:
        oval(0,0,98,ink)
        oval(0,0,83,paper)
        oval(0,0,63,None,ink,2)
        a = -.8+t*.4
        tip = (74*math.cos(a),74*math.sin(a))
        poly([tip,(8,12),(-tip[0],-tip[1]),(-8,-12)],accent)
        poly([tip,(8,12),(-8,-12)],ink)
        oval(0,0,7,paper)


def _frame(index, n):
    title, subtitle, accent, ink, paper = STUDIES[index]
    shot, f = divmod(n, 30)
    t = f/29
    bg, fg, surface = [(accent, ink, paper), (ink, paper, accent), (paper, ink, accent)][shot]
    image = Image.new("RGB", (W, H), bg)
    d = ImageDraw.Draw(image)
    d.text((28, 20), "FIELD OBJECTS   /   MOTION RESEARCH", fg, font=_font(12))
    d.text((530, 20), f"NO. {index+1:03}", fg, font=_font(12))
    d.line((28, 45, 612, 45), fg)
    d.line((28, 430, 612, 430), fg)
    d.text((28, 444), subtitle, fg, font=_font(12))
    d.text((490, 444), f"PLATE  0{shot+1}/03", fg, font=_font(12))
    settle = math.exp(-5*t)*math.cos(7*t)
    if shot == 0:
        d.text((24, 54), title.upper(), fg, font=_font(54, True))
        _object(d, index, 336-61*settle, 265, 1.08, t, ink, bg, paper)
    elif shot == 1:
        for j in range(3):
            _object(d, index, 112+j*209, 225+24*math.sin(j+t*2), .72, t+j, fg, bg, surface)
        d.text((28, 373), "02    COMPONENT ARRAY", fg, font=_font(16))
    else:
        d.text((28, 94), f"FIG. {index+1:02}", fg, font=_font(18))
        d.text((25, 142), title, fg, font=_font(42, True))
        for j in range(17):
            d.line((30+j*6, 242, 30+j*6, 251+(j%4==0)*10), fg, 1)
        _object(d, index, 430, 232, 1.15-.13*settle, t, ink, bg, accent)
    return image


def generate(path: Path, index: int):
    """Write an original 4.5 second MP4. Index is zero-based and cycles every 12."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise ValueError("ffmpeg is required to generate demo films.")
    index %= len(STUDIES)
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=path.parent) as scratch:
        out = Path(scratch) / "study.mp4"
        args = [ffmpeg, "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
                "-s", f"{W}x{H}", "-r", str(FPS), "-i", "pipe:0", "-an",
                "-threads", "1", "-c:v", "libx264", "-preset", "veryfast",
                "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out)]
        with subprocess.Popen(args, stdin=subprocess.PIPE) as process:
            try:
                for n in range(90):
                    process.stdin.write(_frame(index, n).tobytes())
                process.stdin.close()
                if process.wait(timeout=15):
                    raise ValueError("Could not encode the demo MP4.")
            finally:
                if process.poll() is None:
                    process.kill()
        os.replace(out, path)
