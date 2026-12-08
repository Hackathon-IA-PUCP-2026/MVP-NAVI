import type { ReactNode } from 'react'
import type { PuntoSalida, RespuestaVentana } from '../api'
import { kmh, nivelNum, partirTexto, razonesRiesgo } from '../util'

/** El resultado en 3 o 4 frases simples, para entenderlo sin leer las tablas. */
export function Veredicto({ r, conAsistente }: { r: RespuestaVentana; conAsistente: boolean }) {
  const m = r.mejor
  if (!m || !m.puntos.length) return null
  const n = nivelNum(m.nivel)
  const salida = partirTexto(m.salida_texto)
  const ultimo = m.puntos[m.puntos.length - 1]
  const frases: { texto: ReactNode; alerta?: boolean }[] = []

  frases.push({
    texto: <>Sal el <strong>{salida.dia}</strong> a las <strong>{salida.hora}</strong>: llegarás a <strong>{ultimo.nombre}</strong> a las {partirTexto(ultimo.llegada_texto).hora}.</>,
  })

  if (n === 0) {
    frases.push({ texto: <>Riesgo <strong>BAJO</strong> en toda la ruta: sin frío extremo, viento fuerte ni niebla en ningún punto a la hora en que pasas.</> })
  } else {
    const criticos = m.puntos.filter(p => nivelNum(p.nivel) === n)
    frases.push({
      alerta: n >= 2,
      texto: <>El riesgo llega a <strong>{m.nivel}</strong> por {unir(criticos.map(p => `${porque(p)} en ${p.nombre} (${partirTexto(p.llegada_texto).hora})`))}.</>,
    })
  }

  const frio = m.puntos.reduce((a, b) => ((b.sensacion_c ?? 99) < (a.sensacion_c ?? 99) ? b : a))
  if (frio.sensacion_c != null) {
    const v = kmh(frio.viento_ms)
    frases.push({
      texto: <>El punto más frío es <strong>{frio.nombre}</strong>, a las {partirTexto(frio.llegada_texto).hora}: sensación de <strong>{frio.sensacion_c.toFixed(0)}&nbsp;°C</strong>{v != null && v >= 15 ? <> con viento de {v.toFixed(0)} km/h</> : null}. Abrígate para eso.</>,
    })
  }

  const alt = r.alternativas[0]
  if (alt) {
    frases.push({ texto: <>Si no puedes a esa hora, la siguiente mejor salida es el <strong>{alt.salida_texto}</strong> (riesgo {alt.nivel}).</> })
  }

  if (r.evitar) {
    const peor = r.evitar.puntos.reduce((a, b) => (nivelNum(b.nivel) > nivelNum(a.nivel) ? b : a))
    frases.push({
      alerta: true,
      texto: <>Evita salir el <strong>{r.evitar.salida_texto}</strong>: riesgo <strong>{r.evitar.nivel}</strong> por {porque(peor)} en {peor.nombre}.</>,
    })
  }

  if (n >= 2) {
    frases.push({ alerta: true, texto: <>Aun la mejor salida tiene riesgo {m.nivel}: considera postergar o acortar la ruta.</> })
  }

  return (
    <section className={`tarjeta veredicto nivel-${n}`} aria-labelledby="t-veredicto">
      <span className="sobretitulo" id="t-veredicto">En pocas palabras</span>
      <ul className="veredicto__lista">
        {frases.map((f, i) => <li key={i} className={f.alerta ? 'alerta' : undefined}>{f.texto}</li>)}
      </ul>
      {conAsistente && (
        <div className="veredicto__pie">
          <span className="tenue">¿Te queda alguna duda sobre este resultado?</span>
          <button type="button" className="boton boton--suave boton--chico"
                  onClick={() => document.getElementById('asistente')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
            Pregúntale al asistente
          </button>
        </div>
      )}
    </section>
  )
}

function porque(p: PuntoSalida) {
  const r = razonesRiesgo(p)
  return r.length ? unir(r) : 'condiciones al límite'
}

function unir(xs: string[]) {
  if (xs.length <= 1) return xs.join('')
  return `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`
}
