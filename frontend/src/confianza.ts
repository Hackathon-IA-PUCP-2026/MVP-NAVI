// Confianza del pronóstico: compara NUESTRA predicción de 3 km con otros modelos globales (ECMWF e ICON)
// a la hora de llegada a cada punto. Solo compara y muestra: no cambia el modelo ni sus predicciones.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, type ComparacionChat, type RespuestaComparacion, type RespuestaVentana } from './api'

/* ---- Umbrales: diferencia MÁXIMA entre nuestra IA y cualquiera de los otros modelos ---- */
export const UMBRAL_ALTA = { tempC: 2, vientoKmh: 10 } //  ≤ 2 °C y ≤ 10 km/h  -> alta (verde)
export const UMBRAL_MEDIA = { tempC: 4, vientoKmh: 20 } // ≤ 4 °C y ≤ 20 km/h  -> media (ámbar); más -> baja (rojo)
/** Horas del gráfico de viento en el punto más crítico. */
export const HORAS_GRAFICO = 12

export type NivelConfianza = 'alta' | 'media' | 'baja'
const ORDEN: Record<NivelConfianza, number> = { alta: 0, media: 1, baja: 2 }

export const TEXTO_NIVEL: Record<NivelConfianza, string> = {
  alta: 'Alta confianza',
  media: 'Confianza media',
  baja: 'Confianza baja',
}

export interface ValorModelo { temp: number | null; viento: number | null }

export interface FilaConfianza {
  indice: number
  nombre: string
  llegadaTexto: string // "mar 02/07 08:00"
  hora: string // "08:00"
  nuestra: ValorModelo
  /** Por clave de modelo (ecmwf, icon); null si ese modelo no tiene dato a esa hora. */
  otros: Record<string, ValorModelo | null>
  difTemp: number | null
  difViento: number | null
  /** null: no hay datos de los otros modelos a esa hora. */
  nivel: NivelConfianza | null
}

export interface Confianza {
  filas: FilaConfianza[]
  modelos: RespuestaComparacion['modelos']
  general: NivelConfianza | null
  /** "Alta confianza · revisar el punto X": la ruta sería alta salvo por un solo punto en ámbar. */
  revisar: FilaConfianza | null
  coinciden: number
  conDatos: number
  /** Nuestra IA + los modelos que respondieron. */
  fuentes: number
  /** El punto con peor confianza (para el gráfico y la pregunta al asistente). */
  critica: FilaConfianza | null
}

const claveHora = (iso: string) => iso.slice(0, 13) // "2024-07-02T08"
const num = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? null : x)

function nivelDe(difTemp: number, difViento: number): NivelConfianza {
  if (difTemp <= UMBRAL_ALTA.tempC && difViento <= UMBRAL_ALTA.vientoKmh) return 'alta'
  if (difTemp <= UMBRAL_MEDIA.tempC && difViento <= UMBRAL_MEDIA.vientoKmh) return 'media'
  return 'baja'
}

/** Cuánto se pasa del umbral de "alta" (para elegir el punto más crítico). */
const exceso = (f: FilaConfianza) =>
  Math.max((f.difTemp ?? 0) / UMBRAL_ALTA.tempC, (f.difViento ?? 0) / UMBRAL_ALTA.vientoKmh)

export function evaluarConfianza(r: RespuestaVentana, c: RespuestaComparacion): Confianza | null {
  if (!r.mejor) return null
  const indiceHora = new Map(c.horas.map((h, k) => [claveHora(h), k]))
  const conDato = new Set<string>()

  const filas: FilaConfianza[] = r.mejor.puntos.map((p, i) => {
    const k = indiceHora.get(claveHora(p.llegada))
    const serie = c.puntos[i]
    const nuestra = { temp: num(p.temp_c), viento: p.viento_ms == null ? null : p.viento_ms * 3.6 }
    const otros: Record<string, ValorModelo | null> = {}
    let difTemp: number | null = null
    let difViento: number | null = null
    for (const m of c.modelos) {
      const temp = k == null ? null : num(serie?.temp_c[m.id]?.[k])
      const viento = k == null ? null : num(serie?.viento_kmh[m.id]?.[k])
      otros[m.id] = temp == null && viento == null ? null : { temp, viento }
      if (temp != null && nuestra.temp != null) difTemp = Math.max(difTemp ?? 0, Math.abs(nuestra.temp - temp))
      if (viento != null && nuestra.viento != null) difViento = Math.max(difViento ?? 0, Math.abs(nuestra.viento - viento))
      if (otros[m.id]) conDato.add(m.id)
    }
    const nivel = difTemp == null && difViento == null ? null : nivelDe(difTemp ?? 0, difViento ?? 0)
    return {
      indice: i, nombre: p.nombre, llegadaTexto: p.llegada_texto, hora: p.llegada.slice(11, 16),
      nuestra, otros, difTemp, difViento, nivel,
    }
  })

  const evaluadas = filas.filter(f => f.nivel)
  const peor = evaluadas.reduce<NivelConfianza | null>(
    (a, f) => (a == null || ORDEN[f.nivel!] > ORDEN[a] ? f.nivel : a), null)
  const medias = evaluadas.filter(f => f.nivel === 'media')
  const soloUnaMedia = peor === 'media' && medias.length === 1
  const critica = evaluadas.length
    ? evaluadas.reduce((a, f) => (ORDEN[f.nivel!] > ORDEN[a.nivel!] || (f.nivel === a.nivel && exceso(f) > exceso(a)) ? f : a))
    : null

  return {
    filas,
    modelos: c.modelos,
    general: soloUnaMedia ? 'alta' : peor,
    revisar: soloUnaMedia ? medias[0] : null,
    coinciden: evaluadas.filter(f => f.nivel === 'alta').length,
    conDatos: evaluadas.length,
    fuentes: 1 + conDato.size,
    critica,
  }
}

