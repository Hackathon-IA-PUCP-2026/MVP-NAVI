import { ESCALAS, degradado, etiquetaHora, type Capa } from '../mapa3km'

/** Barra de la hora del pronóstico (las próximas 48 h). */
export function BarraHoras({ horas, hora, onHora, desdeAhora }: {
  horas: string[]; hora: number; onHora: (h: number) => void; desdeAhora: boolean
}) {
  if (!horas.length) return null
  const etiqueta = etiquetaHora(horas[hora])
  return (
    <div className="flotante barra-horas">
      <div className="barra-horas__cabecera">
        <label htmlFor="hora-pronostico">Hora del pronóstico</label>
        <strong>{etiqueta}</strong>
      </div>
      <input
        id="hora-pronostico" type="range" min={0} max={horas.length - 1} value={hora}
        onChange={e => onHora(+e.target.value)} aria-valuetext={etiqueta}
        style={{ ['--avance' as string]: `${(hora / Math.max(1, horas.length - 1)) * 100}%` }}
      />
      <div className="barra-horas__extremos" aria-hidden="true">
        <span>{desdeAhora ? 'Ahora' : etiquetaHora(horas[0])}</span>
        <span>+{horas.length - 1} h</span>
      </div>
    </div>
  )
}

export function Leyenda({ capa }: { capa: Capa }) {
  const e = ESCALAS[capa]
  return (
    <div className="flotante leyenda-mapa" role="img" aria-label={`Leyenda: ${e.titulo} en ${e.unidad}, de ${e.marcas[0]} a ${e.marcas[e.marcas.length - 1]}`}>
      <strong>{e.titulo} ({e.unidad})</strong>
      <span className="leyenda-mapa__barra" style={{ background: degradado(capa) }} />
      <span className="leyenda-mapa__marcas">
        {e.marcas.map(m => {
          const a = e.marcas[0], b = e.marcas[e.marcas.length - 1]
          return <span key={m} style={{ left: `${((m - a) / (b - a)) * 100}%` }}>{m}</span>
        })}
      </span>
      <small>{e.nota}</small>
    </div>
  )
}
