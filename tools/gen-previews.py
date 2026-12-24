# Vorschaubild für die Widget-Auswahl aus dem Testbildschirm:
#   WIDGETS=/tmp/wd.json node tools/test.js && python3 tools/gen-previews.py /tmp/wd.json
import cairo, json, math, os, sys
A = os.path.join(os.path.dirname(__file__), '..', 'assets', 'balance2') + '/'
for shot in json.load(open(sys.argv[1]))[:1]:
    S = cairo.ImageSurface(cairo.FORMAT_ARGB32, 480, 480)
    c = cairo.Context(S)
    def col(v): c.set_source_rgb((v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255)
    c.arc(240, 240, 240, 0, 7); c.clip(); c.set_source_rgb(0, 0, 0); c.paint()
    for w in shot:
        p, t = w['p'], w['t']
        c.new_path()
        if t == 'IMG':
            c.set_source_surface(cairo.ImageSurface.create_from_png(A + p['src']), p['x'], p['y']); c.paint()
        elif t == 'TEXT':
            s = p['text']
            c.select_font_face('Lato'); c.set_font_size(p['text_size']); col(p['color'])
            c.move_to(p['x'] + p['w'] / 2 - c.text_extents(s).x_advance / 2, p['y'] + p['h'] / 2 + p['text_size'] * .36)
            c.show_text(s)
        elif t == 'CANVAS':
            for k, a in w['ops']:
                c.new_path(); col(a['color'])
                if k == 'l':
                    c.set_line_width(4); c.move_to(p['x'] + a['x1'], p['y'] + a['y1']); c.line_to(p['x'] + a['x2'], p['y'] + a['y2']); c.stroke()
                else:
                    c.arc(p['x'] + a['center_x'], p['y'] + a['center_y'], a['radius'], 0, 7); c.fill()
    for lang in ('en-US', 'de-DE'):
        S.write_to_png(A + 'preview_%s.png' % lang)
