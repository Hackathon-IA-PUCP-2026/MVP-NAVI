import type { RespuestaVentana } from '../api'
import { nivelNum, partirTexto } from '../util'
import { ChipNivel } from './ChipNivel'

export function Alternativas({ r }: { r: RespuestaVentana }) {
  if (!r.mejor) return null
  return (
    <section className="tarjeta" aria-labelledby="t-alt">
      <h2 id="t-alt">Otras horas de salida</h2>
      <p className="tenue">De mejor a peor, según el riesgo máximo y la suma del riesgo en todos los puntos.</p>
      <div className="alternativas">
        {r.alternativas.map(a => {
          const { dia, hora } = partirTexto(a.salida_texto)
          return (
            <div key={a.salida} className={`alt nivel-${nivelNum(a.nivel)}`}>
              <strong>{hora}</strong>
              <small>{dia}</small>
              <ChipNivel nivel={a.nivel} />
            </div>
          )
        })}
        {r.alternativas.length === 0 && <span className="tenue">No hay otras horas en el rango.</span>}
      </div>
      {r.evitar && (
        <div className="evitar">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm5 11H7v-2h10v2Z" /></svg>
          <span>Evita salir el <strong>{r.evitar.salida_texto}</strong>, la peor hora del rango.</span>
          <ChipNivel nivel={r.evitar.nivel} />
        </div>
      )}
    </section>
  )
}