/** "3 modelos coinciden en 2 de 3 puntos". */
export function fraseCoinciden(c: Confianza) {
  if (!c.conDatos) return 'Los otros modelos no tienen datos para estas horas.'
  return `${c.fuentes} modelos coinciden en ${c.coinciden} de ${c.conDatos} ${c.conDatos === 1 ? 'punto' : 'puntos'}`
}

export const fmtTemp = (t: number | null) => (t == null ? '–' : `${Math.round(t) === 0 ? 0 : Math.round(t)} °C`)
export const fmtViento = (v: number | null) => (v == null ? '–' : `${Math.round(v)}`)
export const fmtValor = (v: ValorModelo | null) => (v ? `${fmtTemp(v.temp)} · ${fmtViento(v.viento)}` : 's/d')

/**
 * Consejo en lenguaje simple para los puntos ámbar o rojos: una línea por punto con lo que difiere
 * y una sola recomendación al final ("lleva cortaviento y define un punto de retorno").
 */
export function consejos(filas: FilaConfianza[]): { lineas: { punto: string; detalle: string }[]; accion: string } | null {
  const malas = filas.filter(f => f.nivel === 'media' || f.nivel === 'baja')
  if (!malas.length) return null
  const rango = (xs: (number | null)[], fmt: (x: number) => string) => {
    const v = xs.filter((x): x is number => x != null)
    if (!v.length) return '–'
    const a = Math.min(...v), b = Math.max(...v)
    return Math.round(a) === Math.round(b) ? fmt(a) : `${fmt(a)} a ${fmt(b)}`
  }
  let viento = false, temp = false
  const lineas = malas.map(f => {
    const otros = Object.values(f.otros).filter((v): v is ValorModelo => !!v)
    const partes: string[] = []
    if ((f.difViento ?? 0) > UMBRAL_ALTA.vientoKmh) {
      viento = true
      partes.push(`viento: nuestra IA ${fmtViento(f.nuestra.viento)} km/h, los otros ${rango(otros.map(o => o.viento), x => `${Math.round(x)}`)} km/h`)
    }
    if ((f.difTemp ?? 0) > UMBRAL_ALTA.tempC) {
      temp = true
      partes.push(`temperatura: nuestra IA ${fmtTemp(f.nuestra.temp)}, los otros ${rango(otros.map(o => o.temp), fmtTemp)}`)
    }
    return { punto: f.nombre, detalle: partes.join(' · ') }
  })
  const llevar = viento && temp ? 'lleva cortaviento y una capa extra de abrigo' : viento ? 'lleva cortaviento' : 'lleva una capa extra de abrigo'
  const donde = malas.length === 1 ? `En ${malas[0].nombre} los modelos no coinciden` : 'Donde los modelos no coinciden'
  return { lineas, accion: `${donde}: ${llevar} y define un punto de retorno.` }
}

/** La tabla en texto, para pasársela al asistente. */
export function paraChat(c: Confianza): ComparacionChat {
  const veredicto = c.general
    ? `${TEXTO_NIVEL[c.general]}${c.revisar ? ` · revisar ${c.revisar.nombre}` : ''}. ${fraseCoinciden(c)}.`
    : fraseCoinciden(c)
  return {
    veredicto,
    filas: c.filas.map(f => ({
      punto: f.nombre,
      llegada: f.llegadaTexto,
      nuestra_ia: fmtValor(f.nuestra),
      ecmwf: fmtValor(f.otros.ecmwf ?? null),
      icon: fmtValor(f.otros.icon ?? null),
      confianza: f.nivel ?? 'sin datos',
    })),
  }
}

