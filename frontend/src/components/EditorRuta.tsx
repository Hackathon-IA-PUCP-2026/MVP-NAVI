import type { Dominio, PuntoRuta } from '../api'
import { altitudRelieve, colorPunto, cruzaMedianoche } from '../util'

interface Props {
  dominio: Dominio | null
  nombre: string
  onNombre: (v: string) => void
  puntos: PuntoRuta[]
  onCambiar: (i: number, cambios: Partial<PuntoRuta>) => void
  onBorrar: (i: number) => void
  onEjemplo: () => void
  onLimpiar: () => void
  salidaEntre: [number, number]
  onSalidaEntre: (v: [number, number]) => void
  onCalcular: () => void
  cargando: boolean
  mensaje: { tipo: 'error' | 'info'; texto: string } | null
}

const HORAS = Array.from({ length: 24 }, (_, h) => h)
const PRESETS: { etiqueta: string; rango: [number, number] }[] = [
  { etiqueta: 'Madrugada alpina', rango: [23, 4] },
  { etiqueta: 'Temprano', rango: [3, 10] },
  { etiqueta: 'Todo el día', rango: [0, 23] },
]

const hh = (h: number) => `${String(h).padStart(2, '0')}:00`

export function EditorRuta(p: Props) {
  const [h1, h2] = p.salidaEntre
  return (
    <section className="tarjeta editor" aria-labelledby="t-ruta">
      <div className="tarjeta__cabecera">
        <span className="paso">1</span>
        <div>
          <h2 id="t-ruta">Tu ruta</h2>
          <p className="tenue">Marca los puntos en el mapa en el orden en que los recorres.</p>
        </div>
      </div>

      <label className="campo">
        <span>Nombre de la ruta</span>
        <input value={p.nombre} onChange={e => p.onNombre(e.target.value)} maxLength={80} />
      </label>

      <div className="acciones-linea">
        <button type="button" className="boton boton--suave" onClick={p.onEjemplo} disabled={!p.dominio}>
          Usar ruta de ejemplo
        </button>
        <button type="button" className="boton boton--fantasma" onClick={p.onLimpiar} disabled={!p.puntos.length}>
          Borrar todo
        </button>
      </div>

      {p.puntos.length === 0 ? (
        <div className="vacio">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5Z" /></svg>
          <p>Aún no hay puntos. Haz clic en el mapa dentro del recuadro azul, o prueba la ruta de ejemplo.</p>
        </div>
      ) : (
        <ol className="lista-puntos">
          {p.puntos.map((pt, i) => {
            const alt = p.dominio ? altitudRelieve(p.dominio, pt.lat, pt.lon) : null
            return (
              <li key={i} className="punto">
                <span className="punto__num" style={{ background: colorPunto(i) }}>{i + 1}</span>
                <div className="punto__campos">
                  <input
                    className="punto__nombre"
                    aria-label={`Nombre del punto ${i + 1}`}
                    value={pt.nombre}
                    maxLength={40}
                    onChange={e => p.onCambiar(i, { nombre: e.target.value })}
                  />
                  <div className="punto__fila">
                    <label className="mini">
                      <span>Llegas en</span>
                      <span className="con-unidad">
                        <input
                          type="number" min={0} max={72} step={0.5}
                          value={pt.horas_desde_salida}
                          disabled={i === 0}
                          onChange={e => p.onCambiar(i, { horas_desde_salida: Math.max(0, +e.target.value || 0) })}
                        />
                        <em>h</em>
                      </span>
                    </label>
                    <label className="mini">
                      <span>Altitud real</span>
                      <span className="con-unidad">
                        <input
                          type="number" min={0} max={7000} step={10}
                          placeholder={alt != null ? `≈${Math.round(alt)}` : 'auto'}
                          value={pt.altitud_m ?? ''}
                          onChange={e => p.onCambiar(i, { altitud_m: e.target.value === '' ? null : +e.target.value })}
                        />
                        <em>m</em>
                      </span>
                    </label>
                  </div>
                </div>
                <button type="button" className="icono-boton" aria-label={`Borrar ${pt.nombre}`} title="Borrar punto" onClick={() => p.onBorrar(i)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                </button>
              </li>
            )
          })}
        </ol>
      )}
      {p.puntos.length > 0 && (
        <p className="tenue nota">Si dejas la altitud vacía se usa la del relieve de 3 km (≈). Si la conoces, ponla: la temperatura se corrige por altura.</p>
      )}

      <div className="tarjeta__cabecera tarjeta__cabecera--sub">
        <span className="paso">2</span>
        <div>
          <h2>¿Entre qué horas puedes salir?</h2>
          <p className="tenue">Hora de Lima. Se prueban todas las horas de ese rango en las próximas 48 h.</p>
        </div>
      </div>

      <div className="presets" role="group" aria-label="Rangos frecuentes">
        {PRESETS.map(pr => (
          <button
            key={pr.etiqueta}
            type="button"
            className={`chip-boton ${pr.rango[0] === h1 && pr.rango[1] === h2 ? 'activo' : ''}`}
            onClick={() => p.onSalidaEntre(pr.rango)}
          >
            {pr.etiqueta} <small>{hh(pr.rango[0])}–{hh(pr.rango[1])}</small>
          </button>
        ))}
      </div>

      <div className="rango-horas">
        <label className="campo">
          <span>Desde</span>
          <select value={h1} onChange={e => p.onSalidaEntre([+e.target.value, h2])}>
            {HORAS.map(h => <option key={h} value={h}>{hh(h)}</option>)}
          </select>
        </label>
        <span className="rango-horas__guion">→</span>
        <label className="campo">
          <span>Hasta</span>
          <select value={h2} onChange={e => p.onSalidaEntre([h1, +e.target.value])}>
            {HORAS.map(h => <option key={h} value={h}>{hh(h)}</option>)}
          </select>
        </label>
      </div>
      {cruzaMedianoche(p.salidaEntre) && <p className="tenue nota">El rango cruza la medianoche: de {hh(h1)} de la noche a {hh(h2)} de la madrugada.</p>}

      <button type="button" className="boton boton--primario boton--grande" onClick={p.onCalcular} disabled={p.cargando}>
        {p.cargando ? <><span className="girando" aria-hidden="true" /> Calculando…</> : 'Calcular mejor hora de salida'}
      </button>
      {p.cargando && <p className="tenue nota centrado">La primera vez descarga el pronóstico; puede tardar unos segundos.</p>}
      {p.mensaje && <p className={`mensaje mensaje--${p.mensaje.tipo}`} role="status">{p.mensaje.texto}</p>}
    </section>
  )
}
