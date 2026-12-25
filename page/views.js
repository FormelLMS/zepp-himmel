// Zeichnen der drei Ansichten – gemeinsam für App und Widget
import * as hmUI from '@zos/ui'
import { sunInfo, moonInfo, span } from './util'

export const WHITE = 0xffffff
export const GOLD = 0xffd27a
export const SOFT = 0xaab0d0
export const BLUE = 0x8fd3ff
export const SEA = 0xbfe6ff
export const RED = 0xff6666

// Ein "Slot" ist eine Seite: beim erneuten Zeichnen wird mit dem letzten Stand
// verglichen und nur das angefasst, was sich geändert hat.
export const makeSlot = (target) => ({ target, items: [] })

export function makeUi() {
  let widgets = []
  let spec = null // gesammelte Elemente, solange eine Seite gezeichnet wird

  const create = (target, e) => {
    const w = target.createWidget(e.type, e.props)
    if (e.after) e.after(w)
    return w
  }

  const apply = (slot, next) => {
    const old = slot.items
    const changed = next.map((e, i) => !old[i] || old[i].sig !== e.sig)
    // anderer Aufbau oder geänderter Knopf: Seite komplett neu
    const rebuild = old.length !== next.length || next.some((e, i) =>
      old[i].type !== e.type || (changed[i] && (e.type === hmUI.widget.BUTTON || e.type === hmUI.widget.FILL_RECT)))
    if (rebuild) {
      old.forEach((o) => hmUI.deleteWidget(o.w))
      next.forEach((e) => (e.w = create(slot.target, e)))
    } else {
      next.forEach((e, i) => {
        e.w = old[i].w
        if (!changed[i]) return
        if (e.type === hmUI.widget.CANVAS) {
          hmUI.deleteWidget(e.w)
          e.w = create(slot.target, e)
        } else {
          e.w.setProperty(hmUI.prop.MORE, e.props)
          if (e.after) e.after(e.w)
        }
      })
    }
    slot.items = next
  }

  const ui = {
    tappable: null,
    make: (type, props, after, key) => {
      const e = { type, props, after, sig: JSON.stringify([props, key]) }
      if (spec) return spec.push(e)
      const w = create(hmUI, e)
      widgets.push(w)
      return w
    },
    frame: (slot, fn) => {
      spec = []
      try {
        fn()
      } finally {
        const next = spec
        spec = null
        apply(slot, next)
      }
    },
    clear: () => {
      widgets.forEach((w) => hmUI.deleteWidget(w))
      widgets = []
    },
    image: (src, x = 0, y = 0) =>
      ui.make(hmUI.widget.IMG, { x, y, src }, ui.tappable),
    text: (y, size, value, color = WHITE, x = 40, w = 400) =>
      ui.make(hmUI.widget.TEXT, {
        x, y, w, h: Math.round(size * 1.4), color, text_size: size, text: value,
        align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V
      }, (t) => t.setEnable(false))
  }
  return ui
}

export function sunView(ui, header, place, now, clock) {
  const { image, text } = ui
  const s = sunInfo(now, clock, place.lat, place.lon)
  image(s.isDay ? 'sun_day.png' : 'sun_night.png')
  // Sonne auf dem Bogen: Mitte (240|268), Radius 160
  let x = s.progress < 0 ? 80 : 392
  let y = 292
  if (s.isDay) {
    x = 240 - 160 * Math.cos(Math.PI * s.progress)
    y = 268 - 160 * Math.sin(Math.PI * s.progress)
  }
  image(s.isDay ? 'sun.png' : 'sun_down.png', Math.round(x) - 40, Math.round(y) - 40)
  if (!header(place)) text(84, 19, clock.weekday(now) + ' ' + clock.date(now), SOFT)
  text(150, 22, s.label, 0xc9cbe0)
  text(178, 52, s.left, GOLD)
  text(290, 19, '▲ Aufgang', SOFT, 68, 160)
  text(316, 36, clock.time(s.today.rise), WHITE, 68, 160)
  text(290, 19, '▼ Untergang', SOFT, 252, 160)
  text(316, 36, clock.time(s.today.set), WHITE, 252, 160)
  if (s.length) {
    const min = Math.round(s.length / 60000)
    text(372, 22, 'Tageslänge ' + Math.floor(min / 60) + ' h ' + (min % 60) + ' min', GOLD)
  }
  text(404, 19, 'hell ' + clock.time(s.civil.rise) + ' – ' + clock.time(s.civil.set), SOFT)
}

