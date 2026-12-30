import * as hmUI from '@zos/ui'
import { Time, Geolocation } from '@zos/sensor'
import { ShareTypedStorage } from '@zos/storage'
import { onGesture, offGesture, GESTURE_RIGHT } from '@zos/interaction'
import { setPageBrightTime } from '@zos/display'
import { setScrollMode, swipeToIndex, SCROLL_MODE_SWIPER_HORIZONTAL, SCROLL_ANIMATION_NONE } from '@zos/page'
import { BasePage } from '@zeppos/zml/base-page'
import { clockFor, offsetOf, distanceKm } from './util'
import { weatherCity, useCached, remember } from './place'
import { makeUi, makeSlot, sunView, moonView, tideBody, WHITE, SOFT, BLUE, SEA, RED } from './views'
import { NEAR_KM, FAV_KM } from './util'

let ui = null
let timer = null
let pending = null
let geo = null
let geoStop = null

const button = (x, y, w, h, caption, color, onClick, size = 24, textColor = WHITE, key = '') =>
  ui.make(hmUI.widget.BUTTON, {
    x, y, w, h, text: caption, text_size: size, color: textColor, radius: h / 2,
    normal_color: color, press_color: 0x555a70, click_func: onClick
  }, null, key)

const FRESH = 600000 // so lange reicht der letzte Standort, ohne neu zu suchen
const DELAY = 700 // GPS und Handy erst danach, der erste Wisch hat Vorrang
let later = null

