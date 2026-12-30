// Widget: der Mond im Vollbild, ohne Handy und GPS – Wetter-Ort, sonst der letzte Ort aus der App
import * as hmUI from '@zos/ui'
import { Time } from '@zos/sensor'
import { ShareTypedStorage } from '@zos/storage'
import { push } from '@zos/router'
import { clockFor, offsetOf } from '../page/util'
import { weatherCity, useCached } from '../page/place'
import { makeUi, moonView, WHITE, BLUE, SEA, RED } from '../page/views'

let ui = null
const open = () => push({ url: 'page/index', params: '1' })

const header = (place) =>
  ui.text(34, 28, place.name || place.lat.toFixed(2) + ' N ' + place.lon.toFixed(2) + ' O', BLUE, 80, 320)

const draw = () => {
  try {
    ui.clear()
    let data = {}
    try {
      data = JSON.parse(new ShareTypedStorage('himmel').getString('data', '{}')) || {}
    } catch (e) {}
    const sensor = new Time()
    const now = Date.now()
    useCached(data, weatherCity())
    if (data.here) return moonView(ui, header, data.here, now, clockFor(now, offsetOf(sensor)))
    ui.image('moon_bg.png')
    ui.text(200, 24, 'Noch kein Standort', WHITE)
    ui.text(246, 20, 'Antippen zum Suchen', SEA)
  } catch (e) {
    ui.text(200, 20, 'Fehler: ' + (e && e.message ? e.message : e), RED)
  }
}

SecondaryWidget({
  build() {
    ui = makeUi()
    ui.tappable = (w) => w.addEventListener(hmUI.event.CLICK_UP, open)
    draw()
  },
  onResume() {
    if (ui) draw()
  }
})
