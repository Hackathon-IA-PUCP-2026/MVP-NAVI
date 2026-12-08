import { useEffect, useMemo, useRef, useState } from 'react'
import { api, type Dominio, type PuntoRuta, type RespuestaVentana, type Salud } from './api'
import { Alternativas } from './components/Alternativas'
import { Asistente } from './components/Asistente'
import { EditorRuta } from './components/EditorRuta'
import { Encabezado } from './components/Encabezado'
import { GraficoSeries } from './components/GraficoSeries'
import { MapaRuta, type Encuadre } from './components/MapaRuta'
import { MatrizRiesgo } from './components/MatrizRiesgo'
import { Recomendacion } from './components/Recomendacion'
import { Veredicto } from './components/Veredicto'
import { NOMBRES_SUGERIDOS, dentroDelDominio, rutaEjemplo } from './util'

const MAX_PUNTOS = 12
type Mensaje = { tipo: 'error' | 'info'; texto: string } | null

export default function App() {
  const [salud, setSalud] = useState<Salud | null>(null)
  const [sinConexion, setSinConexion] = useState(false)
  const [dominio, setDominio] = useState<Dominio | null>(null)
  const [nombre, setNombre] = useState('Mi ruta')
  const [puntos, setPuntos] = useState<PuntoRuta[]>([])
  const [salidaEntre, setSalidaEntre] = useState<[number, number]>([3, 10])
  const [resultado, setResultado] = useState<RespuestaVentana | null>(null)
  const [firmaCalculada, setFirmaCalculada] = useState('')
  const [cargando, setCargando] = useState(false)
  const [mensaje, setMensaje] = useState<Mensaje>(null)
  const [encuadre, setEncuadre] = useState<Encuadre | null>(null)
  const refResultados = useRef<HTMLDivElement>(null)

  useEffect(() => {
    api.salud().then(setSalud).catch(() => setSinConexion(true))
    api.dominio()
      .then(d => {
        setDominio(d)
        setEncuadre({ id: 1, bounds: [[d.lat_min, d.lon_min], [d.lat_max, d.lon_max]] })
      })
      .catch(() => setSinConexion(true))
  }, [])

  const firma = JSON.stringify({ puntos, salidaEntre })
  const desactualizado = resultado != null && firma !== firmaCalculada

  const nivelesPorPunto = useMemo(
    () => (resultado?.mejor && !desactualizado ? resultado.mejor.puntos.map(p => p.nivel) : null),
    [resultado, desactualizado],
  )

  const fueraDeZona = () => setMensaje({ tipo: 'error', texto: 'Ese punto queda fuera de la zona del modelo (recuadro azul).' })

  function agregar(lat: number, lon: number) {
    if (!dentroDelDominio(dominio, lat, lon)) return fueraDeZona()
    if (puntos.length >= MAX_PUNTOS) return setMensaje({ tipo: 'error', texto: `Máximo ${MAX_PUNTOS} puntos por ruta.` })
    setMensaje(null)
    setPuntos(ps => {
      const i = ps.length
      const nombreSugerido = i === 0 ? 'Inicio' : NOMBRES_SUGERIDOS[i] ?? `Punto ${i + 1}`
      return [...ps, { nombre: nombreSugerido, lat, lon, horas_desde_salida: i === 0 ? 0 : ps[i - 1].horas_desde_salida + 2, altitud_m: null }]
    })
  }

  function mover(i: number, lat: number, lon: number) {
    if (!dentroDelDominio(dominio, lat, lon)) {
      fueraDeZona()
      return false
    }
    setMensaje(null)
    setPuntos(ps => ps.map((p, k) => (k === i ? { ...p, lat, lon } : p)))
    return true
  }

  const cambiar = (i: number, c: Partial<PuntoRuta>) => setPuntos(ps => ps.map((p, k) => (k === i ? { ...p, ...c } : p)))
  const borrar = (i: number) => setPuntos(ps => ps.filter((_, k) => k !== i).map((p, k) => (k === 0 ? { ...p, horas_desde_salida: 0 } : p)))

  function ejemplo() {
    if (!dominio) return
    const ps = rutaEjemplo(dominio)
    setPuntos(ps)
    setNombre('Ruta de ejemplo')
    setMensaje(null)
    const lats = ps.map(p => p.lat), lons = ps.map(p => p.lon)
    setEncuadre({ id: Date.now(), bounds: [[Math.min(...lats), Math.min(...lons)], [Math.max(...lats), Math.max(...lons)]] })
  }

  async function calcular() {
    if (puntos.length < 2) return setMensaje({ tipo: 'error', texto: 'Marca al menos 2 puntos en el mapa.' })
    setCargando(true)
    setMensaje(null)
    const firmaEnvio = firma
    try {
      const r = await api.ventana({ nombre: nombre.trim() || 'Mi ruta', puntos, salida_entre: salidaEntre })
      setResultado(r)
      setFirmaCalculada(firmaEnvio)
      requestAnimationFrame(() => refResultados.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudo conectar con la API.' })
    } finally {
      setCargando(false)
    }
  }

  return (
    <>
      <Encabezado salud={salud} sinConexion={sinConexion} />
      <main className="contenedor">
        {sinConexion && (
          <div className="banda banda--error"><span>No se pudo conectar con el backend. Revisa que esté corriendo: <code>python -m uvicorn api:app --app-dir app</code></span></div>
        )}
        <div className="planificador">
          <EditorRuta
            dominio={dominio}
            nombre={nombre} onNombre={setNombre}
            puntos={puntos} onCambiar={cambiar} onBorrar={borrar}
            onEjemplo={ejemplo} onLimpiar={() => setPuntos([])}
            salidaEntre={salidaEntre} onSalidaEntre={setSalidaEntre}
            onCalcular={calcular} cargando={cargando} mensaje={mensaje}
          />
          <MapaRuta
            dominio={dominio} puntos={puntos} nivelesPorPunto={nivelesPorPunto} encuadre={encuadre}
            onAgregar={agregar} onMover={mover} onBorrar={borrar}
          />
        </div>

        {resultado && (
          <div className="resultados" ref={refResultados}>
            {(resultado.modelo !== 'modelo' || resultado.fuente_gfs.startsWith('demo') || desactualizado) && (
              <div className="avisos">
                {resultado.modelo !== 'modelo' && (
                  <div className="banda banda--aviso"><span><strong>Modelo de relleno.</strong> Solo para desarrollo: todavía no son predicciones del modelo final.</span></div>
                )}
                {resultado.fuente_gfs.startsWith('demo') && (
                  <div className="banda banda--aviso"><span><strong>GFS de demostración (julio 2024).</strong> No es el pronóstico de hoy.</span></div>
                )}
                {desactualizado && (
                  <div className="banda banda--info">
                    <span>Cambiaste la ruta o el horario después de calcular.</span>
                    <button type="button" className="boton boton--primario boton--chico" onClick={calcular} disabled={cargando}>Volver a calcular</button>
                  </div>
                )}
              </div>
            )}
            <div className={`seccion ${desactualizado ? 'atenuado' : ''}`}>
              <Veredicto r={resultado} conAsistente={!!salud?.asistente} />
            </div>

            <div className={`seccion ${desactualizado ? 'atenuado' : ''}`}>
              <TituloSeccion n={1} titulo="Tu mejor hora de salida" detalle="Punto por punto, y las otras horas que también sirven" />
              <div className="resultados__principal">
                <Recomendacion r={resultado} />
                <div className="columna">
                  <ResumenGFS r={resultado} />
                  <Alternativas r={resultado} />
                </div>
              </div>
            </div>

            <div className={`seccion ${desactualizado ? 'atenuado' : ''}`}>
              <TituloSeccion n={2} titulo="Hora a hora" detalle="Cómo cambia el clima en cada punto de tu ruta" />
              <GraficoSeries r={resultado} />
              <MatrizRiesgo r={resultado} />
            </div>

            {salud?.asistente && (
              <div className="seccion">
                <TituloSeccion n={3} titulo="¿Dudas?" detalle="Pregunta lo que quieras sobre este resultado" />
                <Asistente key={`${resultado.generado_utc}|${firmaCalculada}`} r={resultado} />
              </div>
            )}
          </div>
        )}
      </main>
      <footer className="pie">
        <p><strong>Información orientativa.</strong> No reemplaza el pronóstico oficial del SENAMHI ni el criterio de un guía.</p>
        {resultado && <p>Modelo: {resultado.modelo_descripcion}. Fuente: {resultado.fuente_gfs}.</p>}
        <p>Hackathon IA PUCP 2026 · Equipo Novatech · Data: DSC PUCP y Grupo IA-PUCP (Carhuancho et al., 2025).</p>
      </footer>
    </>
  )
}

function TituloSeccion({ n, titulo, detalle }: { n: number; titulo: string; detalle: string }) {
  return (
    <header className="seccion__titulo">
      <span className="seccion__num" aria-hidden="true">{n}</span>
      <div>
        <h2>{titulo}</h2>
        <p className="tenue">{detalle}</p>
      </div>
    </header>
  )
}

/** Cuánto se equivoca el pronóstico global (27 km) en tu ruta: el argumento del producto. */
function ResumenGFS({ r }: { r: RespuestaVentana }) {
  const difs = (r.mejor?.puntos ?? []).filter(p => p.diferencia_vs_gfs_c != null)
  if (!difs.length) return null
  const peor = difs.reduce((a, b) => (Math.abs(b.diferencia_vs_gfs_c!) > Math.abs(a.diferencia_vs_gfs_c!) ? b : a))
  const d = peor.diferencia_vs_gfs_c!
  return (
    <section className="tarjeta resumen-gfs">
      <span className="sobretitulo">IA a 3 km vs. pronóstico global</span>
      <div className="resumen-gfs__cifra">{Math.abs(d).toFixed(1)}<small> °C</small></div>
      <p>
        Es la mayor diferencia en tu ruta: en <strong>{peor.nombre}</strong> el GFS de 27 km diría {peor.temp_gfs_c?.toFixed(1)} °C y nuestro modelo estima{' '}
        {peor.temp_c?.toFixed(1)} °C ({d < 0 ? 'más frío' : 'más cálido'}).
      </p>
    </section>
  )
}
