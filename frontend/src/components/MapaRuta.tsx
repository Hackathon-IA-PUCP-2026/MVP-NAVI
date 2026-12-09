import { useEffect, useMemo, useState } from 'react'
import L from 'leaflet'
import {
  ImageOverlay, MapContainer, Marker, Polygon, Polyline, Popup, Rectangle, TileLayer, Tooltip, useMap, useMapEvents,
} from 'react-leaflet'
import type { Dominio, Nivel, PuntoRuta } from '../api'
import type { NivelConfianza } from '../confianza'
import { limitesGrilla } from '../mapa3km'
import { colorPunto, nivelNum } from '../util'

export interface Encuadre {
  id: number
  bounds: [[number, number], [number, number]]
}

/** Qué hace un clic en el mapa: agregar un punto a la ruta o consultar el pronóstico en ese lugar. */
export type ModoClic = 'agregar' | 'consultar'

interface Props {
  dominio: Dominio | null
  puntos: PuntoRuta[]
  nivelesPorPunto: Nivel[] | null
  /** Sección Confianza: anillo alrededor de cada punto (verde continuo, ámbar punteado, rojo doble). */
  confianzaPorPunto?: (NivelConfianza | null)[] | null
  encuadre: Encuadre | null
  imagen: string | null
  modo: ModoClic
  onAgregar: (lat: number, lon: number) => void
  /** Devuelve false si el punto no se puede mover ahí (fuera de la zona). */
  onMover: (i: number, lat: number, lon: number) => boolean
  onBorrar: (i: number) => void
  /** Líneas del pronóstico en ese lugar (o null si cae fuera de la zona). */
  onConsultar: (lat: number, lon: number) => string[] | null
}

const COLOR_NIVEL = ['#4f8a3c', '#d9a514', '#d2691e', '#b23a2e'] // = --n0..--n3 de estilos.css
const MUNDO: L.LatLngTuple[] = [[-89, -179], [-89, 179], [89, 179], [89, -179]]

