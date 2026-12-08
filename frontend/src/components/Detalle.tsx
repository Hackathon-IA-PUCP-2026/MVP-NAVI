import { useEffect, useRef } from 'react'
import type { RespuestaVentana } from '../api'
import { Alternativas } from './Alternativas'
import { GraficoSeries } from './GraficoSeries'
import { IcoCerrar } from './Iconos'
import { MatrizRiesgo } from './MatrizRiesgo'
import { Recomendacion } from './Recomendacion'
import { Veredicto } from './Veredicto'

/** "Ver otras horas": todo el detalle de la ruta en una ventana encima del mapa. */
export function Detalle({ r, onCerrar, onPreguntar }: { r: RespuestaVentana; onCerrar: () => void; onPreguntar: () => void }) {
  const refCerrar = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    refCerrar.current?.focus()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [onCerrar])

  return (
    <div className="detalle-fondo" onClick={onCerrar}>
      <div className="detalle" role="dialog" aria-modal="true" aria-labelledby="t-detalle" onClick={e => e.stopPropagation()}>
        <header className="detalle__cabecera">
          <div>
            <h2 id="t-detalle">Detalle de tu ruta</h2>
            <p className="tenue">{r.ruta} · todas las horas de salida y cada punto hora a hora</p>
          </div>
          <button ref={refCerrar} type="button" className="boton-redondo" onClick={onCerrar} aria-label="Cerrar el detalle">
            <IcoCerrar />
          </button>
        </header>
        <div className="detalle__cuerpo">
          <Veredicto r={r} onPreguntar={onPreguntar} />
          <div className="detalle__fila">
            <Recomendacion r={r} />
            <div className="columna">
              <ResumenGFS r={r} />
              <Alternativas r={r} />
            </div>
          </div>
          <GraficoSeries r={r} />
          <MatrizRiesgo r={r} />
        </div>
      </div>
    </div>
  )
}

/** Cuánto se equivoca el pronóstico global (27 km) en tu ruta: el argumento del producto. */
function ResumenGFS({ r }: { r: RespuestaVentana }) {
  const difs = (r.mejor?.puntos ?? []).filter(p => p.diferencia_vs_gfs_c != null)
  if (!difs.length) return null
  const peor = difs.reduce((a, b) => (Math.abs(b.diferencia_vs_gfs_c!) > Math.abs(a.diferencia_vs_gfs_c!) ? b : a))
  const d = peor.diferencia_vs_gfs_c!
  return (
    <section className="tarjeta resumen-gfs">
      <span className="sobretitulo">Mapa de 3 km vs. pronóstico global</span>
      <div className="resumen-gfs__cifra">{Math.abs(d).toFixed(1)}<small> °C</small></div>
      <p>
        Es la mayor diferencia en tu ruta: en <strong>{peor.nombre}</strong> el pronóstico global de 27 km diría {peor.temp_gfs_c?.toFixed(1)} °C y nuestro modelo estima{' '}
        {peor.temp_c?.toFixed(1)} °C ({d < 0 ? 'más frío' : 'más cálido'}).
      </p>
    </section>
  )
}