export function moonView(ui, header, place, now, clock) {
  const { image, text } = ui
  const m = moonInfo(now, clock, place.lat, place.lon)
  image('moon_bg.png')
  image('moon_' + m.image + '.png', 130, 82)
  header(place)
  text(296, 30, m.percent + ' %  ' + m.trend)
  text(334, 19, m.last, 0xc9cbe0)
  text(362, 24, '▲ ' + clock.time(m.times.rise), WHITE, 90, 140)
  text(362, 24, '▼ ' + clock.time(m.times.set), WHITE, 250, 140)
  text(396, 21, m.full, GOLD)
  text(422, 18, m.fresh, SOFT, 80, 320)
}

function curve(ui, tide, time, clock) {
  // die Kurve rückt in 5-Minuten-Schritten weiter, dazwischen bleibt sie stehen
  const now = Math.floor(time / 300000) * 300000
  const from = now - 3 * 3600000
  const to = now + 15 * 3600000
  const points = tide.curve.filter((p) => p[0] * 1000 >= from && p[0] * 1000 <= to)
  if (points.length < 2) return
  const values = points.map((p) => p[1])
  const low = Math.min.apply(null, values)
  const range = Math.max(1, Math.max.apply(null, values) - low)
  const px = (ms) => Math.round(((ms - from) / (to - from)) * 370) + 5
  const py = (v) => Math.round(105 - ((v - low) / range) * 90)
  const paint = (canvas) => {
    canvas.setPaint({ color: 0x7fe0ff, line_width: 5 })
    for (let i = 1; i < points.length; i++) {
      canvas.drawLine({ x1: px(points[i - 1][0] * 1000), y1: py(points[i - 1][1]), x2: px(points[i][0] * 1000), y2: py(points[i][1]), color: 0x7fe0ff })
    }
    canvas.drawLine({ x1: px(now), y1: 0, x2: px(now), y2: 118, color: WHITE })
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1][0] * 1000
      const b = points[i][0] * 1000
      if (now >= a && now <= b) {
        const v = points[i - 1][1] + ((points[i][1] - points[i - 1][1]) * (now - a)) / (b - a)
        canvas.drawCircle({ center_x: px(now), center_y: py(v), radius: 9, color: WHITE })
      }
    }
  }
  ui.make(hmUI.widget.CANVAS, { x: 50, y: 200, w: 380, h: 120 }, paint, [tide.got, tide.name, now])
}

export function tideBody(ui, tide, now, clock, offline) {
  const { text } = ui
  const coming = tide.events.filter((e) => e.t * 1000 > now)
  if (!coming.length) return text(210, 22, 'Daten veraltet – Handy verbinden', RED)
  const next = coming[0]
  text(92, 17, 'Pegel ' + tide.name + (tide.km ? ' · ' + tide.km + ' km' : ''), GOLD, 50, 380)
  text(122, 22, next.high ? 'Flut · Wasser steigt' : 'Ebbe · Wasser fällt', SEA)
  text(152, 34, (next.high ? 'Hochwasser in ' : 'Niedrigwasser in ') + span(next.t * 1000 - now))
  try {
    curve(ui, tide, now, clock)
  } catch (e) {
    text(245, 18, 'Kurve nicht darstellbar', SOFT)
  }
  coming.slice(0, 3).forEach((e, i) => {
    const x = 76 + i * 112
    text(334, 18, e.high ? '▲ Hoch' : '▼ Niedrig', SEA, x, 104)
    text(360, 30, clock.time(e.t * 1000), WHITE, x, 104)
  })
  if (next.dev) text(402, 17, 'Wind/Wetter: ' + next.dev, GOLD)
  text(426, 15, offline ? 'offline · Stand ' + clock.time(tide.got) : '© BSH · Stand ' + clock.time(tide.got), SOFT, 110, 260)
}
