# Erzeugt die Bilder: python3 tools/gen-assets.py
import cairo, math, random, os
import numpy as np
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'balance2')

def surface(w, h):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, w, h)
    return s, cairo.Context(s)

def rgb(h):
    return [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]

def gradient(c, stops):
    g = cairo.LinearGradient(0, 0, 0, 480)
    for p, h in stops:
        g.add_color_stop_rgb(p, *rgb(h))
    c.set_source(g); c.paint()

def stars(c, n, ymax, seed):
    r = random.Random(seed)
    for _ in range(n):
        c.set_source_rgba(1, 1, 1, r.uniform(.3, .8))
        c.arc(r.randint(30, 450), r.randint(20, ymax), r.choice([1, 1.5, 2]), 0, 7); c.fill()

def arc(c):
    c.set_line_width(5); c.set_dash([4, 9]); c.set_source_rgba(*rgb('ffb35c'), .7)
    c.arc(240, 268, 160, math.pi, 2 * math.pi); c.stroke(); c.set_dash([])
    c.set_line_width(2); c.set_source_rgba(1, 1, 1, .35); c.move_to(52, 268); c.line_to(428, 268); c.stroke()

for name, stops, n in [('sun_night', [(0, '0d1233'), (.55, '3a2a55'), (.65, '1a1530'), (1, '07070f')], 35),
                       ('sun_day', [(0, '123a7a'), (.5, '2f6fb5'), (.57, '7a5a50'), (.65, '1d1a2c'), (1, '07070f')], 0),
                       ('moon_bg', [(0, '050716'), (1, '141a3a')], 70),
                       ('sea_bg', [(0, '06263f'), (1, '0a3a5c')], 0)]:
    s, c = surface(480, 480)
    gradient(c, stops); stars(c, n, 460 if name == 'moon_bg' else 200, 3)
    if name.startswith('sun'):
        arc(c)
    if name == 'sea_bg':
        for base, col, a, ph in [(404, '1f7fb8', .45, 0), (418, '0f5a8c', .8, 2)]:
            c.set_source_rgba(*rgb(col), a); c.move_to(0, 480)
            for x in range(0, 481, 4):
                c.line_to(x, base + 9 * math.sin(x / 38 + ph))
            c.line_to(480, 480); c.fill()
    s.write_to_png(os.path.join(OUT, name + '.png'))

for name, core, glow in [('sun', 'ffd45c', (1, .75, .25)), ('sun_down', 'e8743b', (1, .4, .2))]:
    s, c = surface(80, 80)
    g = cairo.RadialGradient(40, 40, 4, 40, 40, 40)
    g.add_color_stop_rgba(0, *glow, .9); g.add_color_stop_rgba(1, *glow, 0)
    c.set_source(g); c.arc(40, 40, 40, 0, 7); c.fill()
    c.set_source_rgb(*rgb(core)); c.arc(40, 40, 16, 0, 7); c.fill()
    s.write_to_png(os.path.join(OUT, name + '.png'))

# Mond: 30 Phasen (0 = Neumond, 15 = Vollmond), beleuchtete Kugel mit dunklen Meeren
SIZE, R = 220, 95
y, x = np.mgrid[0:SIZE, 0:SIZE] + .5 - SIZE / 2
nx, ny = x / R, y / R
d = np.hypot(nx, ny)
nz = np.sqrt(np.clip(1 - d * d, 0, 1))
tex = np.full((SIZE, SIZE), 1.0)
for cx, cy, r, k in [(-.3, -.33, .26, .22), (.24, -.42, .17, .2), (.38, .12, .3, .2), (.05, .42, .19, .16),
                     (-.48, .12, .12, .15), (.1, .66, .09, .14), (.08, -.04, .09, .12), (-.12, -.1, .2, .09)]:
    tex -= k * np.clip((r - np.hypot(nx - cx, ny - cy)) / .07 + .5, 0, 1)
noise = np.random.RandomState(5).rand(55, 55).repeat(4, 0).repeat(4, 1)
for ax in (0, 1, 0, 1):
    noise = sum(np.roll(noise, k, ax) for k in range(-2, 3)) / 5
tex += (noise - .5) * .12
for i in range(30):
    a = 2 * math.pi * i / 30
    light = nx * math.sin(a) - nz * math.cos(a)
    lit = np.clip(light / .08 + .5, 0, 1)
    disc = np.clip((1 - d) * R + .5, 0, 1)
    bright = (.8 + .2 * nz) * tex
    col = np.stack([(.16 + lit * .82 * 1) * bright, (.18 + lit * .79) * bright, (.25 + lit * .66) * bright], -1)
    glow = np.clip(1 - (d - 1) / .15, 0, 1) * (d > 1) * .35 * (1 - math.cos(a)) / 2
    alpha = np.clip(disc + glow, 0, 1)
    col = np.where((disc > 0)[..., None], col, np.array([.8, .85, 1.0]))
    pre = np.clip(col, 0, 1) * alpha[..., None]
    buf = (np.dstack([pre[..., 2], pre[..., 1], pre[..., 0], alpha]) * 255).astype(np.uint8).copy(order='C')
    cairo.ImageSurface.create_for_data(memoryview(buf), cairo.FORMAT_ARGB32, SIZE, SIZE).write_to_png(os.path.join(OUT, 'moon_%d.png' % i))

# App-Icon
s, c = surface(124, 124)
c.arc(62, 62, 62, 0, 7); c.clip()
gradient_ = cairo.LinearGradient(0, 0, 0, 124)
gradient_.add_color_stop_rgb(0, *rgb('1b2a63')); gradient_.add_color_stop_rgb(1, *rgb('0a3a5c'))
c.set_source(gradient_); c.paint()
c.set_source_rgb(*rgb('ffb347')); c.arc(48, 70, 24, math.pi, 2 * math.pi); c.fill()
c.set_source_rgb(*rgb('f1efe4')); c.arc(88, 36, 15, 0, 7); c.fill()
c.set_source_rgb(*rgb('1b2a63')); c.arc(81, 32, 13, 0, 7); c.fill()
c.set_source_rgb(*rgb('7fe0ff')); c.set_line_width(6); c.set_line_cap(cairo.LINE_CAP_ROUND)
for base in (82, 98):
    c.move_to(18, base)
    for px in range(19, 107):
        c.line_to(px, base + 5 * math.sin((px - 18) / 9))
    c.stroke()
s.write_to_png(os.path.join(OUT, 'icon.png'))
# Seitenpunkte
for name, grey in (('dot_on', 1.0), ('dot_off', .34)):
    d = cairo.ImageSurface(cairo.FORMAT_ARGB32, 12, 12)
    dc = cairo.Context(d)
    dc.set_source_rgb(grey, grey, grey)
    dc.arc(6, 6, 6, 0, 7)
    dc.fill()
    d.write_to_png(os.path.join(OUT, name + '.png'))
