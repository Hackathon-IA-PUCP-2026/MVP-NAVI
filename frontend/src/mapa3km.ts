import type { Dominio, RespuestaMapa } from './api'

/** Capas del mapa de 3 km. */
export type Capa = 'temp' | 'viento' | 'humedad'

export interface Mapa3km {
  n: number
  filas: number
  columnas: number
  temp: Float32Array // °C
  viento: Uint8Array // km/h
  humedad: Uint8Array // %
}

function bytes(b64: string) {
  const bin = atob(b64)
  const u = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i)
  return u
}

export function decodificar(m: RespuestaMapa): Mapa3km {
  const t = bytes(m.temp_c_x10)
  const dv = new DataView(t.buffer)
  const temp = new Float32Array(t.length / 2)
  for (let i = 0; i < temp.length; i++) temp[i] = dv.getInt16(i * 2, true) / 10
  return { n: m.horas.length, filas: m.filas, columnas: m.columnas, temp, viento: bytes(m.viento_kmh), humedad: bytes(m.humedad_pct) }
}

export function valor(m: Mapa3km, capa: Capa, h: number, fila: number, col: number) {
  const k = (h * m.filas + fila) * m.columnas + col
  return capa === 'temp' ? m.temp[k] : capa === 'viento' ? m.viento[k] : m.humedad[k]
}

// ---------------------------------------------------------------------------
// Escalas de color. Temperatura: divergente frío/calor con punto neutro en 0 °C (helada).
// Viento y humedad: secuenciales de un solo tono, claro -> oscuro. Nada de arcoíris.
// ---------------------------------------------------------------------------
export interface Escala {
  titulo: string
  unidad: string
  paradas: [number, string][]
  marcas: number[]
  nota: string
}

export const ESCALAS: Record<Capa, Escala> = {
  temp: {
    titulo: 'Temperatura', unidad: '°C',
    paradas: [[-15, '#0e3d7e'], [-10, '#2370cd'], [-5, '#6aabf1'], [0, '#efefef'], [10, '#f2a582'], [20, '#d6604d'], [30, '#8f1d1d']],
    marcas: [-15, -5, 0, 10, 20, 30],
    nota: 'Helada: bajo 0 °C (tonos azules)',
  },
  viento: {
    titulo: 'Viento', unidad: 'km/h',
    paradas: [[0, '#f4f1fd'], [15, '#d3c9f7'], [30, '#a493ee'], [45, '#6a4ce2'], [60, '#4429b0'], [80, '#24135f']],
    marcas: [0, 15, 30, 45, 60, 80],
    nota: 'Viento fuerte: desde 43 km/h',
  },
  humedad: {
    titulo: 'Humedad', unidad: '%',
    paradas: [[0, '#f3f8fe'], [40, '#cce3fd'], [60, '#9dc8f7'], [80, '#519ced'], [95, '#1b64be'], [100, '#0e3d7e']],
    marcas: [0, 20, 40, 60, 80, 100],
    nota: 'Nube o niebla probable: desde 95 %',
  },
}

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))

export function colorDe(capa: Capa, v: number): [number, number, number] {
  const p = ESCALAS[capa].paradas
  if (v <= p[0][0]) return rgb(p[0][1]) as [number, number, number]
  for (let k = 1; k < p.length; k++) {
    if (v <= p[k][0]) {
      const f = (v - p[k - 1][0]) / (p[k][0] - p[k - 1][0])
      const a = rgb(p[k - 1][1]), b = rgb(p[k][1])
      return [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * f)) as [number, number, number]
    }
  }
  return rgb(p[p.length - 1][1]) as [number, number, number]
}

/** Degradado CSS de la leyenda, de la primera a la última marca. */
export function degradado(capa: Capa) {
  const e = ESCALAS[capa]
  const a = e.marcas[0], b = e.marcas[e.marcas.length - 1]
  const pasos = e.paradas.filter(([v]) => v >= a && v <= b).map(([v, c]) => `${c} ${(((v - a) / (b - a)) * 100).toFixed(1)}%`)
  return `linear-gradient(to right, ${pasos.join(', ')})`
}

/** Imagen (data URL) de una hora: una celda de 3 km por píxel, el norte arriba. */
export function imagenHora(m: Mapa3km, capa: Capa, h: number): string {
  const c = document.createElement('canvas')
  c.width = m.columnas
  c.height = m.filas
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(m.columnas, m.filas)
  for (let fila = 0; fila < m.filas; fila++) {
    const y = m.filas - 1 - fila // fila 0 = sur
    for (let col = 0; col < m.columnas; col++) {
      const [r, g, b] = colorDe(capa, valor(m, capa, h, fila, col))
      const k = (y * m.columnas + col) * 4
      img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return c.toDataURL()
}

/** Bordes de la grilla (medio paso más allá de los centros de las celdas). */
export function limitesGrilla(d: Dominio): [[number, number], [number, number]] {
  const dlat = (d.lats[d.lats.length - 1] - d.lats[0]) / (d.lats.length - 1)
  const dlon = (d.lons[d.lons.length - 1] - d.lons[0]) / (d.lons.length - 1)
  return [[d.lats[0] - dlat / 2, d.lons[0] - dlon / 2], [d.lats[d.lats.length - 1] + dlat / 2, d.lons[d.lons.length - 1] + dlon / 2]]
}

/** Celda más cercana a (lat, lon), o null si cae fuera de la zona. */
export function celda(d: Dominio, lat: number, lon: number): { fila: number; col: number } | null {
  const [[s, o], [n, e]] = limitesGrilla(d)
  if (lat < s || lat > n || lon < o || lon > e) return null
  const fila = Math.min(d.lats.length - 1, Math.max(0, Math.round(((lat - d.lats[0]) / (d.lats[d.lats.length - 1] - d.lats[0])) * (d.lats.length - 1))))
  const col = Math.min(d.lons.length - 1, Math.max(0, Math.round(((lon - d.lons[0]) / (d.lons[d.lons.length - 1] - d.lons[0])) * (d.lons.length - 1))))
  return { fila, col }
}

/** "mié 03/07 04:00" -> "Mié 03/07 · 04:00" */
export function etiquetaHora(t: string) {
  const i = t.lastIndexOf(' ')
  const dia = t.slice(0, i)
  return `${dia.charAt(0).toUpperCase()}${dia.slice(1)} · ${t.slice(i + 1)}`
}
