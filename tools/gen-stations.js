// Holt die Nordsee-Pegel mit Gezeiten vom BSH und schreibt app-side/stations.js
const fs = require('fs')
const BASE = 'https://gdi.bsh.de/ldproxy/rest/services/WaterLevelForecast/collections/waterlevelforecastdata/items'

async function main() {
  const found = []
  for (let offset = 0; offset < 1000; offset += 25) {
    const res = await fetch(`${BASE}?f=json&limit=25&offset=${offset}`)
    if (!res.ok) throw new Error('BSH antwortet ' + res.status)
    const features = (await res.json()).features || []
    for (const f of features) {
      const p = f.properties
      const tidal = (p.high_water_low_water || []).some((e) => e.event === 'HW')
      if (tidal && p.region === 'north_sea') found.push([p.gauge_label, +p.latitude, +p.longitude])
    }
    if (features.length < 25) break
  }
  if (found.length < 20) throw new Error('Nur ' + found.length + ' Pegel gefunden, Format geändert?')
  fs.writeFileSync(__dirname + '/../app-side/stations.js',
    '// Erzeugt von tools/gen-stations.js (BSH, CC BY 4.0)\nexport const STATIONS = ' + JSON.stringify(found) + '\n')
  console.log(found.length + ' Pegel')
}
main().catch((e) => { console.error(e.message); process.exit(1) })
