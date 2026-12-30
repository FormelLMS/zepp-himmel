// Trockentest ohne Uhr: node tools/test.js
const fs = require('fs')
const assert = require('assert')
const read = (f) => fs.readFileSync(__dirname + '/../' + f, 'utf8')
  .replace(/^import .*$/gm, '').replace(/^const DAY = 864e5$/m, (m) => (f === 'page/astro.js' ? 'var DAY = 864e5' : m)).replace(/^export const DAY = 864e5$/m, '').replace(/^export (?=(async )?(const|function))/gm, '')
const load = (files, env, ret) =>
  new Function(...Object.keys(env), files.map(read).join('\n') + '\nreturn {' + ret + '}')(...Object.values(env))

const lib = load(['page/astro.js', 'page/util.js'], {}, 'clockFor, sunInfo, moonInfo, moonPhaseAround')
const NOW = Date.UTC(2026, 11, 24, 16, 25)
const LAT = 53.551, LON = 9.993
const clock = lib.clockFor(NOW, 60)
const near = (got, want, tol, what) => assert(Math.abs(got - want) <= tol * 60000, what + ': ' + clock.time(got))
const at = (d, h, m, month = 11, year = 2026) => Date.UTC(year, month, d, h - 1, m)
const sun = lib.sunInfo(NOW, clock, LAT, LON)
// Sollwerte mit PyEphem berechnet
near(sun.today.rise, at(24, 8, 35), 1.5, 'Sonnenaufgang')
near(sun.today.set, at(24, 16, 4), 1.5, 'Sonnenuntergang')
const moon = lib.moonInfo(NOW, clock, LAT, LON)
near(moon.times.rise, at(24, 16, 9), 4, 'Mondaufgang')
near(moon.times.set, at(24, 9, 31), 4, 'Monduntergang')
near(lib.moonPhaseAround(NOW, 0.5).next, at(22, 13, 17, 0, 2027), 5, 'Vollmond')
near(lib.moonPhaseAround(NOW, 0).next, at(7, 21, 24, 0, 2027), 5, 'Neumond')
assert.strictEqual(moon.percent, 99)
assert.strictEqual(moon.trend, 'abnehmend')
assert.strictEqual(moon.full, 'Vollmond in 29 Tagen (22.01.)')
assert(/^Vollmond war heute 02:2[89]$/.test(moon.last), moon.last)