/** Pregunta que se deja escrita en el chat al tocar "Preguntarle a NAVI por qué". */
export function preguntaPorQue(c: Confianza) {
  const f = c.critica
  if (f && f.nivel && f.nivel !== 'alta') return `¿Por qué en ${f.nombre} los modelos no coinciden y qué debería hacer?`
  return '¿Por qué el pronóstico de mi ruta tiene alta confianza?'
}

export interface SerieGrafico {
  etiquetas: string[]
  nuestra: (number | null)[]
  minimo: (number | null)[]
  maximo: (number | null)[]
  llegada: number // índice dentro de la ventana, -1 si cae fuera
}

/** Viento en el punto crítico: 12 h desde 2 h antes de la salida, con el rango (mín–máx) de los otros modelos. */
export function serieViento(r: RespuestaVentana, c: RespuestaComparacion, f: FilaConfianza): SerieGrafico | null {
  const s = r.series.puntos[f.indice]
  const llegada = r.mejor?.puntos[f.indice]?.llegada
  if (!s || !r.mejor || !llegada) return null
  const horas = r.series.horas
  const salida = horas.indexOf(r.mejor.salida)
  const ini = Math.max(0, Math.min((salida < 0 ? 0 : salida) - 2, horas.length - HORAS_GRAFICO))
  const ventana = horas.slice(ini, ini + HORAS_GRAFICO)
  const indiceHora = new Map(c.horas.map((h, k) => [claveHora(h), k]))
  const otros = c.puntos[f.indice]?.viento_kmh ?? {}
  const minimo: (number | null)[] = []
  const maximo: (number | null)[] = []
  for (const h of ventana) {
    const k = indiceHora.get(claveHora(h))
    const v = k == null ? [] : Object.values(otros).map(serie => num(serie?.[k])).filter((x): x is number => x != null)
    minimo.push(v.length ? Math.min(...v) : null)
    maximo.push(v.length ? Math.max(...v) : null)
  }
  return {
    etiquetas: ventana.map(h => `${h.slice(11, 13)}h`),
    nuestra: ventana.map((_, j) => num(s.viento_ms[ini + j]) == null ? null : Math.round(s.viento_ms[ini + j] * 36) / 10),
    minimo,
    maximo,
    llegada: ventana.findIndex(h => claveHora(h) === claveHora(llegada)),
  }
}

export type EstadoComparacion = 'inactivo' | 'cargando' | 'ok' | 'error'

/**
 * Pide la comparación la primera vez que se abre la sección (y otra vez si cambia el resultado).
 * El servidor la guarda 1 h en caché. Si falla, solo esta sección lo muestra: el resto sigue igual.
 */
export function useConfianza(r: RespuestaVentana | null, activa: boolean) {
  const [estado, setEstado] = useState<{ clave: string; tipo: EstadoComparacion; datos?: RespuestaComparacion }>({ clave: '', tipo: 'inactivo' })
  const clave = r?.mejor ? `${r.generado_utc}|${r.ruta}|${r.mejor.salida}` : ''

  const pedir = useCallback(() => {
    if (!r?.mejor) return
    const k = clave
    const horas = r.series.horas
    setEstado({ clave: k, tipo: 'cargando' })
    api.comparar({
      puntos: r.series.puntos.map(p => ({ lat: p.lat, lon: p.lon, altitud_m: p.altitud_m })),
      desde: horas[0]?.slice(0, 10),
      hasta: horas[horas.length - 1]?.slice(0, 10),
    })
      .then(datos => setEstado(e => (e.clave === k ? { clave: k, tipo: 'ok', datos } : e)))
      .catch(() => setEstado(e => (e.clave === k ? { clave: k, tipo: 'error' } : e)))
  }, [r, clave])

  useEffect(() => {
    if (activa && clave && estado.clave !== clave) pedir()
  }, [activa, clave, estado.clave, pedir])

  const vigente = estado.clave === clave ? estado : { clave, tipo: 'inactivo' as const }
  const confianza = useMemo(
    () => (r && vigente.tipo === 'ok' && vigente.datos ? evaluarConfianza(r, vigente.datos) : null),
    [r, vigente.tipo, vigente.datos],
  )
  return { estado: vigente.tipo, datos: vigente.datos ?? null, confianza, reintentar: pedir }
}
