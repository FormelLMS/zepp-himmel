// Sonne nach NOAA, Mond nach SunCalc (V. Agafonkin, BSD-2), Mondphasen nach Meeus Kap. 49
const RAD = Math.PI / 180
const DAY = 864e5
const E = RAD * 23.4397
const toDays = (ms) => ms / DAY - 0.5 + 2440588 - 2451545
const fromJulian = (j) => (j + 0.5 - 2440588) * DAY
const ra = (l, b) => Math.atan2(Math.sin(l) * Math.cos(E) - Math.tan(b) * Math.sin(E), Math.cos(l))
const dec = (l, b) => Math.asin(Math.sin(b) * Math.cos(E) + Math.cos(b) * Math.sin(E) * Math.sin(l))
const sidereal = (d, lw) => RAD * (280.16 + 360.9856235 * d) - lw
const anomaly = (d) => RAD * (357.5291 + 0.98560028 * d)
const ecliptic = (M) =>
  M + RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + RAD * 102.9372 + Math.PI

// Deklination und Zeitgleichung (Minuten) nach NOAA
const solar = (ms) => {
  const T = (ms / DAY + 2440587.5 - 2451545) / 36525
  const L = RAD * ((280.46646 + T * (36000.76983 + T * 0.0003032)) % 360)
  const M = RAD * (357.52911 + T * (35999.05029 - 0.0001537 * T))
  const ex = 0.016708634 - T * (0.000042037 + 0.0000001267 * T)
  const C = Math.sin(M) * (1.914602 - T * 0.004817) + Math.sin(2 * M) * (0.019993 - 0.000101 * T) + Math.sin(3 * M) * 0.000289
  const omega = RAD * (125.04 - 1934.136 * T)
  const lambda = L + RAD * (C - 0.00569 - 0.00478 * Math.sin(omega))
  const eps = RAD * (23.439291 - 0.0130042 * T + 0.00256 * Math.cos(omega))
  const y = Math.tan(eps / 2) ** 2
  const eot = y * Math.sin(2 * L) - 2 * ex * Math.sin(M) + 4 * ex * y * Math.sin(M) * Math.cos(2 * L) -
    0.5 * y * y * Math.sin(4 * L) - 1.25 * ex * ex * Math.sin(2 * M)
  return { dec: Math.asin(Math.sin(eps) * Math.sin(lambda)), eot: (eot / RAD) * 4 }
}
// Auf-/Untergang für den Tag, dessen Mittag bei noon liegt; h = Höhe des Sonnenmittelpunkts in Grad
export function sunTimes(noon, lat, lon, h = -0.833) {
  const phi = lat * RAD
  const base = Math.floor(noon / DAY) * DAY
  const event = (sign) => {
    let t = base + DAY / 2
    for (let i = 0; i < 2; i++) {
      const s = solar(t)
      const c = (Math.sin(h * RAD) - Math.sin(phi) * Math.sin(s.dec)) / (Math.cos(phi) * Math.cos(s.dec))
      if (c < -1 || c > 1) return null
      t = base + (720 - 4 * lon - s.eot + sign * 4 * (Math.acos(c) / RAD)) * 60000
    }
    return t
  }
  return { rise: event(-1), set: event(1) }
}

