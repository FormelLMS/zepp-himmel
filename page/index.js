import * as hmUI from '@zos/ui'
import { Time, Geolocation } from '@zos/sensor'
import { ShareTypedStorage } from '@zos/storage'
import { onGesture, offGesture, GESTURE_LEFT, GESTURE_RIGHT } from '@zos/interaction'
import { setPageBrightTime } from '@zos/display'
import { BasePage } from '@zeppos/zml/base-page'
import { clockFor, sunInfo, moonInfo, distanceKm, span, DAY } from './util'

const WHITE = 0xffffff
const GOLD = 0xffd27a
const SOFT = 0xaab0d0
const BLUE = 0x8fd3ff
const SEA = 0xbfe6ff
const RED = 0xff6666
// bis zu dieser Entfernung zählt ein Pegel als "hier"
const NEAR_KM = 25
const FAV_KM = 40

let widgets = []
let timer = null
let pending = null
let geo = null
let geoStop = null

const make = (type, props) => {
  const w = hmUI.createWidget(type, props)
  widgets.push(w)
  return w
}
const clear = () => {
  widgets.forEach((w) => hmUI.deleteWidget(w))
  widgets = []
}
const image = (src, x = 0, y = 0) => make(hmUI.widget.IMG, { x, y, src })
const text = (y, size, value, color = WHITE, x = 40, w = 400) => {
  const t = make(hmUI.widget.TEXT, {
    x, y, w, h: Math.round(size * 1.4), color, text_size: size, text: value,
    align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V
  })
  t.setEnable(false)
  return t
}
const button = (x, y, w, h, caption, color, onClick, size = 24, textColor = WHITE) =>
  make(hmUI.widget.BUTTON, {
    x, y, w, h, text: caption, text_size: size, color: textColor, radius: h / 2,
    normal_color: color, press_color: 0x555a70, click_func: onClick
  })