;(async () => {
  // ---------- Handy-Dienst mit nachgebauten Antworten (Form wie BSH/OSM) ----------
  const svc = load(['app-side/service.js'], { STATIONS: [] }, 'place, favorites, tide')
  const iso = (ms) => new Date(ms + 3600000).toISOString().replace('T', ' ').slice(0, 19) + '+01:00'
  const H = 3600000
  const feature = { properties: {
    gauge_label: 'Cuxhaven, Steubenhöft',
    high_water_low_water: [-4, 2, 8, 14].map((h, i) => ({ event_timestamp: iso(NOW + h * H), event: i % 2 ? 'HW' : 'NW', forecast_deviation: '+0,3 m' })),
    curve: Array.from({ length: 200 }, (_, i) => ({ timestamp: iso(NOW - 5 * H + i * 600000), tidal_prediction: String(500 + Math.round(150 * Math.sin(i / 12))) }))
  } }
  let asked = []
  const fetcher = async ({ url }) => {
    asked.push(url)
    if (url.includes('reverse')) return { status: 200, body: { address: { suburb: 'Altona', town: 'Hamburg' } } }
    if (url.includes('search')) return { status: 200, body: JSON.stringify([{ name: 'Cuxhaven', lat: '53.86', lon: '8.70' }]) }
    return { status: 200, body: { features: [feature] } }
  }
  assert.strictEqual((await svc.place({ lat: LAT, lon: LON }, fetcher)).name, 'Altona')
  const store = { m: { fav1: '"Cuxhaven"' }, getItem(k) { return this.m[k] }, setItem(k, v) { this.m[k] = v } }
  const favs = (await svc.favorites(store, fetcher)).list
  assert.deepStrictEqual(favs, [{ name: 'Cuxhaven', lat: 53.86, lon: 8.7 }])
  const stations = [['Cuxhaven, Steubenhöft', 53.86778, 8.7175]]
  asked = []
  const inland = await svc.tide({ lat: LAT, lon: LON, maxKm: 25 }, fetcher, stations, NOW)
  assert(inland.none && inland.km > 50 && !asked.length)
  const coast = await svc.tide({ lat: 53.86, lon: 8.7, maxKm: 40 }, fetcher, stations, NOW)
  assert(coast.events.length === 4 && coast.curve.length > 20)

  // ---------- Uhr-Seite ----------
  let live = [], gesture, page
  const names = () => new Proxy({}, { get: (_, k) => k })
  let tick, turn, shown = 0, made = 0, updated = 0, gpsStarts = 0, minute = 25
  const hmUI = {
    createWidget: (t, p, parent) => { if (t !== 'x') made++; const w = { setProperty(_, p) { this.p = p; updated++ }, parent, createWidget: (a, b) => hmUI.createWidget(a, b, w),  t, p, setEnable() {}, addEventListener(e, f) { this.click = f }, ops: [], setPaint() {}, drawLine(a) { this.ops.push(['l', a]) }, drawCircle(a) { this.ops.push(['c', a]) } }; live.push(w); return w },
    deleteWidget: (w) => { live = live.filter((x) => x !== w && x.parent !== w) }, widget: names(), align: names(), event: names(), prop: names()
  }
  const jobs = []
  const run = async () => { for (let i = 0; i < 5; i++) { await new Promise((r) => setImmediate(r)); while (jobs.length) jobs.shift()() } }
  const DB = {}
  let asks = 0
  const places = { Hamburg: { lat: 53.55, lon: 9.99 }, Cuxhaven: { lat: 53.86, lon: 8.7 } }
  let fix = () => {}, gpsStatus = 'V', phone = true, city = '', pushed = null, widget
  const env = Object.assign({
    hmUI,
    Time: class { getTime() { return NOW } getHours() { return 17 } getMinutes() { return minute } },
    Geolocation: class { start() { gpsStarts++ } stop() {} onChange(f) { fix = f } offChange() {} getStatus() { return gpsStatus } getLatitude() { return LAT } getLongitude() { return LON } },
    Weather: class { getForecast() { return { cityName: city } } },
    setScrollMode: (o) => (turn = o.options.modeParams.on_page), swipeToIndex: ({ index }) => (shown = index), SCROLL_MODE_SWIPER_HORIZONTAL: 'H', SCROLL_ANIMATION_NONE: 'N',
    push: (o) => (pushed = o), SecondaryWidget: (w) => (widget = w),
    ShareTypedStorage: class { getString(k, d) { return DB[k] || d } putString(k, v) { DB[k] = v } },
    onGesture: (o) => (gesture = o.callback), offGesture() {}, GESTURE_LEFT: 'L', GESTURE_RIGHT: 'R', setPageBrightTime() {},
    BasePage: (o) => Object.assign(o, { request: async (r) => {
      if (!phone) throw new Error('offline')
      if (r.method === 'PLACE') return { name: 'Altona' }
      if (r.method === 'FAVS') return { list: favs }
      if (r.method === 'GEOCODE') { asks++; return places[r.q] || {} }
      return svc.tide(r, fetcher, stations, NOW)
    } }),
    Page: (p) => (page = p),
    setTimeout: (f, ms) => (ms < 1000 ? jobs.push(f) : 0), clearTimeout() {}, setInterval: (f) => ((tick = f), 1), clearInterval() {},
    Date: class extends Date { static now() { return clockMs } }
  }, {})
  const open = async (params) => { live = []; shown = 0; load(['page/astro.js', 'page/util.js', 'page/views.js', 'page/place.js', 'page/index.js'], env, ''); page.onInit(params); page.build(); await run() }
  const SHOTS = []
  // sichtbar ist die aktuelle Seite, mit Ortsauswahl nur diese
  const pageOf = (n) => live.find((w) => w.t === 'VIEW_CONTAINER' && w.p.page === n)
  const visible = () => {
    const top = live.find((w) => w.t === 'VIEW_CONTAINER' && w.p.z_index === 1) || pageOf(shown)
    return top ? live.filter((w) => w.parent === top) : live
  }
  const shot = () => SHOTS.push(visible().map((w) => ({ t: w.t, p: w.p, ops: w.ops })))
  const texts = () => visible().map((w) => w.p.text).filter(Boolean).join(' | ')
  const has = (s) => assert(texts().includes(s), 'fehlt: ' + s + ' in ' + texts())
  let clockMs = NOW
  const swipe = async (g) => { shown = Math.max(0, Math.min(2, shown + (g === 'L' ? 1 : -1))); turn(shown); clockMs += 1000; const r = gesture(g); await run(); return r }
  const tap = async (s) => { visible().find((w) => w.t === 'BUTTON' && w.p.text.includes(s)).p.click_func(); await run() }

  await open(); has('Suche Standort')
  gpsStatus = 'A'; fix(); await run()
  has('Altona'); has(clock.time(sun.today.rise)); has('Sonnenaufgang in'); shot()
  await swipe('L'); has('99 %  abnehmend'); has('Vollmond in 29 Tagen'); shot()
  await swipe('L'); has('keine Gezeiten'); has('★ Cuxhaven'); shot()
  await tap('★ Cuxhaven'); has('Pegel Cuxhaven'); has('Hochwasser in 2:00'); shot()
  assert(live.some((w) => w.t === 'CANVAS'))
  await tap('★ Cuxhaven'); has('Ort wählen'); await tap('Aktueller'); has('keine Gezeiten')
  await swipe('R'); await swipe('R'); has('Tageslänge')
  assert.strictEqual(gesture('R'), false)
  // neu geöffnet ohne Handy und GPS: letzter Stand
  // nichts Neues: nichts wird angefasst; eine Minute später nur geänderte Texte
  await run(); made = updated = 0; tick(); await run(); assert.deepStrictEqual([made, updated], [0, 0])
  clockMs += 60000; minute++; tick(); await run(); assert(made === 0 && updated > 0 && updated < 12, made + '/' + updated)
  minute--; page.onDestroy()
  // kurz danach neu geöffnet: kein neues GPS
  gpsStarts = 0; gpsStatus = 'V'; await open(); assert.strictEqual(gpsStarts, 0); assert(!texts().includes('GPS'))
  page.onDestroy(); phone = false; clockMs += 11 * 60000
  await open(); has('Altona'); has('letzter Ort')
  await swipe('L'); await swipe('L'); has('keine Gezeiten')
  assert(!texts().includes('Fehler'))
  // ---------- Widget (ohne Handy und GPS) ----------
  const show = async () => {
    live = []
    load(['page/astro.js', 'page/util.js', 'page/views.js', 'page/place.js', 'secondary-widget/index.js'], env, '')
    widget.build(); widget.onResume(); await run()
    assert(!texts().includes('Fehler'), texts())
  }
  const WIDGETS = []
  const grab = () => WIDGETS.push(live.map((w) => ({ t: w.t, p: w.p, ops: w.ops })))
  await show(); has('Altona'); has('Vollmond in 29 Tagen'); grab()
  live.find((w) => w.click).click(); assert.deepStrictEqual(pushed, { url: 'page/index', params: '1' })
  // Antippen öffnet die App beim Mond
  page.onDestroy(); await open('1'); assert.strictEqual(shown, 1); has('abnehmend')
  shown = 0; turn(0); assert.strictEqual(gesture('R'), true); page.onDestroy() // gerade erst umgeblättert: nicht schließen
  for (const k of Object.keys(DB)) delete DB[k]
  await show(); has('Noch kein Standort')
  // Wetter-Ort hat Vorrang: kein GPS nötig
  page.onDestroy()
  phone = true; city = 'Hamburg'; gpsStarts = 0; gpsStatus = 'V'; asks = 0
  await open(); has('Hamburg'); has('Wetter-Ort'); has('Tageslänge'); assert.deepStrictEqual([gpsStarts, asks], [0, 1])
  // Ortswechsel: der neue Ort ersetzt den alten, auch gegen einen frischen Stand
  page.onDestroy(); city = 'Cuxhaven'; await open(); has('Cuxhaven'); assert.deepStrictEqual([gpsStarts, asks], [0, 2])
  // bekannter Ort: sofort da, ohne Handy
  page.onDestroy(); city = 'Hamburg'; phone = false; await open(); has('Hamburg'); has('Wetter-Ort'); assert.deepStrictEqual([gpsStarts, asks], [0, 2])
  // Widget folgt dem Wetter-Ort
  city = 'Cuxhaven'; await show(); has('Cuxhaven')
  // neuer Ort ohne Handy: alter Stand bleibt, GPS als Notlösung
  page.onDestroy(); city = 'Kiel'; await open(); has('Hamburg'); has('Wetter-Ort · suche GPS'); assert.strictEqual(gpsStarts, 1)
  gpsStatus = 'A'; fix(); await run(); assert(!texts().includes('GPS'), texts())
  // Handy findet den Namen nicht: auch GPS
  page.onDestroy(); phone = true; gpsStarts = 0; gpsStatus = 'V'; clockMs += 11 * 60000
  await open(); assert.strictEqual(gpsStarts, 1); has('suche GPS')
  gpsStatus = 'A'; fix(); await run(); has('Altona')
  page.onDestroy()
  if (process.env.WIDGETS) fs.writeFileSync(process.env.WIDGETS, JSON.stringify(WIDGETS))
  if (process.env.SHOTS) fs.writeFileSync(process.env.SHOTS, JSON.stringify(SHOTS))
  console.log('Alle Prüfungen bestanden')
})().catch((e) => { console.error(e); process.exit(1) })