const moonCoords = (d) => {
  const L = RAD * (218.316 + 13.176396 * d)
  const M = RAD * (134.963 + 13.064993 * d)
  const F = RAD * (93.272 + 13.22935 * d)
  const D = RAD * (297.85 + 12.190749 * d)
  const Ms = anomaly(d)
  const s = Math.sin
  // wichtigste Störglieder, damit Auf-/Untergang auf wenige Minuten stimmen
  const l = L + RAD * (6.289 * s(M) + 1.274 * s(2 * D - M) + 0.658 * s(2 * D) + 0.214 * s(2 * M) - 0.186 * s(Ms) - 0.114 * s(2 * F))
  const b = RAD * (5.128 * s(F) + 0.281 * s(M + F) + 0.278 * s(M - F) + 0.173 * s(2 * D - F))
  return { ra: ra(l, b), dec: dec(l, b), dist: 385001 - 20905 * Math.cos(M) }
}
const moonAltitude = (ms, lat, lon) => {
  const d = toDays(ms)
  const c = moonCoords(d)
  const H = sidereal(d, -lon * RAD) - c.ra
  const phi = lat * RAD
  const h = Math.asin(Math.sin(phi) * Math.sin(c.dec) + Math.cos(phi) * Math.cos(c.dec) * Math.cos(H))
  // Aufgang des oberen Rands: Parallaxe 0,95° minus Refraktion 0,57° und Radius 0,26°
  return h - 0.125 * RAD
}
// Mondauf-/-untergang in den 24 h ab start (null, wenn es an dem Tag keinen gibt)
export function moonTimes(start, lat, lon) {
  let rise = null
  let set = null
  let prev = moonAltitude(start, lat, lon)
  const step = 10 * 60000
  for (let t = start + step; t <= start + DAY; t += step) {
    const h = moonAltitude(t, lat, lon)
    const at = t - step + (step * prev) / (prev - h)
    if (prev < 0 && h >= 0 && rise === null) rise = at
    if (prev >= 0 && h < 0 && set === null) set = at
    prev = h
  }
  return { rise, set }
}
// beleuchteter Anteil 0..1
export function moonFraction(ms) {
  const d = toDays(ms)
  const M = anomaly(d)
  const L = ecliptic(M)
  const s = { dec: dec(L, 0), ra: ra(L, 0) }
  const m = moonCoords(d)
  const sd = 149598000
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra))
  const inc = Math.atan2(sd * Math.sin(phi), m.dist - sd * Math.cos(phi))
  return (1 + Math.cos(inc)) / 2
}
// Zeitpunkt von Neumond (k ganz) bzw. Vollmond (k + 0.5)
const phaseTime = (k) => {
  const T = k / 1236.85
  const full = k - Math.floor(k) > 0.25
  const Ec = 1 - 0.002516 * T
  const M = RAD * (2.5534 + 29.1053567 * k - 0.0000014 * T * T)
  const Mp = RAD * (201.5643 + 385.81693528 * k + 0.0107582 * T * T)
  const F = RAD * (160.7108 + 390.67050284 * k - 0.0016118 * T * T)
  const O = RAD * (124.7746 - 1.56375588 * k)
  const s = Math.sin
  let j = 2451550.09766 + 29.530588861 * k + 0.00015437 * T * T
  j += (full ? -0.40614 : -0.4072) * s(Mp) + (full ? 0.17302 : 0.17241) * Ec * s(M) +
    (full ? 0.01614 : 0.01608) * s(2 * Mp) + (full ? 0.01043 : 0.01039) * s(2 * F) +
    (full ? 0.00734 : 0.00739) * Ec * s(Mp - M) - (full ? 0.00515 : 0.00514) * Ec * s(Mp + M) +
    (full ? 0.00209 : 0.00208) * Ec * Ec * s(2 * M) - 0.00111 * s(Mp - 2 * F) -
    0.00057 * s(Mp + 2 * F) + 0.00056 * Ec * s(2 * Mp + M) - 0.00042 * s(3 * Mp) +
    0.00042 * Ec * s(M + 2 * F) + 0.00038 * Ec * s(M - 2 * F) - 0.00024 * Ec * s(2 * Mp - M) - 0.00017 * s(O)
  return fromJulian(j - 69 / 86400)
}
// letzter und nächster Zeitpunkt; offset 0 = Neumond, 0.5 = Vollmond
export function moonPhaseAround(ms, offset) {
  const base = Math.floor((toDays(ms) / 365.25) * 12.3685) - 3
  let last = null
  for (let k = base; k < base + 8; k++) {
    const t = phaseTime(k + offset)
    if (t > ms) return { last, next: t }
    last = t
  }
  return { last, next: null }
}