function icono(i: number, nivel: Nivel | undefined, confianza: NivelConfianza | null | undefined) {
  const anillo = nivel ? COLOR_NIVEL[nivelNum(nivel)] : '#F5F5DC'
  const conf = confianza ? `<i class="anillo-conf anillo-conf--${confianza}"></i>` : ''
  return L.divIcon({
    className: 'marcador',
    html: `${conf}<span style="--c:${colorPunto(i)};--anillo:${anillo}">${i + 1}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    tooltipAnchor: [14, 0],
  })
}

const ETIQUETA_ZONA = L.divIcon({ className: 'etiqueta-zona', html: '<span>Área a 3 km · Cordillera Blanca</span>', iconSize: [0, 0] })

function Clics({ modo, onAgregar, onConsulta }: { modo: ModoClic; onAgregar: Props['onAgregar']; onConsulta: (ll: L.LatLng) => void }) {
  useMapEvents({ click: e => (modo === 'agregar' ? onAgregar(e.latlng.lat, e.latlng.lng) : onConsulta(e.latlng)) })
  return null
}

/** Márgenes para que la zona no quede tapada por el panel, la barra de horas ni la leyenda. */
function margenes(map: L.Map): { paddingTopLeft: L.PointTuple; paddingBottomRight: L.PointTuple } {
  const panel = map.getContainer().closest('.escenario')?.querySelector<HTMLElement>('.panel')
  if (window.matchMedia('(max-width: 767px)').matches) {
    // Móvil: arriba está la barra de horas; abajo, la hoja (abierta o solo su asa).
    const abajo = panel?.classList.contains('panel--abierto') ? panel.offsetHeight + 16 : 84
    return { paddingTopLeft: [24, 84], paddingBottomRight: [24, abajo] }
  }
  return { paddingTopLeft: [40, 40], paddingBottomRight: [(panel?.offsetWidth ?? 0) + 48, 100] }
}

function Encuadrar({ encuadre }: { encuadre: Encuadre | null }) {
  const map = useMap()
  useEffect(() => {
    if (encuadre) map.fitBounds(encuadre.bounds, { ...margenes(map), maxZoom: 12 })
  }, [encuadre?.id]) // solo cuando cambia el encuadre pedido, no en cada render
  return null
}

/** El mapa llena su contenedor: recalcula su tamaño cuando el menú se abre o se cierra, o cambia la ventana. */
function AjustarTamano() {
  const map = useMap()
  useEffect(() => {
    const ro = new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true }))
    ro.observe(map.getContainer())
    return () => ro.disconnect()
  }, [map])
  return null
}

export function MapaRuta({ dominio, puntos, nivelesPorPunto, confianzaPorPunto, encuadre, imagen, modo, onAgregar, onMover, onBorrar, onConsultar }: Props) {
  // Solo se guarda el lugar: el texto se recalcula en cada render, así sigue a la hora y la capa elegidas.
  const [consulta, setConsulta] = useState<L.LatLng | null>(null)
  const grilla = useMemo(() => (dominio ? limitesGrilla(dominio) : null), [dominio])
  const trazo = puntos.map(p => [p.lat, p.lon] as L.LatLngTuple)
  useEffect(() => setConsulta(null), [modo])
  const lineas = consulta ? onConsultar(consulta.lat, consulta.lng) : null

  const consultar = (ll: L.LatLng) => setConsulta(onConsultar(ll.lat, ll.lng) ? ll : null)

  return (
    <div className={`mapa mapa--${modo}`}>
      <MapContainer center={[-9.3, -77.55]} zoom={9} zoomSnap={0.5} className="mapa__lienzo" scrollWheelZoom>
        <TileLayer
          url="https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png"
          maxZoom={15}
          attribution="© OpenStreetMap, SRTM · estilo © OpenTopoMap (CC-BY-SA)"
        />
        {grilla && (
          <>
            {/* Fuera de la zona del modelo: oscurecido suave */}
            <Polygon
              positions={[MUNDO, [[grilla[0][0], grilla[0][1]], [grilla[0][0], grilla[1][1]], [grilla[1][0], grilla[1][1]], [grilla[1][0], grilla[0][1]]]]}
              pathOptions={{ stroke: false, fillColor: '#241e19', fillOpacity: 0.32 }}
              interactive={false}
            />
            {imagen && <ImageOverlay url={imagen} bounds={grilla} opacity={0.62} className="capa-3km" />}
            <Rectangle bounds={grilla} pathOptions={{ color: '#3f6a9e', weight: 2, fill: false, dashArray: '7 6' }} interactive={false} />
            <Marker position={[grilla[1][0], grilla[0][1]]} icon={ETIQUETA_ZONA} interactive={false} keyboard={false} />
          </>
        )}
        {puntos.length > 1 && (
          <>
            <Polyline positions={trazo} pathOptions={{ color: '#F5F5DC', weight: 8, opacity: 0.9 }} interactive={false} />
            <Polyline positions={trazo} pathOptions={{ color: '#483C32', weight: 4, dashArray: '10 7' }} interactive={false} />
          </>
        )}
        {puntos.map((p, i) => (
          <Marker
            key={`${i}-${p.lat}-${p.lon}`}
            position={[p.lat, p.lon]}
            icon={icono(i, nivelesPorPunto?.[i], confianzaPorPunto?.[i])}
            draggable
            title={`${i + 1}. ${p.nombre}`}
            eventHandlers={{
              dragend: e => {
                const m = e.target as L.Marker
                const ll = m.getLatLng()
                if (!onMover(i, ll.lat, ll.lng)) m.setLatLng([p.lat, p.lon])
              },
              contextmenu: () => onBorrar(i),
            }}
          >
            <Tooltip direction="right" permanent className="marcador__etiqueta">
              {p.nombre}
              {(confianzaPorPunto?.[i] === 'media' || confianzaPorPunto?.[i] === 'baja') && (
                <span className={`marcador__aviso marcador__aviso--${confianzaPorPunto[i]}`}>modelos no coinciden</span>
              )}
            </Tooltip>
          </Marker>
        ))}
        {consulta && lineas && (
          <Popup position={consulta} eventHandlers={{ remove: () => setConsulta(null) }} className="consulta">
            {lineas.map((l, i) => (i === 0 ? <strong key={i}>{l}</strong> : <div key={i}>{l}</div>))}
          </Popup>
        )}
        <Clics modo={modo} onAgregar={onAgregar} onConsulta={consultar} />
        <Encuadrar encuadre={encuadre} />
        <AjustarTamano />
      </MapContainer>
    </div>
  )
}
