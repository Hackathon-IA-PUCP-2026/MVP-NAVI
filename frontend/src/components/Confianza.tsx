import { useMemo, type ReactNode } from 'react'
import {
  CategoryScale, Chart as ChartJS, Filler, LinearScale, LineElement, PointElement, Tooltip,
  type ChartOptions, type Plugin,
} from 'chart.js'
import { Line } from 'react-chartjs-2'
import type { RespuestaComparacion, RespuestaVentana } from '../api'
import {
  TEXTO_NIVEL, consejos, fmtValor, fraseCoinciden, serieViento,
  type Confianza as DatosConfianza, type EstadoComparacion, type FilaConfianza, type NivelConfianza,
} from '../confianza'
import { colorPunto, partirTexto } from '../util'
import { IcoAlerta, IcoCerrar, IcoCheck, IcoExclamacion, IcoRuta } from './Iconos'

ChartJS.register(CategoryScale, LinearScale, LineElement, PointElement, Tooltip, Filler)

const ICONO_NIVEL: Record<NivelConfianza, ReactNode> = {
  alta: <IcoCheck />,
  media: <IcoExclamacion />,
  baja: <IcoCerrar />,
}

/** Círculo de color con su símbolo (✓ / ! / ✕): el color nunca va solo. */
export function ChipConfianza({ nivel }: { nivel: NivelConfianza | null }) {
  if (!nivel) return <span className="chip-conf chip-conf--sin" role="img" aria-label="Sin datos" title="Sin datos">–</span>
  return (
    <span className={`chip-conf chip-conf--${nivel}`} role="img" aria-label={TEXTO_NIVEL[nivel]} title={TEXTO_NIVEL[nivel]}>
      {ICONO_NIVEL[nivel]}
    </span>
  )
}

interface Props {
  r: RespuestaVentana | null
  puntosMarcados: number
  desactualizado: boolean
  estado: EstadoComparacion
  datos: RespuestaComparacion | null
  confianza: DatosConfianza | null
  onIrRuta: () => void
  onIrHorario: () => void
  onReintentar: () => void
  onPreguntar: () => void
}

