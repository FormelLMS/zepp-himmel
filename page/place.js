// Ort wie in der Wetter-App: Die Zepp-App bestimmt ihn mit dem Handy und schickt den Namen mit dem Wetter auf die Uhr
import { Weather } from '@zos/sensor'

export const weatherCity = () => {
  try {
    const weather = new Weather()
    const w = weather.getForecast ? weather.getForecast() : weather.getForecastWeather()
    return String((w && w.cityName) || '').trim()
  } catch (e) {
    return ''
  }
}

// schon einmal gesuchte Orte: sofort da, auch ohne Handy. Liefert true, wenn der Ort passt
export const useCached = (data, city) => {
  if (!city) return false
  if (data.here && data.here.city === city) return true
  const hit = data.cities && data.cities[city]
  if (!hit) return false
  data.here = { lat: hit.lat, lon: hit.lon, name: city, city }
  return true
}

export const remember = (data, city, lat, lon) => {
  const cities = data.cities || {}
  delete cities[city]
  cities[city] = { lat, lon }
  Object.keys(cities).slice(0, -8).forEach((k) => delete cities[k])
  data.cities = cities
}
