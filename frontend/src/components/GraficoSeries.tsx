import { useMemo, useState } from 'react'
import {
  CategoryScale, Chart as ChartJS, Legend, LinearScale, LineElement, PointElement, Tooltip,
  type ChartOptions, type Plugin,
} from 'chart.js'
import { Line } from 'react-chartjs-2'
import type { RespuestaVentana, SeriePunto } from '../api'
import { colorPunto } from '../util'

ChartJS.register(CategoryScale, LinearScale, LineElement, PointElement, Tooltip, Legend)

type Variable = 'sensacion' | 'temp' | 'viento' | 'humedad'

const VARIABLES: Record<Variable, {
  etiqueta: string; unidad: string; datos: (p: SeriePunto) => number[]; umbral?: { valor: number; texto: string }
}> = {
  sensacion: { etiqueta: 'Sensación térmica', unidad: '°C', datos: p => p.sensacion_c, umbral: { valor: -15, texto: 'riesgo ALTO por frío' } },
  temp: { etiqueta: 'Temperatura', unidad: '°C', datos: p => p.temp_c, umbral: { valor: 0, texto: '0 °C' } },
  viento: { etiqueta: 'Viento', unidad: 'km/h', datos: p => p.viento_ms.map(v => Math.round(v * 36) / 10), umbral: { valor: 43, texto: 'riesgo ALTO por viento' } },
  humedad: { etiqueta: 'Humedad', unidad: '%', datos: p => p.humedad_pct, umbral: { valor: 95, texto: 'nube / niebla probable' } },
}

export function GraficoSeries({ r }: { r: RespuestaVentana }) {
  const [v, setV] = useState<Variable>('sensacion')
  const cfg = VARIABLES[v]
  const { horas, horas_texto, puntos } = r.series
  const ini = r.mejor ? horas.indexOf(r.mejor.salida) : -1
  const fin = r.mejor ? horas.indexOf(r.mejor.puntos[r.mejor.puntos.length - 1].llegada) : -1

  const plugin = useMemo<Plugin<'line'>>(() => ({
    id: 'franjaYUmbral',
    beforeDatasetsDraw(c) {
      const { ctx, chartArea: a, scales } = c
      const x = scales.x, y = scales.y
      ctx.save()
      if (ini >= 0) {
        const x0 = x.getPixelForValue(ini), x1 = x.getPixelForValue(Math.max(fin, ini))
        ctx.fillStyle = 'rgba(79, 138, 60, 0.16)'
        ctx.fillRect(x0, a.top, Math.max(x1 - x0, 3), a.bottom - a.top)
        ctx.fillStyle = 'rgba(79, 138, 60, 0.95)'
        ctx.font = '600 11px system-ui, sans-serif'
        ctx.fillText('tu ruta', x0 + 4, a.top + 12)
      }
      if (cfg.umbral && cfg.umbral.valor >= y.min && cfg.umbral.valor <= y.max) {
        const yy = y.getPixelForValue(cfg.umbral.valor)
        ctx.strokeStyle = 'rgba(178, 58, 46, 0.75)'
        ctx.setLineDash([6, 5])
        ctx.beginPath(); ctx.moveTo(a.left, yy); ctx.lineTo(a.right, yy); ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = 'rgba(178, 58, 46, 0.95)'
        ctx.font = '11px system-ui, sans-serif'
        ctx.textAlign = 'right'
        ctx.fillText(cfg.umbral.texto, a.right - 4, yy - 4)
      }
      ctx.restore()
    },
  }), [ini, fin, cfg])

  const options: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { position: 'bottom', labels: { usePointStyle: true, pointStyle: 'line', color: '#8c8174' } },
      tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${c.formattedValue} ${cfg.unidad}` } },
    },
    scales: {
      x: { ticks: { maxTicksLimit: 9, maxRotation: 0, color: '#8c8174' }, grid: { color: 'rgba(140,129,116,.18)' } },
      y: { title: { display: true, text: cfg.unidad, color: '#8c8174' }, ticks: { color: '#8c8174' }, grid: { color: 'rgba(140,129,116,.18)' } },
    },
  }

  return (
    <section className="tarjeta" aria-labelledby="t-graf">
      <div className="tarjeta__titulo-con-control">
        <div>
          <h2 id="t-graf">Pronóstico en cada punto</h2>
          <p className="tenue">Próximas {horas.length} h a 3 km. La franja verde es tu paso por la ruta con la mejor salida.</p>
        </div>
        <div className="segmentado" role="tablist" aria-label="Variable del gráfico">
          {(Object.keys(VARIABLES) as Variable[]).map(k => (
            <button key={k} role="tab" aria-selected={v === k} className={v === k ? 'activo' : ''} onClick={() => setV(k)}>
              {VARIABLES[k].etiqueta}
            </button>
          ))}
        </div>
      </div>
      <div className="grafico">
        <Line
          key={v + ini}
          data={{
            labels: horas_texto,
            datasets: puntos.map((p, i) => ({
              label: `${p.nombre}${p.altitud_m != null ? ` (${Math.round(p.altitud_m)} m)` : ''}`,
              data: cfg.datos(p),
              borderColor: colorPunto(i),
              backgroundColor: colorPunto(i),
              pointRadius: 0,
              borderWidth: 2.2,
              tension: 0.3,
            })),
          }}
          options={options}
          plugins={[plugin]}
        />
      </div>
    </section>
  )
}
