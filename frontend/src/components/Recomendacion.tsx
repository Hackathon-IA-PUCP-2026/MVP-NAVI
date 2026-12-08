import { useState } from 'react'
import type { RespuestaVentana } from '../api'
import { DESCRIPCION_NIVEL, colorPunto, fmt, kmh, nivelNum, partirTexto } from '../util'
import { ChipNivel } from './ChipNivel'

export function Recomendacion({ r }: { r: RespuestaVentana }) {
  const [copiado, setCopiado] = useState(false)
  const m = r.mejor
  if (!m) {
    return (
      <section className="tarjeta">
        <h2>Sin horas evaluables</h2>
        <p className="tenue">Con el pronóstico disponible no hay horas de salida en ese rango que alcancen a cubrir toda la ruta. Amplía el rango de horas o acorta los tiempos.</p>
      </section>
    )
  }
  const { dia, hora } = partirTexto(m.salida_texto)
  const ultimo = m.puntos[m.puntos.length - 1]
  const n = nivelNum(m.nivel)

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(r.texto)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 1800)
    } catch {
      /* el navegador no dejó copiar */
    }
  }

  return (
    <section className={`tarjeta recomendacion nivel-${n}`} aria-labelledby="t-reco">
      <div className="heroe">
        <div className="heroe__texto">
          <span className="sobretitulo" id="t-reco">Mejor hora de salida</span>
          <div className="heroe__hora">{hora}</div>
          <div className="heroe__dia">{dia}</div>
          <div className="heroe__nivel">
            <ChipNivel nivel={m.nivel} grande />
            <span>{DESCRIPCION_NIVEL[m.nivel]}</span>
          </div>
          <p className="heroe__llegada">
            Llegas a <strong>{ultimo.nombre}</strong> el {ultimo.llegada_texto}.
          </p>
        </div>
        <div className="heroe__acciones">
          {r.texto_whatsapp && (
            <a className="boton boton--whatsapp" target="_blank" rel="noopener noreferrer"
               href={`https://wa.me/?text=${encodeURIComponent(r.texto_whatsapp)}`}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.6 14.2c-.2.7-1.4 1.3-1.9 1.3-.5.1-1.1.1-1.8-.1a16 16 0 0 1-1.6-.6 12.6 12.6 0 0 1-4.9-4.3c-.4-.5-1-1.5-1-2.8s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.1.1.3 0 .5l-.3.5-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.1 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.1.1.6-.2 1.3Z" /></svg>
              Compartir por WhatsApp
            </a>
          )}
          <button type="button" className="boton boton--suave" onClick={copiar}>
            {copiado ? '¡Informe copiado!' : 'Copiar informe'}
          </button>
        </div>
      </div>

      <h3 className="subtitulo">Así estará cada punto cuando llegues</h3>
      <ol className="linea-tiempo">
        {m.puntos.map((pt, i) => {
          const serie = r.series.puntos[i]
          const dif = pt.diferencia_vs_gfs_c
          const ll = partirTexto(pt.llegada_texto)
          return (
            <li key={i} className={`hito nivel-${nivelNum(pt.nivel)}`}>
              <div className="hito__hora">
                <strong>{ll.hora}</strong>
                <small>{ll.dia}</small>
              </div>
              <span className="hito__nodo" style={{ background: colorPunto(i) }}>{i + 1}</span>
              <div className="hito__cuerpo">
                <div className="hito__titulo">
                  <span>
                    <strong>{pt.nombre}</strong>
                    {serie?.altitud_m != null && <small> · {Math.round(serie.altitud_m).toLocaleString('es-PE')} m</small>}
                  </span>
                  <ChipNivel nivel={pt.nivel} />
                </div>
                <dl className="metricas">
                  <div><dt>Temperatura</dt><dd>{fmt(pt.temp_c, 1, ' °C')}</dd></div>
                  <div><dt>Sensación</dt><dd>{fmt(pt.sensacion_c, 1, ' °C')}</dd></div>
                  <div><dt>Viento</dt><dd>{fmt(kmh(pt.viento_ms), 0, ' km/h')}</dd></div>
                  <div><dt>Humedad</dt><dd>{fmt(pt.humedad_pct, 0, ' %')}</dd></div>
                </dl>
                {dif != null && Math.abs(dif) >= 2 && (
                  <p className="contraste-gfs">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 1 21h22L12 2Zm1 15h-2v-2h2v2Zm0-4h-2V9h2v4Z" /></svg>
                    <span>
                      El pronóstico global de 27 km diría {fmt(pt.temp_gfs_c, 1, ' °C')}: aquí estará{' '}
                      <strong>{Math.abs(dif).toFixed(1)} °C {dif < 0 ? 'más frío' : 'más cálido'}</strong>.
                    </span>
                  </p>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
