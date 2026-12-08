import type { AlertaZona, ZonaMapa } from '../api'
import { IcoCheck, IcoCopo, IcoTermometro, IcoViento } from './Iconos'

const ICONO: Record<AlertaZona['tipo'], typeof IcoCopo> = { helada: IcoCopo, viento: IcoViento, frio: IcoTermometro }

/** "mar 02/07 20:00" -> "mar 20:00" */
const corto = (t: string) => {
  const p = t.split(' ')
  return `${p[0]} ${p[p.length - 1]}`
}

const zonaAltura = (z: ZonaMapa) =>
  z.hasta_m == null ? `más de ${z.desde_m.toLocaleString('es-PE')} m` : z.desde_m === 0 ? `menos de ${z.hasta_m.toLocaleString('es-PE')} m` : `${z.desde_m.toLocaleString('es-PE')}–${z.hasta_m.toLocaleString('es-PE')} m`

export function Alertas({ zonas, estado, onVer }: {
  zonas: ZonaMapa[] | null
  estado: 'cargando' | 'ok' | 'error'
  /** Mostrar en el mapa: la hora (texto) y la alerta. */
  onVer: (horaTexto: string, a: AlertaZona) => void
}) {
  if (estado === 'cargando') return <p className="tenue">Cargando el pronóstico…</p>
  if (estado === 'error' || !zonas) return <p className="mensaje mensaje--error">No se pudo cargar el pronóstico. Revisa la conexión y recarga la página.</p>
  const conAlerta = zonas.filter(z => z.alertas.length).length
  const orden = [...zonas].reverse() // de la zona más alta a la más baja
  return (
    <div className="alertas">
      <p className="alertas__resumen">
        {conAlerta === 0 ? 'Sin alertas en las próximas 48 h.' : `Hay alertas en ${conAlerta} de ${zonas.length} zonas en las próximas 48 h.`}
      </p>
      {orden.map(z => (
        <section key={z.nombre} className="zona" aria-label={z.nombre}>
          <h3>{z.nombre} <small>{zonaAltura(z)}</small></h3>
          {z.alertas.length === 0 ? (
            <p className="zona__ok"><IcoCheck /> Sin helada, viento fuerte ni frío intenso.</p>
          ) : (
            <ul className="zona__alertas">
              {z.alertas.map(a => {
                const Ico = ICONO[a.tipo]
                return (
                  <li key={a.tipo} className={`alerta alerta--${a.tipo}`}>
                    <span className="alerta__icono"><Ico /></span>
                    <div>
                      <strong>{a.titulo}</strong> <span className="tenue">hasta {a.peor.toFixed(0)} {a.unidad}</span>
                      <div className="alerta__tramos">
                        {a.periodos.slice(0, 3).map(p => (
                          <button key={p.desde} type="button" className="tramo" onClick={() => onVer(p.desde, a)}
                                  title="Ver esa hora en el mapa">
                            {corto(p.desde)} → {corto(p.hasta)} <small>({p.horas} h)</small>
                          </button>
                        ))}
                        {a.periodos.length > 3 && <span className="tenue">y {a.periodos.length - 3} más</span>}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      ))}
      <p className="tenue nota">
        Es lo peor de cada zona según el mapa de 3 km. Criterios: helada bajo 0 °C, viento fuerte desde 43 km/h, frío intenso con sensación térmica bajo −15 °C.
        Toca un horario para verlo en el mapa. Para tu ruta exacta, usa <strong>Mejor horario</strong>.
      </p>
    </div>
  )
}