Page(
  BasePage({
    state: {},
    build() {
      const self = this
      const clockSensor = new Time()
      let db = null
      let data = { here: null, favs: [] }
      let view = 0
      let choice = -1 // -1 = aktueller Standort, sonst Nummer des Favoriten
      let picking = false
      let gps = 'search'
      let tide = null
      let tideFor = ''
      let tideBusy = false
      let tideError = ''

      const fail = (e) => {
        clear()
        text(200, 22, 'Fehler: ' + (e && e.message ? e.message : e), RED)
      }
      const save = () => db && db.putString('data', JSON.stringify(data))
      const offset = () => {
        const utc = Math.floor(clockSensor.getTime() / 60000) % 1440
        const local = clockSensor.getHours() * 60 + clockSensor.getMinutes()
        return Math.round((((local - utc + 2160) % 1440) - 720) / 15) * 15
      }
      const selected = () => (choice >= 0 && data.favs[choice] ? data.favs[choice] : data.here)

      // erst nach dem Ereignis neu zeichnen, damit sich kein Button im eigenen Klick löscht
      const redraw = () => {
        if (pending !== null) return
        pending = setTimeout(() => {
          pending = null
          try {
            draw()
          } catch (e) {
            fail(e)
          }
        }, 30)
      }

      const header = (place) => {
        const star = choice >= 0 ? '★ ' : ''
        let note = ''
        if (choice < 0 && gps === 'search') note = data.here ? 'letzter Ort · suche GPS…' : 'suche GPS…'
        if (choice < 0 && gps === 'none') note = 'kein GPS · letzter Ort'
        const name = place ? place.name || place.lat.toFixed(2) + ' N ' + place.lon.toFixed(2) + ' O' : 'Ort unbekannt'
        button(100, 30, 280, 50, star + name, 0x1c2244, () => {
          picking = true
          redraw()
        }, 24, BLUE)
        if (note) text(82, 17, note, SOFT)
        return note
      }
      const dots = () => {
        for (let i = 0; i < 3; i++) {
          make(hmUI.widget.CIRCLE, { center_x: 218 + i * 22, center_y: 456, radius: 6, color: i === view ? WHITE : 0x555560 })
        }
      }

      const sunView = (place, now, clock) => {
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

      const moonView = (place, now, clock) => {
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

      const loadTide = (place) => {
        const maxKm = choice >= 0 ? FAV_KM : NEAR_KM
        const key = place.lat.toFixed(2) + ',' + place.lon.toFixed(2) + ',' + maxKm
        const fresh = tideFor === key && tide && Date.now() - tide.got < 3600000
        if (tideBusy || fresh || (tideFor === key && tideError)) return
        if (tideFor !== key) {
          const old = data.tide
          tide = old && old.key === key ? old : null
        }
        tideFor = key
        tideBusy = true
        tideError = ''
        self.request({ method: 'TIDE', lat: place.lat, lon: place.lon, maxKm }, { timeout: 30000 })
          .then((r) => {
            tideBusy = false
            if (!r || r.error) tideError = (r && r.error) || 'Keine Antwort'
            else {
              tide = Object.assign({ key, got: Date.now() }, r)
              data.tide = tide
              save()
            }
            redraw()
          })
          .catch(() => {
            tideBusy = false
            tideError = 'Handy nicht erreichbar'
            redraw()
          })
      }

      const noTide = () => {
        text(110, 25, 'Hier gibt es keine Gezeiten')
        if (tide.name) text(146, 18, 'nächster Pegel: ' + tide.km + ' km', SOFT)
        const coast = data.favs.map((f, i) => ({ f, i })).filter((e) => e.i !== choice)
        if (coast.length) text(190, 20, 'Deine Favoriten', SEA)
        coast.slice(0, 4).forEach((e, n) =>
          button(110, 226 + n * 50, 260, 44, '★ ' + e.f.name, 0x1d4a6a, () => {
            choice = e.i
            redraw()
          }, 21))
        if (!coast.length) text(240, 18, 'Favoriten in der Zepp-App anlegen', SOFT)
      }

      const curve = (now, clock) => {
        const from = now - 3 * 3600000
        const to = now + 15 * 3600000
        const points = tide.curve.filter((p) => p[0] * 1000 >= from && p[0] * 1000 <= to)
        if (points.length < 2) return
        const values = points.map((p) => p[1])
        const low = Math.min.apply(null, values)
        const range = Math.max(1, Math.max.apply(null, values) - low)
        const canvas = make(hmUI.widget.CANVAS, { x: 50, y: 200, w: 380, h: 120 })
        const px = (ms) => Math.round(((ms - from) / (to - from)) * 370) + 5
        const py = (v) => Math.round(105 - ((v - low) / range) * 90)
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

      const tideView = (place, now, clock) => {
        image('sea_bg.png')
        loadTide(place)
        header(place)
        if (!tide) {
          text(210, 24, tideError || 'Lade Gezeiten…', tideError ? RED : SEA)
          if (tideError) {
            button(150, 270, 180, 52, 'Nochmal', 0x1d4a6a, () => {
              tideError = ''
              redraw()
            })
          }
          return
        }
        if (tide.none) return noTide()
        const coming = tide.events.filter((e) => e.t * 1000 > now)
        if (!coming.length) return text(210, 22, 'Daten veraltet – Handy verbinden', RED)
        const next = coming[0]
        text(92, 17, 'Pegel ' + tide.name + (tide.km ? ' · ' + tide.km + ' km' : ''), GOLD, 50, 380)
        text(122, 22, next.high ? 'Flut · Wasser steigt' : 'Ebbe · Wasser fällt', SEA)
        text(152, 34, (next.high ? 'Hochwasser in ' : 'Niedrigwasser in ') + span(next.t * 1000 - now))
        curve(now, clock)
        coming.slice(0, 3).forEach((e, i) => {
          const x = 76 + i * 112
          text(334, 18, e.high ? '▲ Hoch' : '▼ Niedrig', SEA, x, 104)
          text(360, 30, clock.time(e.t * 1000), WHITE, x, 104)
        })
        if (next.dev) text(402, 17, 'Wind/Wetter: ' + next.dev, GOLD)
        text(426, 15, tideError ? 'offline · Stand ' + clock.time(tide.got) : '© BSH · Stand ' + clock.time(tide.got), SOFT, 110, 260)
      }

      const picker = () => {
        const choose = (i) => () => {
          choice = i
          picking = false
          redraw()
        }
        text(36, 24, 'Ort wählen', SOFT)
        const rows = [{ name: 'Aktueller Standort', i: -1 }].concat(data.favs.map((f, i) => ({ name: '★ ' + f.name, i })))
        rows.forEach((r, n) => button(90, 80 + n * 60, 300, 52, r.name, r.i === choice ? 0x2c6cb0 : 0x262a3c, choose(r.i), 22))
        if (!data.favs.length) text(180, 18, 'Favoriten in der Zepp-App anlegen', SOFT)
      }

      const draw = () => {
        clear()
        if (picking) return picker()
        const now = Date.now()
        const clock = clockFor(now, offset())
        const place = selected()
        if (place) [sunView, moonView, tideView][view](place, now, clock)
        else {
          image('sun_night.png')
          header(null)
          text(210, 24, gps === 'none' ? 'Kein GPS – bitte nach draußen' : 'Suche Standort…', SEA)
        }
        dots()
      }

      // ---------- Standort und Handy ----------
      const askName = () => {
        const here = data.here
        if (!here || here.name) return
        self.request({ method: 'PLACE', lat: here.lat.toFixed(4), lon: here.lon.toFixed(4) }, { timeout: 20000 })
          .then((r) => {
            if (r && r.name && data.here === here) {
              here.name = r.name
              save()
              redraw()
            }
          })
          .catch(() => {})
      }
      const onFix = () => {
        if (geo.getStatus() !== 'A') return
        const lat = geo.getLatitude()
        const lon = geo.getLongitude()
        if (!isFinite(lat) || !isFinite(lon) || (!lat && !lon)) return
        const moved = !data.here || distanceKm(lat, lon, data.here.lat, data.here.lon) > 0.5
        if (moved) data.here = { lat, lon, name: '' }
        gps = 'ok'
        geoStop()
        save()
        askName()
        redraw()
      }
      const startGps = () => {
        try {
          geo = new Geolocation()
          const giveUp = setTimeout(() => {
            gps = 'none'
            geoStop()
            redraw()
          }, 90000)
          geoStop = () => {
            clearTimeout(giveUp)
            geo.offChange(onFix)
            geo.stop()
            geoStop = null
          }
          geo.onChange(onFix)
          geo.start()
        } catch (e) {
          gps = 'none'
        }
      }

      try {
        db = new ShareTypedStorage('himmel')
        try {
          data = Object.assign(data, JSON.parse(db.getString('data', '{}')))
        } catch (e) {}
        setPageBrightTime({ brightTime: 30000 })
        onGesture({
          callback: (g) => {
            if (picking) {
              if (g === GESTURE_RIGHT) {
                picking = false
                redraw()
                return true
              }
              return false
            }
            if (g === GESTURE_LEFT) {
              if (view < 2) view++
              redraw()
              return true
            }
            if (g === GESTURE_RIGHT && view > 0) {
              view--
              redraw()
              return true
            }
            return false
          }
        })
        startGps()
        draw()
        self.request({ method: 'FAVS' }, { timeout: 30000 })
          .then((r) => {
            if (r && r.list) {
              data.favs = r.list
              save()
              redraw()
            }
          })
          .catch(() => {})
        askName()
        // Restzeiten jede Minute auffrischen
        timer = setInterval(redraw, 60000)
      } catch (e) {
        fail(e)
      }
    },
    onDestroy() {
      if (timer !== null) clearInterval(timer)
      if (pending !== null) clearTimeout(pending)
      if (geoStop) geoStop()
      offGesture()
      timer = pending = null
      widgets = []
    }
  })
)
