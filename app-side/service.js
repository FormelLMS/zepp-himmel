// Aufgaben des Handys: Ortsnamen, Favoriten, Gezeiten
import { STATIONS } from './stations'

const NOMINATIM = 'https://nominatim.openstreetmap.org/'
const BSH = 'https://gdi.bsh.de/ldproxy/rest/services/WaterLevelForecast/collections/waterlevelforecastdata/items'
const HEADERS = { 'User-Agent': 'zepp-himmel (github.com/FormelLMS/zepp-himmel)', 'Accept-Language': 'de' }

const getJson = async (fetcher, url) => {
  const res = await fetcher({ url, method: 'GET', headers: HEADERS })
  if (res.status && res.status >= 400) throw new Error('Server antwortet ' + res.status)
  return typeof res.body === 'string' ? JSON.parse(res.body) : res.body
}
const km = (a, b, c, d) => {
  const x = (d - b) * Math.cos(((a + c) / 2) * Math.PI / 180)
  return Math.sqrt(x * x + (c - a) * (c - a)) * 111.2
}
const seconds = (s) => Math.round(Date.parse(String(s).replace(' ', 'T')) / 1000)

export async function place(req, fetcher) {
  const d = await getJson(fetcher, NOMINATIM + 'reverse?format=jsonv2&zoom=14&lat=' + req.lat + '&lon=' + req.lon)
  const a = (d && d.address) || {}
  const name = a.suburb || a.village || a.hamlet || a.quarter || a.town || a.city_district || a.city || a.municipality
  return { name: name || (d && d.name) || '' }
}

export async function geocode(req, fetcher) {
  const d = await getJson(fetcher, NOMINATIM + 'search?format=jsonv2&limit=1&featureType=settlement&q=' + encodeURIComponent(req.q))
  return d && d[0] ? { lat: Number(d[0].lat), lon: Number(d[0].lon) } : {}
}

export async function favorites(store, fetcher) {
  let cache = {}
  try {
    cache = JSON.parse(store.getItem('geo') || '{}')
  } catch (e) {}
  const list = []
  for (let i = 1; i <= 5; i++) {
    const q = String(store.getItem('fav' + i) || '').replace(/^"|"$/g, '').trim()
    if (!q) continue
    if (!cache[q]) {
      const d = await getJson(fetcher, NOMINATIM + 'search?format=jsonv2&limit=1&countrycodes=de&q=' + encodeURIComponent(q))
      if (d && d[0]) cache[q] = { name: d[0].name || q, lat: Number(d[0].lat), lon: Number(d[0].lon) }
    }
    if (cache[q]) list.push(cache[q])
  }
  store.setItem('geo', JSON.stringify(cache))
  return { list }
}

export async function tide(req, fetcher, stations = STATIONS, now = Date.now()) {
  if (!stations.length) throw new Error('Pegelliste fehlt')
  let best = null
  stations.forEach((s) => {
    const dist = km(req.lat, req.lon, s[1], s[2])
    if (!best || dist < best.dist) best = { name: s[0], lat: s[1], lon: s[2], dist }
  })
  // zu weit vom Wasser: gar nicht erst laden
  if (best.dist > req.maxKm) return { none: true, name: best.name, km: Math.round(best.dist) }
  const box = [best.lon - 0.002, best.lat - 0.002, best.lon + 0.002, best.lat + 0.002].join(',')
  const d = await getJson(fetcher, BSH + '?f=json&limit=5&bbox=' + box)
  const found = ((d && d.features) || []).filter((f) => f.properties.gauge_label === best.name)[0]
  if (!found) throw new Error('Pegel nicht gefunden')
  const p = found.properties
  const from = now / 1000 - 13 * 3600
  const events = (p.high_water_low_water || [])
    .map((e) => ({ t: seconds(e.event_timestamp), high: e.event === 'HW', dev: e.forecast_deviation || '' }))
    .filter((e) => e.t > from)
    .slice(0, 12)
  // Wasserstandskurve alle 30 Minuten: Vorhersage, sonst reine Gezeitenrechnung (cm über Pegelnull)
  const curve = []
  let next = 0
  ;(p.curve || []).forEach((c) => {
    const t = seconds(c.timestamp)
    const v = Number(c.measurement || c.automated_curve_forecast || c.tidal_prediction)
    if (t >= next && t > from && t < now / 1000 + 36 * 3600 && isFinite(v) && v) {
      curve.push([t, Math.round(v)])
      next = t + 1800
    }
  })
  return { name: p.gauge_label, km: Math.round(best.dist), events, curve }
}

export async function handle(req, store, fetcher) {
  if (req.method === 'PLACE') return place(req, fetcher)
  if (req.method === 'GEOCODE') return geocode(req, fetcher)
  if (req.method === 'FAVS') return favorites(store, fetcher)
  if (req.method === 'TIDE') return tide(req, fetcher)
  return undefined
}
