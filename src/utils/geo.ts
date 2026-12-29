import { t } from '@/i18n'

export interface LatLng {
  lat: number
  lng: number
}

export interface GridAddressParts {
  country?: string
  province?: string
  city?: string
  district?: string
}

export function gridToLatLng(grid?: string | null): LatLng | null {
  const raw = String(grid || '')
    .trim()
    .toUpperCase()
  if (raw.length < 4) return null
  const clean = raw.length >= 6 ? raw.slice(0, 6) : raw.slice(0, 4)
  if (!/^[A-R]{2}\d{2}([A-X]{2})?$/.test(clean)) return null

  let lng = (clean.charCodeAt(0) - 65) * 20 - 180
  let lat = (clean.charCodeAt(1) - 65) * 10 - 90
  lng += parseInt(clean[2], 10) * 2
  lat += parseInt(clean[3], 10) * 1

  if (clean.length >= 6) {
    lng += ((clean.charCodeAt(4) - 65) * 5) / 60
    lat += ((clean.charCodeAt(5) - 65) * 2.5) / 60
    lng += 2.5 / 60
    lat += 1.25 / 60
  } else {
    lng += 1
    lat += 0.5
  }

  return { lat, lng }
}

export function latLngToGrid(latitude: number, longitude: number): string {
  const lat = Math.max(-90, Math.min(90 - Number.EPSILON, Number(latitude))) + 90
  const lng = Math.max(-180, Math.min(180 - Number.EPSILON, Number(longitude))) + 180
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return ''

  const fieldLng = Math.floor(lng / 20)
  const fieldLat = Math.floor(lat / 10)
  const squareLng = Math.floor((lng % 20) / 2)
  const squareLat = Math.floor(lat % 10)
  const subLng = Math.floor((((lng % 20) % 2) * 60) / 5)
  const subLat = Math.floor(((lat % 1) * 60) / 2.5)

  return `${String.fromCharCode(65 + fieldLng)}${String.fromCharCode(65 + fieldLat)}${squareLng}${squareLat}${String.fromCharCode(65 + subLng)}${String.fromCharCode(65 + subLat)}`
}

export function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function calcBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const y = Math.sin(dLon) * Math.cos((lat2 * Math.PI) / 180)
  const x =
    Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
    Math.sin((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.cos(dLon)
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

export function bearingToDirection(bearing: number): string {
  const dirs: Array<[number, string]> = [
    [22.5, t('dashboard.directions.n')],
    [67.5, t('dashboard.directions.ne')],
    [112.5, t('dashboard.directions.e')],
    [157.5, t('dashboard.directions.se')],
    [202.5, t('dashboard.directions.s')],
    [247.5, t('dashboard.directions.sw')],
    [292.5, t('dashboard.directions.w')],
    [337.5, t('dashboard.directions.nw')],
    [360, t('dashboard.directions.n')]
  ]
  for (const [limit, label] of dirs) {
    if (bearing < limit) return label
  }
  return t('dashboard.directions.n')
}

export function formatDistanceKm(distKm: number): string {
  if (!Number.isFinite(distKm)) return ''
  if (distKm < 1) return `${Math.round(distKm * 1000)}m`
  return `${distKm.toFixed(1)}km`
}

export function formatCoordinate(value: number): string {
  return Number(value)
    .toFixed(5)
    .replace(/\.?0+$/, '')
}

export function splitCoordinate(value: number): { integer: string; fraction: string } {
  const [integer, fraction = ''] = formatCoordinate(value).split('.')
  return { integer, fraction }
}

export function formatGridAddress(addr?: GridAddressParts | null): string {
  if (!addr) return ''
  const parts: string[] = []
  for (const seg of [addr.province, addr.city, addr.district]) {
    const clean = (seg || '').trim()
    if (clean && !parts.includes(clean)) parts.push(clean)
  }
  if (parts.length > 0) return parts.join('-')
  return (addr.country || '').trim()
}