Page(
  BasePage({
    state: { view: 0 },
    onInit(params) {
      // Antippen eines Widgets öffnet die passende Ansicht
      this.state.view = Number(params) === 1 ? 1 : Number(params) === 2 ? 2 : 0
    },
    build() {
      const self = this
      ui = makeUi()
      const { image, text, clear } = ui
      const running = {}
      const clockSensor = new Time()
      let db = null
      let data = { here: null, favs: [], tides: {} }
      let view = this.state.view
      let turned = 0 // Zeitpunkt des letzten Seitenwechsels
      let pages = []
      let overlay = null // Ortsauswahl über den Seiten
      let ready = false
      let choice = -1 // -1 = aktueller Standort, sonst Nummer des Favoriten
      let picking = false
      let gps = 'search'
      let city = '' // Ort aus dem Wetter der Uhr, hat Vorrang vor dem GPS
      let asking = false // Handy sucht gerade die Koordinaten dazu
      let tide = null
      let tideFor = ''
      let tideError = ''

      const fail = (e) => {
        clear()
        pages.forEach((page) => hmUI.deleteWidget(page.target))
        pages = []
        text(200, 22, 'Fehler: ' + (e && e.message ? e.message : e), RED)
      }
      const save = () => db && db.putString('data', JSON.stringify(data))
      const offset = () => offsetOf(clockSensor)
      const selected = () => (choice >= 0 && data.favs[choice] ? data.favs[choice] : data.here)

      // erst nach dem Ereignis neu zeichnen, damit sich kein Button im eigenen Klick löscht
      const redraw = () => {
        if (!ui || pending !== null) return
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
        const here = data.here
        const fromWeather = !!(here && here.city && here.city === city)
        const from = here && here.city ? 'Wetter-Ort' : 'letzter Ort'
        const busy = asking ? 'suche Ort…' : 'suche GPS…'
        if (choice < 0 && fromWeather) note = 'Wetter-Ort'
        else if (choice < 0 && gps === 'search') note = here ? from + ' · ' + busy : busy
        else if (choice < 0 && gps === 'none') note = 'kein GPS · ' + from
        const name = place ? place.name || place.lat.toFixed(2) + ' N ' + place.lon.toFixed(2) + ' O' : 'Ort unbekannt'
        button(100, 30, 280, 50, star + name, 0x1c2244, () => {
          picking = true
          redraw()
        }, 24, BLUE)
        if (note) text(82, 17, note, SOFT)
        return note
      }
      // lädt Gezeiten und merkt sie sich
      const getTide = (place, maxKm) => {
        const key = place.lat.toFixed(2) + ',' + place.lon.toFixed(2) + ',' + maxKm
        const old = data.tides[key]
        if (old && Date.now() - old.got < 3600000) return Promise.resolve(old)
        if (!running[key]) {
          running[key] = self.request({ method: 'TIDE', lat: place.lat, lon: place.lon, maxKm }, { timeout: 30000 })
            .then((r) => {
              delete running[key]
              if (!r || r.error) throw new Error((r && r.error) || 'Keine Antwort')
              const t = Object.assign({ key, got: Date.now(), lat: place.lat, lon: place.lon }, r)
              data.tides[key] = t
              // nur die neuesten sechs behalten
              Object.keys(data.tides).sort((x, y) => data.tides[y].got - data.tides[x].got).slice(6)
                .forEach((k) => delete data.tides[k])
              save()
              return t
            }, (e) => {
              delete running[key]
              throw new Error('Handy nicht erreichbar')
            })
        }
        return running[key]
      }
      const loadTide = (place) => {
        const maxKm = choice >= 0 ? FAV_KM : NEAR_KM
        const key = place.lat.toFixed(2) + ',' + place.lon.toFixed(2) + ',' + maxKm
        if (tideFor !== key) {
          tideFor = key
          tideError = ''
        }
        tide = data.tides[key] || null
        if (!ready || tideError || (tide && Date.now() - tide.got < 3600000) || running[key]) return
        getTide(place, maxKm).then(redraw).catch((e) => {
          tideError = e.message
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
          }, 21, WHITE, e.i))
        if (!coast.length) text(240, 18, 'Favoriten in der Zepp-App anlegen', SOFT)
      }

      const tideView = (place, now, clock) => {
        ui.image('sea_bg.png')
        loadTide(place)
        header(place)
        if (!tide) {
          ui.text(210, 24, tideError || 'Lade Gezeiten…', tideError ? RED : SEA)
          if (tideError) {
            button(150, 270, 180, 52, 'Nochmal', 0x1d4a6a, () => {
              tideError = ''
              redraw()
            })
          }
          return
        }
        if (tide.none) return noTide()
        tideBody(ui, tide, now, clock, !!tideError)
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

      // drei Seiten nebeneinander: die Uhr verschiebt sie mit dem Finger
      const setupPages = () => {
        setScrollMode({
          mode: SCROLL_MODE_SWIPER_HORIZONTAL,
          options: {
            width: 480,
            count: 3,
            modeParams: {
              on_page: (i) => {
                view = i
                turned = Date.now()
              }
            }
          }
        })
        pages = [0, 1, 2].map((i) => makeSlot(hmUI.createWidget(hmUI.widget.VIEW_CONTAINER, { x: 0, y: 0, w: 480, h: 480, page: i, bounce: 0 })))
        hmUI.createWidget(hmUI.widget.PAGE_INDICATOR, {
          x: 0, y: 450, w: 480, h: 12, align_h: hmUI.align.CENTER_H, h_space: 10,
          select_src: 'dot_on.png', unselect_src: 'dot_off.png'
        })
        if (view) swipeToIndex({ index: view, animation: SCROLL_ANIMATION_NONE })
      }
      const closeOverlay = () => {
        if (overlay) hmUI.deleteWidget(overlay.target)
        overlay = null
      }

      const drawPage = (n, place, now, clock) => {
        if (place && n < 2) [sunView, moonView][n](ui, header, place, now, clock)
        else if (place) tideView(place, now, clock)
        else {
          image(['sun_night.png', 'moon_bg.png', 'sea_bg.png'][n])
          header(null)
          text(210, 24, gps === 'none' ? 'Kein GPS – bitte nach draußen' : 'Suche Standort…', SEA)
        }
      }

      const draw = () => {
        const now = Date.now()
        const clock = clockFor(now, offset())
        const place = selected()
        pages.forEach((page, n) => ui.frame(page, () => {
          try {
            drawPage(n, place, now, clock)
          } catch (e) {
            text(200, 22, 'Fehler: ' + (e && e.message ? e.message : e), RED)
          }
        }))
        if (!picking) return closeOverlay()
        if (!overlay) {
          const top = hmUI.createWidget(hmUI.widget.VIEW_CONTAINER, { x: 0, y: 0, w: 480, h: 480, z_index: 1, scroll_enable: 0 })
          top.createWidget(hmUI.widget.FILL_RECT, { x: 0, y: 0, w: 480, h: 480, color: 0x000000 })
          overlay = makeSlot(top)
        }
        ui.frame(overlay, picker)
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
        const moved = !data.here || data.here.city || distanceKm(lat, lon, data.here.lat, data.here.lon) > 0.5
        if (moved) data.here = { lat, lon, name: '' }
        gps = 'ok'
        data.fixed = Date.now()
        geoStop()
        save()
        askName()
        redraw()
      }
      // Koordinaten zum Wetter-Ort holen; klappt das nicht, sucht das GPS
      const findCity = () => {
        const wanted = city
        asking = true
        self.request({ method: 'GEOCODE', q: wanted }, { timeout: 20000 })
          .then((r) => {
            asking = false
            if (!ui) return // App schon zu: kein GPS mehr starten
            if (!r || !r.lat) return startGps()
            remember(data, wanted, r.lat, r.lon)
            useCached(data, wanted)
            gps = 'ok'
            if (geoStop) geoStop()
            save()
            redraw()
          })
          .catch(() => {
            asking = false
            if (!ui) return
            startGps()
            redraw()
          })
      }
      const locate = () => {
        if (useCached(data, city)) return
        if (city) findCity()
        else startGps()
      }
      const startGps = () => {
        // gerade erst geortet: kein neues GPS, das spart Akku
        if (data.here && !data.here.city && Date.now() - data.fixed < FRESH) {
          gps = 'ok'
          redraw()
          return
        }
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
              if (g !== GESTURE_RIGHT) return false
              picking = false
              redraw()
              return true
            }
            // rechts wischen schließt die App nur auf der ersten Seite
            return g === GESTURE_RIGHT && (view > 0 || Date.now() - turned < 600)
          }
        })
        setupPages()
        data.tides = data.tides || {}
        city = weatherCity()
        if (useCached(data, city)) {
          gps = 'ok'
          save()
        }
        draw()
        later = setTimeout(() => {
          later = null
          ready = true
          locate()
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
          redraw()
        }, DELAY)
        // Restzeiten jede Minute auffrischen
        timer = setInterval(redraw, 60000)
      } catch (e) {
        fail(e)
      }
    },
    onDestroy() {
      if (timer !== null) clearInterval(timer)
      if (pending !== null) clearTimeout(pending)
      if (later !== null) clearTimeout(later)
      if (geoStop) geoStop()
      offGesture()
      timer = pending = later = null
      ui = null
    }
  })
)
