import type { Dominio, Nivel, PuntoRuta, PuntoSalida } from './api'
import { NIVELES } from './api'

/** Colores de cada punto (mapa y gráfico): tonos sobrios que combinan con la paleta y no se confunden con los de riesgo. */
export const COLORES_PUNTO = ['#3f6a9e', '#2b7f74', '#85558f', '#8b5a3c', '#5a7488', '#b0607a', '#6a5a8c', '#3d7d8f']
export const colorPunto = (i: number) => COLORES_PUNTO[i % COLORES_PUNTO.length]

export const NOMBRES_SUGERIDOS = ['Inicio', 'Campamento base', 'Campamento alto', 'Collado', 'Cumbre']

export const nivelNum = (n: Nivel | number) => (typeof n === 'number' ? n : NIVELES.indexOf(n))

export const DESCRIPCION_NIVEL: Record<Nivel, string> = {
  BAJO: 'Condiciones favorables',
  MODERADO: 'Precaución: frío, viento o nubosidad',
  ALTO: 'Riesgo alto: considera otra hora',
  EXTREMO: 'Peligroso: posterga la salida',
}

/** "mar 02/07 03:00" -> { dia: "mar 02/07", hora: "03:00" } */
export function partirTexto(t: string) {
  const i = t.lastIndexOf(' ')
  return { dia: t.slice(0, i), hora: t.slice(i + 1) }
}

export const fmt = (x: number | null | undefined, dec = 0, unidad = '') =>
  x == null || !Number.isFinite(x) ? '—' : `${x.toFixed(dec)}${unidad}`

export const kmh = (ms: number | null | undefined) => (ms == null ? null : ms * 3.6)

/** Altitud del relieve de 3 km en (lat, lon), interpolación bilineal (igual que el backend). */
export function altitudRelieve(d: Dominio, lat: number, lon: number): number | null {
  const fi = indiceFraccional(d.lats, lat)
  const fj = indiceFraccional(d.lons, lon)
  if (fi == null || fj == null) return null
  const i0 = Math.min(Math.floor(fi), d.lats.length - 2)
  const j0 = Math.min(Math.floor(fj), d.lons.length - 2)
  const di = fi - i0, dj = fj - j0
  const z = d.dem
  const a = z[i0][j0] * (1 - dj) + z[i0][j0 + 1] * dj
  const b = z[i0 + 1][j0] * (1 - dj) + z[i0 + 1][j0 + 1] * dj
  return a * (1 - di) + b * di
}

function indiceFraccional(eje: number[], v: number): number | null {
  if (v < eje[0] || v > eje[eje.length - 1]) return null
  for (let k = 0; k < eje.length - 1; k++) {
    if (v <= eje[k + 1]) return k + (v - eje[k]) / (eje[k + 1] - eje[k])
  }
  return eje.length - 1
}

export const dentroDelDominio = (d: Dominio | null, lat: number, lon: number) =>
  !d || (lat >= d.lat_min && lat <= d.lat_max && lon >= d.lon_min && lon <= d.lon_max)

/** Ruta de ejemplo: sube hacia el punto más alto del relieve. */
export function rutaEjemplo(d: Dominio): PuntoRuta[] {
  const c = d.punto_mas_alto
  return [
    { nombre: 'Inicio', lat: c.lat - 0.06, lon: c.lon - 0.12, horas_desde_salida: 0, altitud_m: null },
    { nombre: 'Campamento', lat: c.lat - 0.04, lon: c.lon - 0.08, horas_desde_salida: 3, altitud_m: null },
    { nombre: 'Collado', lat: c.lat - 0.02, lon: c.lon - 0.04, horas_desde_salida: 6, altitud_m: null },
    { nombre: 'Cumbre', lat: c.lat, lon: c.lon, horas_desde_salida: 8, altitud_m: null },
  ]
}

/** Rango de horas que cruza la medianoche (p. ej. 22 a 4). */
export const cruzaMedianoche = ([h1, h2]: [number, number]) => h1 > h2

/** Por qué un punto tiene riesgo: mismos umbrales que el backend (ruta_segura.nivel). */
export function razonesRiesgo(p: PuntoSalida): string[] {
  const r: string[] = []
  if (p.sensacion_c != null && p.sensacion_c < -5) r.push(`sensación térmica de ${p.sensacion_c.toFixed(0)} °C`)
  if (p.viento_ms != null && p.viento_ms >= 8) r.push(`viento de ${(p.viento_ms * 3.6).toFixed(0)} km/h`)
  if (p.humedad_pct != null && p.humedad_pct >= 95) r.push(`humedad de ${p.humedad_pct.toFixed(0)} % (nube o niebla probable)`)
  return r
}