export function Confianza({ r, puntosMarcados, desactualizado, estado, datos, confianza: c, onIrRuta, onIrHorario, onReintentar, onPreguntar }: Props) {
  if (!r?.mejor) {
    const sinRuta = puntosMarcados < 2
    return (
      <div className="vacio vacio--columna">
        <p>
          {sinRuta ? 'Primero marca tu ruta en el mapa.' : 'Primero calcula tu mejor horario.'} Luego aquí verás si otros modelos
          del clima coinciden con el nuestro en cada punto.
        </p>
        <button type="button" className="boton boton--primario" onClick={sinRuta ? onIrRuta : onIrHorario}>
          <IcoRuta /> {sinRuta ? 'Ir a Mi ruta' : 'Ir a Mejor horario'}
        </button>
      </div>
    )
  }

  const salida = partirTexto(r.mejor.salida_texto)
  const aviso = c ? consejos(c.filas) : null
  return (
    <div className="confianza">
      <p className="confianza__contexto">{r.ruta} · salida {salida.hora}</p>

      {desactualizado && (
        <div className="aviso-linea" role="status">
          <span>Cambiaste la ruta: esto es de la ruta anterior.</span>
          <button type="button" className="enlace" onClick={onIrHorario}>Recalcular</button>
        </div>
      )}

      {estado === 'cargando' && (
        <p className="tenue"><span className="girando" aria-hidden="true" /> Comparando con ECMWF e ICON…</p>
      )}
      {estado === 'error' && (
        <div className="aviso-linea" role="alert">
          <span>Comparación no disponible ahora.</span>
          <button type="button" className="enlace" onClick={onReintentar}>Reintentar</button>
        </div>
      )}

      {c && datos && (
        <>
          <section className={`veredicto-conf veredicto-conf--${c.general ?? 'sin'}`} aria-live="polite">
            <span className="veredicto-conf__icono" aria-hidden="true">{c.general ? ICONO_NIVEL[c.general] : '–'}</span>
            <div>
              <h3>{c.general ? TEXTO_NIVEL[c.general] : 'Sin comparación'}</h3>
              {c.revisar && <p className="veredicto-conf__revisar">Revisar {c.revisar.nombre}</p>}
              <p>{fraseCoinciden(c)}</p>
            </div>
          </section>

          <section className="confianza__bloque" aria-labelledby="t-conf-tabla">
            <h3 className="panel__subtitulo" id="t-conf-tabla">Temperatura y viento a tu hora de llegada</h3>
            <table className="tabla-conf">
              <thead>
                <tr>
                  <th scope="col">Punto</th>
                  <th scope="col">Nuestra IA</th>
                  {c.modelos.map(m => <th key={m.id} scope="col">{m.nombre}</th>)}
                  <th scope="col"><span className="sr-only">Confianza</span><span aria-hidden="true">Conf.</span></th>
                </tr>
              </thead>
              <tbody>
                {c.filas.map(f => (
                  <tr key={f.indice}>
                    <th scope="row">
                      <span className="tabla-puntos__num" style={{ background: colorPunto(f.indice) }}>{f.indice + 1}</span>
                      {f.nombre} <small>{f.hora}</small>
                    </th>
                    <td className="tabla-conf__nuestra">{fmtValor(f.nuestra)}</td>
                    {c.modelos.map(m => <td key={m.id}>{fmtValor(f.otros[m.id] ?? null)}</td>)}
                    <td><ChipConfianza nivel={f.nivel} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="tenue confianza__unidades">Valores: temperatura °C · viento km/h.</p>
          </section>

          {c.critica && <GraficoViento r={r} datos={datos} f={c.critica} />}

          {aviso && (
            <div className="consejo-conf" role="note">
              <strong><IcoAlerta /> {aviso.lineas.length === 1 ? `En ${aviso.lineas[0].punto} los modelos no coinciden` : `Los modelos no coinciden en ${aviso.lineas.length} puntos`}</strong>
              <ul>
                {aviso.lineas.map(l => <li key={l.punto}><b>{l.punto}</b> · {l.detalle}</li>)}
              </ul>
              <p>{aviso.accion}</p>
            </div>
          )}

          <button type="button" className="boton boton--primario boton--ancho" onClick={onPreguntar}>
            Preguntarle a NAVI por qué
          </button>
        </>
      )}

      <p className="tenue confianza__pie">
        Comparación con ECMWF e ICON vía Open-Meteo. Nuestra IA: 3 km; modelos globales: 13–25 km.
        Solo compara: nuestro pronóstico no cambia.
      </p>
    </div>
  )
}

function GraficoViento({ r, datos, f }: { r: RespuestaVentana; datos: RespuestaComparacion; f: FilaConfianza }) {
  const s = useMemo(() => serieViento(r, datos, f), [r, datos, f])
  const css = getComputedStyle(document.documentElement)
  const acento = css.getPropertyValue('--terracota').trim() || '#b4552f'
  const tenue = css.getPropertyValue('--tenue').trim() || '#6e6258'

  const llegada = useMemo<Plugin<'line'>>(() => ({
    id: 'lineaLlegada',
    afterDatasetsDraw(ch) {
      if (!s || s.llegada < 0) return
      const { ctx, chartArea: a, scales } = ch
      const x = scales.x.getPixelForValue(s.llegada)
      ctx.save()
      ctx.strokeStyle = tenue
      ctx.setLineDash([3, 3])
      ctx.beginPath(); ctx.moveTo(x, a.top); ctx.lineTo(x, a.bottom); ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = tenue
      ctx.font = '11px system-ui, sans-serif'
      ctx.textAlign = x > a.right - 70 ? 'right' : 'left'
      ctx.fillText(`llegas ${f.hora}`, x + (ctx.textAlign === 'right' ? -5 : 5), a.top + 11)
      ctx.restore()
    },
  }), [s, f.hora, tenue])

  if (!s) return null
  const options: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        filter: it => it.datasetIndex !== 0,
        callbacks: {
          label: it => it.datasetIndex === 1
            ? ` Otros modelos: ${s.minimo[it.dataIndex]?.toFixed(0) ?? '–'}–${s.maximo[it.dataIndex]?.toFixed(0) ?? '–'} km/h`
            : ` Nuestra IA: ${it.formattedValue} km/h`,
        },
      },
    },
    scales: {
      x: { ticks: { maxTicksLimit: 6, maxRotation: 0, color: tenue }, grid: { display: false } },
      y: { beginAtZero: true, title: { display: true, text: 'km/h', color: tenue }, ticks: { color: tenue, maxTicksLimit: 4 }, grid: { color: 'rgba(140,129,116,.18)' } },
    },
  }
  const data = {
    labels: s.etiquetas,
    datasets: [
      { label: 'mín', data: s.minimo, borderWidth: 0, pointRadius: 0, pointHoverRadius: 0, fill: false },
      { label: 'Rango de otros modelos', data: s.maximo, borderWidth: 0, pointRadius: 0, pointHoverRadius: 0, fill: '-1', backgroundColor: 'rgba(217, 165, 20, .28)' },
      { label: 'Nuestra IA (3 km)', data: s.nuestra, borderColor: acento, backgroundColor: acento, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.3 },
    ],
  }
  return (
    <section className="confianza__bloque" aria-labelledby="t-conf-graf">
      <h3 className="panel__subtitulo" id="t-conf-graf">Viento en {f.nombre} · {s.etiquetas.length} h</h3>
      <div className="grafico-conf">
        <Line data={data} options={options} plugins={[llegada]}
              aria-label={`Viento en ${f.nombre}: nuestra IA y el rango de los otros modelos, ${s.etiquetas[0]} a ${s.etiquetas[s.etiquetas.length - 1]}`} role="img" />
      </div>
      <p className="leyenda-conf-graf" aria-hidden="true">
        <span><i className="leyenda-conf-graf__linea" />Nuestra IA (3 km)</span>
        <span><i className="leyenda-conf-graf__banda" />Rango de ECMWF e ICON</span>
      </p>
    </section>
  )
}

/** Leyenda del mapa en la sección Confianza (abajo a la izquierda). */
export function LeyendaConfianza({ apilada }: { apilada: boolean }) {
  return (
    <div className={`flotante leyenda-confianza ${apilada ? 'leyenda-confianza--apilada' : ''}`}>
      <strong>Confianza del pronóstico</strong>
      <ul>
        <li><span className="muestra-anillo muestra-anillo--alta" aria-hidden="true" />Alta · los modelos coinciden</li>
        <li><span className="muestra-anillo muestra-anillo--media" aria-hidden="true" />Media · difieren algo</li>
        <li><span className="muestra-anillo muestra-anillo--baja" aria-hidden="true" />Baja · ten un plan B</li>
      </ul>
    </div>
  )
}
