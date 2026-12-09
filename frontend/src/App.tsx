import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, type AlertaZona, type Dominio, type PuntoRuta, type RespuestaMapa, type RespuestaVentana, type Salud } from './api'
import { Alertas } from './components/Alertas'
import { Asistente } from './components/Asistente'
import { AvisoSenamhi } from './components/AvisoSenamhi'
import { Confianza, LeyendaConfianza } from './components/Confianza'
import { ComoFunciona } from './components/ComoFunciona'
import { BarraHoras, Leyenda } from './components/ControlesMapa'
import { Detalle } from './components/Detalle'
import { EditorRuta, RangoSalida } from './components/EditorRuta'
import { Encabezado, type EstadoPronostico } from './components/Encabezado'
import { IcoAlerta, IcoFlecha, IcoReloj, IcoRuta } from './components/Iconos'
import { MapaRuta, type Encuadre } from './components/MapaRuta'
import { Menu, SECCIONES, SelectorCapa, type Seccion } from './components/Menu'
import { ResultadoHorario } from './components/ResultadoHorario'
import { paraChat, preguntaPorQue, useConfianza } from './confianza'
import { celda, decodificar, etiquetaHora, imagenHora, valor, type Capa, type Mapa3km } from './mapa3km'
import { NOMBRES_SUGERIDOS, dentroDelDominio, nivelNum, partirTexto, rutaEjemplo } from './util'

const MAX_PUNTOS = 12
type Mensaje = { tipo: 'error' | 'info'; texto: string } | null
type InfoMapa = Omit<RespuestaMapa, 'temp_c_x10' | 'viento_kmh' | 'humedad_pct'>

const TITULOS: Record<Seccion, string> = {
  pronostico: 'Pronóstico a 3 km',
  ruta: 'Mi ruta',
  horario: 'Mejor horario',
  confianza: 'Confianza',
  alertas: 'Alertas · próximas 48 h',
  como: 'Cómo funciona',
}
const DESCRIPCION_CAPA: Record<Capa, string> = {
  temp: 'Temperatura del aire con 3 km de detalle. Azul: helada (bajo 0 °C); rojo: calor.',
  viento: 'Velocidad del viento. Cuanto más oscuro, más fuerte.',
  humedad: 'Humedad del aire. Azul oscuro: nube, niebla o nevada probable.',
}

const esMovil = () => window.matchMedia('(max-width: 767px)').matches
const esAngosta = () => window.matchMedia('(max-width: 1023px)').matches

