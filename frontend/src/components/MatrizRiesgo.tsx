import type { RespuestaVentana } from '../api'
import { NIVELES } from '../api'
import { colorPunto } from '../util'

/**
 * Riesgo hora por hora en cada punto (filas) y, resaltado, el paso de la mejor salida:
 * en qué hora estarás en cada punto.
 */
export function MatrizRiesgo({ r }: { r: RespuestaVentana }) {
  const { horas, horas_texto, puntos } = r.series
  const paso = new Map<number, number>() // fila -> columna de llegada
  r.mejor?.puntos.forEach((p, i) => paso.set(i, horas.indexOf(p.llegada)))

  return (
    <section className="tarjeta" aria-labelledby="t-matriz">
      <h2 id="t-matriz">Riesgo hora por hora en cada punto</h2>
      <p className="tenue">Cada casilla es el riesgo si estuvieras en ese punto a esa hora. Las casillas con borde son tu paso con la mejor salida.</p>
      <div className="matriz" role="img" aria-label="Matriz de riesgo por punto y hora">
        <div className="matriz__rejilla" style={{ gridTemplateColumns: `minmax(110px, max-content) repeat(${horas.length}, minmax(14px, 1fr))` }}>
          {puntos.map((p, i) => (
            <div className="matriz__fila" key={i} style={{ display: 'contents' }}>
              <div className="matriz__etiqueta">
                <i style={{ background: colorPunto(i) }} />
                {p.nombre}
              </div>
              {p.nivel_num.map((n, k) => (
                <div
                  key={k}
                  className={`matriz__celda nivel-${n} ${paso.get(i) === k ? 'matriz__celda--paso' : ''} ${horas[k].endsWith('T00:00:00') ? 'matriz__celda--dia' : ''}`}
                  title={`${p.nombre} · ${horas_texto[k]} · ${NIVELES[n]}`}
                />
              ))}
            </div>
          ))}
          <div />
          {horas_texto.map((t, k) => {
            const h = t.slice(-5)
            const mostrar = h === '00:00' || h === '06:00' || h === '12:00' || h === '18:00'
            return (
              <div key={k} className="matriz__hora">
                {mostrar ? (h === '00:00' ? t.slice(0, t.length - 6) : h.slice(0, 2) + 'h') : ''}
              </div>
            )
          })}
        </div>
      </div>
      <div className="leyenda">
        {NIVELES.map((n, i) => (
          <span key={n}><i className={`nivel-${i}`} />{n}</span>
        ))}
      </div>
    </section>
  )
}
