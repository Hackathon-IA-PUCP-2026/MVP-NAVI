// Contrato con el backend (app/api.py). Ejemplos completos en docs/ejemplo_peticion.json y docs/ejemplo_respuesta.json.

export type Nivel = 'BAJO' | 'MODERADO' | 'ALTO' | 'EXTREMO'
export const NIVELES: Nivel[] = ['BAJO', 'MODERADO', 'ALTO', 'EXTREMO']

export interface PuntoRuta {
  nombre: string
  lat: number
  lon: number
  horas_desde_salida: number
  altitud_m: number | null
}

export interface PeticionVentana {
  nombre: string
  puntos: PuntoRuta[]
  salida_entre: [number, number]
  horas?: number
}

export interface Dominio {
  lat_min: number
  lat_max: number
  lon_min: number
  lon_max: number
  centro: [number, number]
  lats: number[] // 70, sur -> norte
  lons: number[] // 35, oeste -> este
  dem: number[][] // 70 x 35, metros
  punto_mas_alto: { lat: number; lon: number; altitud_m: number }
}

export interface Salud {
  ok: boolean
  modelo: 'modelo' | 'relleno'
  descripcion: string
  demo_gfs: boolean
  asistente?: boolean // true si el backend tiene GEMINI_API_KEY
}

export interface MensajeChat {
  rol: 'usuario' | 'asistente'
  texto: string
}

export interface PuntoSalida {
  nombre: string
  llegada: string
  llegada_texto: string
  temp_c: number | null
  sensacion_c: number | null
  viento_ms: number | null
  humedad_pct: number | null
  temp_gfs_c: number | null
  diferencia_vs_gfs_c: number | null
  nivel: Nivel
}

export interface Salida {
  salida: string
  salida_texto: string
  nivel: Nivel
  nivel_num: number
  carga: number
  puntos: PuntoSalida[]
}

export interface SeriePunto {
  nombre: string
  lat: number
  lon: number
  altitud_m: number | null
  altitud_relieve_3km_m: number | null
  temp_c: number[]
  sensacion_c: number[]
  viento_ms: number[]
  humedad_pct: number[]
  temp_gfs_c: number[]
  nivel_num: number[]
}

export interface RespuestaVentana {
  ruta: string
  modelo: 'modelo' | 'relleno'
  modelo_descripcion: string
  fuente_gfs: string
  generado_utc: string
  zona_horaria: string
  mejor: Salida | null
  alternativas: Salida[]
  evitar: Salida | null
  series: { horas: string[]; horas_texto: string[]; puntos: SeriePunto[] }
  niveles: Nivel[]
  texto: string
  texto_whatsapp: string | null
  aviso: string
}

/** /api/comparar: series horarias de otros modelos globales en cada punto (hora de Lima). */
export interface RespuestaComparacion {
  fuente: string
  modelos: { id: string; nombre: string; resolucion_km: number }[]
  horas: string[]
  puntos: {
    temp_c: Record<string, (number | null)[] | null>
    viento_kmh: Record<string, (number | null)[] | null>
    humedad_pct: Record<string, (number | null)[] | null>
  }[]
}

/** La tabla de la sección Confianza, tal como se le pasa al asistente. */
export interface ComparacionChat {
  veredicto: string
  filas: { punto: string; llegada: string; nuestra_ia: string; ecmwf: string; icon: string; confianza: string }[]
}

export interface PeriodoAlerta { desde: string; hasta: string; horas: number }

export interface AlertaZona {
  tipo: 'helada' | 'viento' | 'frio'
  titulo: string
  criterio: string
  peor: number
  unidad: string
  periodos: PeriodoAlerta[]
}

export interface ZonaMapa {
  nombre: string
  detalle: string
  desde_m: number
  hasta_m: number | null
  alertas: AlertaZona[]
  temp_min_c: number[]
  sensacion_min_c: number[]
  viento_max_kmh: number[]
  humedad_max_pct: number[]
}

/** /api/mapa: mapas de 3 km hora por hora, codificados en base64 ([hora][fila sur->norte][columna oeste->este]). */
export interface RespuestaMapa {
  fuente_gfs: string
  demo: boolean
  modelo: 'modelo' | 'relleno'
  modelo_descripcion: string
  actualizado_utc: string
  horas: string[]
  horas_texto: string[]
  filas: number
  columnas: number
  temp_c_x10: string // int16 little-endian, °C x 10
  viento_kmh: string // uint8
  humedad_pct: string // uint8
  zonas: ZonaMapa[]
}

async function leer<T>(r: Response): Promise<T> {
  let cuerpo: unknown = null
  try {
    cuerpo = await r.json()
  } catch {
    /* respuesta sin JSON */
  }
  if (!r.ok) {
    const detalle = (cuerpo as { detail?: unknown } | null)?.detail
    const msg = typeof detalle === 'string'
      ? detalle
      : Array.isArray(detalle)
        ? detalle.map((d: { msg?: string }) => d.msg).filter(Boolean).join('; ')
        : `Error ${r.status}`
    throw new Error(msg || `Error ${r.status}`)
  }
  return cuerpo as T
}

export const api = {
  salud: () => fetch('/api/salud').then(r => leer<Salud>(r)),
  dominio: () => fetch('/api/dominio').then(r => leer<Dominio>(r)),
  ventana: (p: PeticionVentana) =>
    fetch('/api/ventana', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(p),
    }).then(r => leer<RespuestaVentana>(r)),
  mapa: () => fetch('/api/mapa').then(r => leer<RespuestaMapa>(r)),
  comparar: (p: { puntos: { lat: number; lon: number; altitud_m: number | null }[]; desde?: string; hasta?: string }) =>
    fetch('/api/comparar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(p),
    }).then(r => leer<RespuestaComparacion>(r)),
  asistente: (p: {
    pregunta: string
    historial: MensajeChat[]
    resultado: RespuestaVentana | Record<string, never>
    comparacion?: ComparacionChat | null
  }) =>
    fetch('/api/asistente', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(p),
    }).then(r => leer<{ respuesta: string }>(r)),
}