/** Primera hora del pronóstico que no ya pasó (hora de Lima). */
function horaInicial(info: InfoMapa) {
  if (info.demo) return 0
  const haceUnaHora = new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 19) // Lima = UTC-5, menos 1 h
  return Math.max(0, info.horas.findIndex(h => h >= haceUnaHora))
}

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

  // Interfaz
  const [seccion, setSeccion] = useState<Seccion>('pronostico')
  const [colapsado, setColapsado] = useState(esAngosta)
  const [cajon, setCajon] = useState(false)
  const [hoja, setHoja] = useState(false) // móvil: panel desplegado desde abajo
  const [detalle, setDetalle] = useState(false)
  const [chat, setChat] = useState(false)
  const [borrador, setBorrador] = useState<{ id: number; texto: string } | null>(null)

  // Mapa de 3 km
  const [grilla, setGrilla] = useState<Mapa3km | null>(null)
  const [infoMapa, setInfoMapa] = useState<InfoMapa | null>(null)
  const [estadoMapa, setEstadoMapa] = useState<'cargando' | 'ok' | 'error'>('cargando')
  const [capa, setCapa] = useState<Capa | null>('temp')
  const [hora, setHora] = useState(0)

  useEffect(() => {
    api.salud().then(setSalud).catch(() => setSinConexion(true))
    api.dominio()
      .then(d => {
        setDominio(d)
        setEncuadre({ id: 1, bounds: [[d.lat_min, d.lon_min], [d.lat_max, d.lon_max]] })
      })
      .catch(() => setSinConexion(true))
    api.mapa()
      .then(m => {
        const { temp_c_x10: _t, viento_kmh: _v, humedad_pct: _h, ...info } = m
        setGrilla(decodificar(m))
        setInfoMapa(info)
        setHora(horaInicial(info))
        setEstadoMapa('ok')
      })
      .catch(() => setEstadoMapa('error'))
  }, [])

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setCajon(false) }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])

  const firma = JSON.stringify({ puntos, salidaEntre })
  const desactualizado = resultado != null && firma !== firmaCalculada

  // Sección Confianza: otros modelos (ECMWF, ICON) a la hora de llegada. Se piden al abrirla.
  const comp = useConfianza(resultado, seccion === 'confianza')
  const comparacionChat = useMemo(() => (comp.confianza ? paraChat(comp.confianza) : null), [comp.confianza])
  const confianzaPorPunto = seccion === 'confianza' && comp.confianza && !desactualizado
    ? comp.confianza.filas.map(f => f.nivel) : null

  const nivelesPorPunto = useMemo(
    () => (resultado?.mejor && !desactualizado && seccion !== 'confianza' ? resultado.mejor.puntos.map(p => p.nivel) : null),
    [resultado, desactualizado, seccion],
  )
  const imagen = useMemo(() => (grilla && capa ? imagenHora(grilla, capa, hora) : null), [grilla, capa, hora])
  const alertas = infoMapa ? infoMapa.zonas.reduce((n, z) => n + z.alertas.length, 0) : null

  const irA = (s: Seccion) => {
    setSeccion(s)
    setCajon(false)
    if (esMovil()) setHoja(s !== 'pronostico')
  }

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
    if (puntos.length < 2) return setMensaje({ tipo: 'error', texto: 'Marca al menos 2 puntos en el mapa (sección Mi ruta).' })
    setCargando(true)
    setMensaje(null)
    const firmaEnvio = firma
    try {
      const r = await api.ventana({ nombre: nombre.trim() || 'Mi ruta', puntos, salida_entre: salidaEntre })
      setResultado(r)
      setFirmaCalculada(firmaEnvio)
      const k = r.mejor && infoMapa ? infoMapa.horas.indexOf(r.mejor.salida) : -1
      if (k >= 0) setHora(k) // el mapa muestra la hora de salida recomendada
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudo conectar con el servidor.' })
    } finally {
      setCargando(false)
    }
  }

  /** Clic en el mapa fuera de "Mi ruta": el pronóstico de 3 km en ese lugar, a la hora elegida. */
  function consultar(lat: number, lon: number): string[] | null {
    if (!dominio) return null
    const c = celda(dominio, lat, lon)
    if (!c) return ['Fuera de la zona', 'El pronóstico de 3 km cubre solo el recuadro azul.']
    if (!grilla || !infoMapa) return ['Cargando el pronóstico…']
    return [
      `${etiquetaHora(infoMapa.horas_texto[hora])} · celda de 3 km`,
      `Temperatura: ${valor(grilla, 'temp', hora, c.fila, c.col).toFixed(0)} °C`,
      `Viento: ${valor(grilla, 'viento', hora, c.fila, c.col)} km/h`,
      `Humedad: ${valor(grilla, 'humedad', hora, c.fila, c.col)} %`,
      `Altitud del relieve: ≈${dominio.dem[c.fila][c.col].toLocaleString('es-PE')} m`,
    ]
  }

  function verAlerta(horaTexto: string, a: AlertaZona) {
    const k = infoMapa?.horas_texto.indexOf(horaTexto) ?? -1
    if (k >= 0) setHora(k)
    setCapa(a.tipo === 'viento' ? 'viento' : 'temp')
    if (esMovil()) setHoja(false)
  }

  const cerrarDetalle = useCallback(() => setDetalle(false), [])
  const abrirChat = useCallback(() => { setDetalle(false); setChat(true) }, [])
  const cerrarChat = useCallback(() => setChat(false), [])

  const estado: EstadoPronostico =
    sinConexion || estadoMapa === 'error' ? { tipo: 'error' }
      : estadoMapa === 'cargando' || !infoMapa ? { tipo: 'cargando' }
        : infoMapa.demo ? { tipo: 'guardado' }
          : { tipo: 'ok', actualizadoUtc: infoMapa.actualizado_utc }

  const contenido = {
    pronostico: (
      <div className="pronostico-panel">
        {estadoMapa === 'cargando' && <p className="tenue"><span className="girando" aria-hidden="true" /> Cargando el pronóstico… la primera vez puede tardar unos segundos.</p>}
        {estadoMapa === 'error' && <p className="mensaje mensaje--error">No se pudo cargar el pronóstico. Revisa la conexión y recarga la página.</p>}
        {infoMapa && <p className="pronostico-panel__hora">{etiquetaHora(infoMapa.horas_texto[hora])}</p>}
        <SelectorCapa capa={capa} onCapa={setCapa} />
        <p>{capa ? DESCRIPCION_CAPA[capa] : 'Elige una capa para ver el pronóstico en el mapa.'}</p>
        <p className="tenue">Toca el mapa para ver el pronóstico en un lugar. Mueve la barra de abajo para cambiar la hora.</p>
        {alertas != null && alertas > 0 && (
          <button type="button" className="atajo atajo--alerta" onClick={() => irA('alertas')}>
            <IcoAlerta /> <span><strong>{alertas} {alertas === 1 ? 'alerta' : 'alertas'}</strong> en las próximas 48 h</span> <IcoFlecha />
          </button>
        )}
        {resultado?.mejor ? (
          <button type="button" className="atajo" onClick={() => irA('horario')}>
            <IcoReloj /> <span>Tu ruta: sal a las <strong>{partirTexto(resultado.mejor.salida_texto).hora}</strong> ({['buenas condiciones', 'precaución', 'no recomendado', 'no recomendado'][nivelNum(resultado.mejor.nivel)]})</span> <IcoFlecha />
          </button>
        ) : (
          <button type="button" className="boton boton--primario boton--ancho" onClick={() => irA('ruta')}>
            <IcoRuta /> Planificar mi ruta
          </button>
        )}
      </div>
    ),
    ruta: (
      <EditorRuta
        dominio={dominio}
        nombre={nombre} onNombre={setNombre}
        puntos={puntos} onCambiar={cambiar} onBorrar={borrar}
        onEjemplo={ejemplo} onLimpiar={() => setPuntos([])}
        onSiguiente={() => irA('horario')}
        mensaje={mensaje}
      />
    ),
    horario: (
      <>
        {puntos.length < 2 ? (
          <div className="vacio vacio--columna">
            <p>Primero marca tu ruta en el mapa.</p>
            <button type="button" className="boton boton--primario" onClick={() => irA('ruta')}><IcoRuta /> Ir a Mi ruta</button>
          </div>
        ) : (
          <>
            {resultado && (
              <ResultadoHorario r={resultado} desactualizado={desactualizado} onRecalcular={calcular} cargando={cargando}
                                onDetalle={() => setDetalle(true)} onPreguntar={abrirChat} />
            )}
            <RangoSalida salidaEntre={salidaEntre} onSalidaEntre={setSalidaEntre} onCalcular={calcular}
                         cargando={cargando} puedeCalcular={puntos.length >= 2} mensaje={mensaje} />
          </>
        )}
      </>
    ),
    confianza: (
      <Confianza
        r={resultado} puntosMarcados={puntos.length} desactualizado={desactualizado}
        estado={comp.estado} datos={comp.datos} confianza={comp.confianza}
        onIrRuta={() => irA('ruta')} onIrHorario={() => irA('horario')} onReintentar={comp.reintentar}
        onPreguntar={() => {
          if (comp.confianza) setBorrador({ id: Date.now(), texto: preguntaPorQue(comp.confianza) })
          abrirChat()
        }}
      />
    ),
    alertas: <Alertas zonas={infoMapa?.zonas ?? null} estado={estadoMapa} onVer={verAlerta} />,
    como: <ComoFunciona salud={salud} mapa={infoMapa} />,
  }[seccion]

  const icono = SECCIONES.find(s => s.id === seccion)!.icono

  return (
    <div className="app">
      <Encabezado estado={estado} onMenu={() => setCajon(true)} />
      <AvisoSenamhi />
      <div className="app__cuerpo">
        <Menu
          seccion={seccion} onSeccion={irA}
          colapsado={colapsado} onColapsar={() => setColapsado(c => !c)}
          cajonAbierto={cajon} onCerrarCajon={() => setCajon(false)}
          alertas={alertas} capa={capa} onCapa={setCapa}
          onMascota={() => { setCajon(false); abrirChat() }}
        />
        <main className={`escenario seccion-${seccion} ${hoja ? 'escenario--hoja' : ''}`}>
          <MapaRuta
            dominio={dominio} puntos={puntos} nivelesPorPunto={nivelesPorPunto} confianzaPorPunto={confianzaPorPunto} encuadre={encuadre}
            imagen={imagen} modo={seccion === 'ruta' ? 'agregar' : 'consultar'}
            onAgregar={agregar} onMover={mover} onBorrar={borrar} onConsultar={consultar}
          />

          <aside className={`panel ${hoja ? 'panel--abierto' : ''}`} aria-labelledby="t-panel">
            <button type="button" className="panel__asa" onClick={() => setHoja(h => !h)} aria-expanded={hoja}>
              <span className="panel__agarre" aria-hidden="true" />
              {icono}
              <span>{TITULOS[seccion]}</span>
            </button>
            <h2 className="panel__titulo" id="t-panel">{icono}{TITULOS[seccion]}</h2>
            <div className="panel__cuerpo">{contenido}</div>
          </aside>

          {grilla && infoMapa && capa && (
            <>
              <BarraHoras horas={infoMapa.horas_texto} hora={hora} onHora={setHora} desdeAhora={!infoMapa.demo} />
              <Leyenda capa={capa} />
            </>
          )}
          {confianzaPorPunto && <LeyendaConfianza apilada={!!(grilla && infoMapa && capa)} />}

          <Asistente resultado={resultado} comparacion={comparacionChat} borrador={borrador} disponible={!!salud?.asistente} abierto={chat} onAbrir={abrirChat} onCerrar={cerrarChat} />
          {detalle && resultado && <Detalle r={resultado} onCerrar={cerrarDetalle} onPreguntar={abrirChat} />}
        </main>
      </div>
    </div>
  )
}
