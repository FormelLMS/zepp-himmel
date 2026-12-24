import { sunTimes, moonTimes, moonFraction, moonPhaseAround } from './astro'

export const DAY = 864e5
export const pad = (n) => (n < 10 ? '0' + n : '' + n)

// EU-Sommerzeit: letzter Sonntag im März bis letzter Sonntag im Oktober, 01:00 UTC
const euOffset = (ms) => {
  const y = new Date(ms).getUTCFullYear()
  const lastSunday = (m) => {
    const end = Date.UTC(y, m, 31, 1)
    return end - new Date(end).getUTCDay() * DAY
  }
  return ms >= lastSunday(2) && ms < lastSunday(9) ? 120 : 60
}
// Zeitrechnung mit dem Versatz der Uhr (in Minuten)
export const clockFor = (now, offset) => {
  const off = (ms) => (offset === euOffset(now) ? euOffset(ms) : offset) * 60000
  const local = (ms) => new Date(ms + off(ms))
  return {
    local,
    time: (ms) => {
      if (ms === null || ms === undefined) return '–'
      const d = local(ms + 30000)
      return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes())
    },
    date: (ms) => pad(local(ms).getUTCDate()) + '.' + pad(local(ms).getUTCMonth() + 1) + '.',
    weekday: (ms) => ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][local(ms).getUTCDay()],
    dayNumber: (ms) => Math.floor((ms + off(ms)) / DAY),
    midnight: (ms) => Math.floor((ms + off(ms)) / DAY) * DAY - off(ms)
  }
}
export const span = (ms) => {
  const min = Math.max(0, Math.round(ms / 60000))
  return Math.floor(min / 60) + ':' + pad(min % 60)
}

export function sunInfo(now, clock, lat, lon) {
  const noon = clock.midnight(now) + DAY / 2
  const today = sunTimes(noon, lat, lon)
  const civil = sunTimes(noon, lat, lon, -6)
  const tomorrow = sunTimes(noon + DAY, lat, lon)
  const info = { today, civil, isDay: false, label: '', left: '–', progress: 0 }
  if (today.rise === null) return info
  info.length = today.set - today.rise
  if (now < today.rise) {
    info.label = 'Sonnenaufgang in'
    info.left = span(today.rise - now) + ' h'
    info.progress = -1
  } else if (now < today.set) {
    info.label = 'Sonnenuntergang in'
    info.left = span(today.set - now) + ' h'
    info.isDay = true
    info.progress = (now - today.rise) / info.length
  } else {
    info.label = 'Sonnenaufgang in'
    info.left = tomorrow.rise === null ? '–' : span(tomorrow.rise - now) + ' h'
    info.progress = 2
  }
  return info
}

export function moonInfo(now, clock, lat, lon) {
  const full = moonPhaseAround(now, 0.5)
  const fresh = moonPhaseAround(now, 0)
  const days = (ms) => clock.dayNumber(ms) - clock.dayNumber(now)
  const when = (name, ms) => {
    const n = days(ms)
    if (n === 0) return name + ' heute ' + clock.time(ms)
    return name + ' in ' + n + (n === 1 ? ' Tag (' : ' Tagen (') + clock.date(ms) + ')'
  }
  const waxing = full.next < fresh.next
  const lastName = waxing ? 'Neumond' : 'Vollmond'
  const last = waxing ? fresh.last : full.last
  const ago = -days(last)
  const age = (now - fresh.last) / (fresh.next - fresh.last)
  return {
    percent: Math.round(moonFraction(now) * 100),
    trend: waxing ? 'zunehmend' : 'abnehmend',
    image: Math.round(age * 30) % 30,
    last: lastName + ' war ' + (ago === 0 ? 'heute ' + clock.time(last) : ago === 1 ? 'gestern ' + clock.time(last) : 'am ' + clock.date(last)),
    full: when('Vollmond', full.next),
    fresh: when('Neumond', fresh.next),
    times: moonTimes(clock.midnight(now), lat, lon)
  }
}

export const distanceKm = (a, b, c, d) => {
  const x = (d - b) * Math.cos(((a + c) / 2) * Math.PI / 180)
  const y = c - a
  return Math.sqrt(x * x + y * y) * 111.2
}

export const NEAR_KM = 25 // bis zu dieser Entfernung zählt ein Pegel als "hier"
export const FAV_KM = 40
// Versatz der Uhr zu UTC in Minuten
export const offsetOf = (sensor) => {
  const utc = Math.floor(sensor.getTime() / 60000) % 1440
  const local = sensor.getHours() * 60 + sensor.getMinutes()
  return Math.round((((local - utc + 2160) % 1440) - 720) / 15) * 15
}
