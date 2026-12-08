import type { Dominio, PuntoRuta } from '../api'
import { altitudRelieve, colorPunto, cruzaMedianoche } from '../util'
import { IcoCerrar, IcoFlecha, IcoPin } from './Iconos'

interface PropsRuta {
  dominio: Dominio | null
  nombre: string
  onNombre: (v: string) => void
  puntos: PuntoRuta[]
  onCambiar: (i: number, cambios: Partial<PuntoRuta>) => void
  onBorrar: (i: number) => void
  onEjemplo: () => void
  onLimpiar: () => void
  onSiguiente: () => void
  mensaje: { tipo: 'error' | 'info'; texto: string } | null
}

/** Sección "Mi ruta": nombre y puntos. Los puntos se marcan con clic en el mapa. */
export function EditorRuta(p: PropsRuta) {
  return (
    <div className="editor">
      <p className="ayuda">
        <IcoPin /> <span>Toca el mapa <strong>en el orden en que recorres</strong> la ruta. Arrastra un punto para moverlo.</span>
      </p>

      <label className="campo">
        <span>Nombre de la ruta</span>
        <input value={p.nombre} onChange={e => p.onNombre(e.target.value)} maxLength={80} />
      </label>

      <div className="acciones-linea">
        <button type="button" className="boton boton--contorno" onClick={p.onEjemplo} disabled={!p.dominio}>
          Usar ruta de ejemplo
        </button>
        <button type="button" className="boton boton--fantasma" onClick={p.onLimpiar} disabled={!p.puntos.length}>
          Borrar todo
        </button>
      </div>

      {p.puntos.length === 0 ? (
        <div className="vacio">
          <IcoPin />
          <p>Aún no hay puntos. Toca el mapa dentro del recuadro azul, o prueba la ruta de ejemplo.</p>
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
                  <IcoCerrar />
                </button>
              </li>
            )
          })}
        </ol>
      )}
      {p.puntos.length > 0 && (
        <p className="tenue nota">"Llegas en": horas desde que sales. Si dejas la altitud vacía se usa la del relieve de 3 km (≈).</p>
      )}
      {p.mensaje && <p className={`mensaje mensaje--${p.mensaje.tipo}`} role="status">{p.mensaje.texto}</p>}

      <button type="button" className="boton boton--primario boton--ancho" onClick={p.onSiguiente} disabled={p.puntos.length < 2}>
        Siguiente: elegir horario <IcoFlecha />
      </button>
      {p.puntos.length < 2 && <p className="tenue nota centrado">Marca al menos 2 puntos.</p>}
    </div>
  )
}

const HORAS = Array.from({ length: 24 }, (_, h) => h)
const PRESETS: { etiqueta: string; rango: [number, number] }[] = [
  { etiqueta: 'Madrugada alpina', rango: [23, 4] },
  { etiqueta: 'Temprano', rango: [3, 10] },
  { etiqueta: 'Todo el día', rango: [0, 23] },
]
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`

/** Sección "Mejor horario": entre qué horas puedes salir, y el botón de calcular. */
export function RangoSalida({ salidaEntre, onSalidaEntre, onCalcular, cargando, puedeCalcular, mensaje }: {
  salidaEntre: [number, number]
  onSalidaEntre: (v: [number, number]) => void
  onCalcular: () => void
  cargando: boolean
  puedeCalcular: boolean
  mensaje: { tipo: 'error' | 'info'; texto: string } | null
}) {
  const [h1, h2] = salidaEntre
  return (
    <div className="rango">
      <h3 className="panel__subtitulo">¿Entre qué horas puedes salir?</h3>
      <div className="presets" role="group" aria-label="Rangos frecuentes">
        {PRESETS.map(pr => (
          <button
            key={pr.etiqueta}
            type="button"
            className={`chip-boton ${pr.rango[0] === h1 && pr.rango[1] === h2 ? 'activo' : ''}`}
            aria-pressed={pr.rango[0] === h1 && pr.rango[1] === h2}
            onClick={() => onSalidaEntre(pr.rango)}
          >
            {pr.etiqueta} <small>{hh(pr.rango[0])}–{hh(pr.rango[1])}</small>
          </button>
        ))}
      </div>
      <div className="rango-horas">
        <label className="campo">
          <span>Desde</span>
          <select value={h1} onChange={e => onSalidaEntre([+e.target.value, h2])}>
            {HORAS.map(h => <option key={h} value={h}>{hh(h)}</option>)}
          </select>
        </label>
        <span className="rango-horas__guion" aria-hidden="true">→</span>
        <label className="campo">
          <span>Hasta</span>
          <select value={h2} onChange={e => onSalidaEntre([h1, +e.target.value])}>
            {HORAS.map(h => <option key={h} value={h}>{hh(h)}</option>)}
          </select>
        </label>
      </div>
      <p className="tenue nota">
        Hora de Lima, en las próximas 48 h.
        {cruzaMedianoche(salidaEntre) && <> Cruza la medianoche: de {hh(h1)} a {hh(h2)} del día siguiente.</>}
      </p>
      <button type="button" className="boton boton--primario boton--ancho" onClick={onCalcular} disabled={cargando || !puedeCalcular}>
        {cargando ? <><span className="girando" aria-hidden="true" /> Calculando…</> : 'Calcular mejor horario'}
      </button>
      {cargando && <p className="tenue nota centrado">Puede tardar unos segundos la primera vez.</p>}
      {mensaje && <p className={`mensaje mensaje--${mensaje.tipo}`} role="status">{mensaje.texto}</p>}
    </div>
  )
}
