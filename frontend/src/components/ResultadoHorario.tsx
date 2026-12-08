import { useState } from 'react'
import type { PuntoSalida, RespuestaVentana } from '../api'
import { colorPunto, kmh, nivelNum, partirTexto, razonesRiesgo } from '../util'
import { IcoCheck, IcoCompartir, IcoCopo, IcoCerrar, IcoExclamacion, IcoViento } from './Iconos'

const SEMAFORO = [
  { clase: 'verde', texto: 'Buenas condiciones', Icono: IcoCheck },
  { clase: 'ambar', texto: 'Precaución', Icono: IcoExclamacion },
  { clase: 'rojo', texto: 'No recomendado', Icono: IcoCerrar },
]
const semaforo = (n: number) => SEMAFORO[Math.min(2, n)]

const hora = (t: string) => partirTexto(t).hora

function unir(xs: string[]) {
  return xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`
}

/** Una o dos frases simples: por qué esa hora, y qué pasa si sales en la peor. */
export function porQue(r: RespuestaVentana): string[] {
  const m = r.mejor
  if (!m) return []
  const n = nivelNum(m.nivel)
  const L: string[] = []
  if (n === 0) {
    L.push('A esa hora no hay frío extremo, viento fuerte ni niebla en ningún punto de tu ruta.')
  } else {
    const p = m.puntos.reduce((a, b) => (nivelNum(b.nivel) > nivelNum(a.nivel) ? b : a))
    const rz = razonesRiesgo(p)
    L.push(`Ojo en ${p.nombre} a las ${hora(p.llegada_texto)}: ${rz.length ? unir(rz) : 'condiciones al límite'}.`)
  }
  if (r.evitar) {
    const p = r.evitar.puntos.reduce((a, b) => (nivelNum(b.nivel) > nivelNum(a.nivel) ? b : a))
    const rz = razonesRiesgo(p)
    if (rz.length) L.push(`Si sales a las ${hora(r.evitar.salida_texto)}, en ${p.nombre} habrá ${unir(rz)}.`)
  }
  return L
}

const helada = (p: PuntoSalida) => p.temp_c != null && p.temp_c < 0
const vientoFuerte = (p: PuntoSalida) => p.viento_ms != null && p.viento_ms >= 12

export function ResultadoHorario({ r, desactualizado, onRecalcular, cargando, onDetalle, onPreguntar }: {
  r: RespuestaVentana
  desactualizado: boolean
  onRecalcular: () => void
  cargando: boolean
  onDetalle: () => void
  onPreguntar: () => void
}) {
  const [copiado, setCopiado] = useState(false)
  const m = r.mejor
  if (!m) {
    return (
      <div className="resultado">
        <p className="mensaje mensaje--error">
          No hay horas de salida en ese rango que alcancen a cubrir toda la ruta con el pronóstico disponible. Amplía el rango o acorta los tiempos.
        </p>
      </div>
    )
  }
  const n = nivelNum(m.nivel)
  const s = semaforo(n)
  const { dia, hora: hh } = partirTexto(m.salida_texto)
  const sens = m.puntos.map(p => p.sensacion_c).filter((x): x is number => x != null)
  const sensMin = sens.length ? Math.min(...sens) : null

  const compartir = async () => {
    const texto = r.texto_whatsapp ?? r.texto
    if (navigator.share) {
      try { await navigator.share({ title: `Ventana Segura · ${r.ruta}`, text: texto }); return } catch { /* cancelado */ }
    }
    if (r.texto_whatsapp) {
      window.open(`https://wa.me/?text=${encodeURIComponent(r.texto_whatsapp)}`, '_blank', 'noopener,noreferrer')
      return
    }
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 1800)
    } catch { /* el navegador no dejó copiar */ }
  }

  return (
    <div className={`resultado ${desactualizado ? 'atenuado' : ''}`}>
      {desactualizado && (
        <div className="aviso-linea">
          <span>Cambiaste la ruta o el horario.</span>
          <button type="button" className="boton boton--primario boton--chico" onClick={onRecalcular} disabled={cargando}>Volver a calcular</button>
        </div>
      )}
      <div className={`semaforo semaforo--${s.clase}`}>
        <span className="semaforo__luz"><s.Icono titulo={s.texto} /></span>
        <div>
          <span className="semaforo__rotulo">Mejor hora para salir</span>
          <div className="semaforo__hora">{hh}</div>
          <span className="semaforo__dia">{dia} · <strong>{s.texto}</strong></span>
        </div>
      </div>

      <div className="por-que">
        {porQue(r).map((l, i) => <p key={i}>{l}</p>)}
      </div>

      <table className="tabla-puntos">
        <caption className="sr-only">Así estará cada punto de tu ruta cuando llegues</caption>
        <thead>
          <tr><th scope="col">Punto</th><th scope="col">Llegas</th><th scope="col">Temp.</th><th scope="col">Viento</th></tr>
        </thead>
        <tbody>
          {m.puntos.map((p, i) => (
            <tr key={i}>
              <th scope="row">
                <span className="tabla-puntos__num" style={{ background: colorPunto(i) }} aria-hidden="true">{i + 1}</span>
                {p.nombre}
              </th>
              <td>{hora(p.llegada_texto)}</td>
              <td className={helada(p) ? 'frio' : undefined}>
                {p.temp_c != null ? `${p.temp_c.toFixed(0)} °C` : '—'}
                {helada(p) && <IcoCopo titulo="Helada" />}
              </td>
              <td className={vientoFuerte(p) ? 'fuerte' : undefined}>
                {p.viento_ms != null ? `${kmh(p.viento_ms)!.toFixed(0)} km/h` : '—'}
                {vientoFuerte(p) && <IcoViento titulo="Viento fuerte" />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="tenue nota">
        {sensMin != null && <>Sensación térmica más baja en tu paso: {sensMin.toFixed(0)} °C. </>}
        <IcoCopo /> helada (bajo 0 °C) · <IcoViento /> viento fuerte (43 km/h o más).
      </p>

      <div className="acciones-linea">
        <button type="button" className="boton boton--primario" onClick={onDetalle}>Ver otras horas</button>
        <button type="button" className="boton boton--contorno" onClick={compartir}>
          <IcoCompartir /> {copiado ? '¡Copiado!' : 'Compartir ruta'}
        </button>
      </div>
      <button type="button" className="enlace" onClick={onPreguntar}>¿Dudas? Pregúntale al asistente sobre esta ruta</button>
    </div>
  )
}
