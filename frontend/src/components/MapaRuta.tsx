import { useEffect, useMemo } from 'react'
import L from 'leaflet'
import { MapContainer, Marker, Polyline, Rectangle, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import type { Dominio, Nivel, PuntoRuta } from '../api'
import { colorPunto, nivelNum } from '../util'

export interface Encuadre {
  id: number
  bounds: [[number, number], [number, number]]
}

interface Props {
  dominio: Dominio | null
  puntos: PuntoRuta[]
  nivelesPorPunto: Nivel[] | null
  encuadre: Encuadre | null
  onAgregar: (lat: number, lon: number) => void
  /** Devuelve false si el punto no se puede mover ahí (fuera de la zona). */
  onMover: (i: number, lat: number, lon: number) => boolean
  onBorrar: (i: number) => void
}

const COLOR_NIVEL = ['#4f8a3c', '#d9a514', '#d2691e', '#b23a2e'] // = --n0..--n3 de estilos.css

function icono(i: number, nivel: Nivel | undefined) {
  const anillo = nivel ? COLOR_NIVEL[nivelNum(nivel)] : '#F5F5DC'
  return L.divIcon({
    className: 'marcador',
    html: `<span style="--c:${colorPunto(i)};--anillo:${anillo}">${i + 1}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    tooltipAnchor: [14, 0],
  })
}

function Clics({ onAgregar }: { onAgregar: Props['onAgregar'] }) {
  useMapEvents({ click: e => onAgregar(e.latlng.lat, e.latlng.lng) })
  return null
}

function Encuadrar({ encuadre }: { encuadre: Encuadre | null }) {
  const map = useMap()
  useEffect(() => {
    if (encuadre) map.fitBounds(encuadre.bounds, { padding: [36, 36], maxZoom: 12 })
  }, [encuadre?.id]) // solo cuando cambia el encuadre pedido, no en cada render
  return null
}

export function MapaRuta({ dominio, puntos, nivelesPorPunto, encuadre, onAgregar, onMover, onBorrar }: Props) {
  const zona = useMemo<[[number, number], [number, number]] | null>(
    () => (dominio ? [[dominio.lat_min, dominio.lon_min], [dominio.lat_max, dominio.lon_max]] : null),
    [dominio],
  )
  const trazo = puntos.map(p => [p.lat, p.lon] as L.LatLngTuple)

  return (
    <div className="mapa">
      <MapContainer center={[-9.3, -77.55]} zoom={9} className="mapa__lienzo" scrollWheelZoom>
        <TileLayer
          url="https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png"
          maxZoom={15}
          attribution="© OpenStreetMap, SRTM · estilo © OpenTopoMap (CC-BY-SA)"
        />
        {zona && (
          <Rectangle bounds={zona} pathOptions={{ color: '#483C32', weight: 2.5, fill: false, dashArray: '7 6' }} interactive={false} />
        )}
        {puntos.length > 1 && (
          <>
            <Polyline positions={trazo} pathOptions={{ color: '#F5F5DC', weight: 8, opacity: 0.9 }} interactive={false} />
            <Polyline positions={trazo} pathOptions={{ color: '#483C32', weight: 4 }} interactive={false} />
          </>
        )}
        {puntos.map((p, i) => (
          <Marker
            key={`${i}-${p.lat}-${p.lon}`}
            position={[p.lat, p.lon]}
            icon={icono(i, nivelesPorPunto?.[i])}
            draggable
            eventHandlers={{
              dragend: e => {
                const m = e.target as L.Marker
                const ll = m.getLatLng()
                if (!onMover(i, ll.lat, ll.lng)) m.setLatLng([p.lat, p.lon])
              },
              contextmenu: () => onBorrar(i),
            }}
          >
            <Tooltip direction="right" permanent className="marcador__etiqueta">{p.nombre}</Tooltip>
          </Marker>
        ))}
        <Clics onAgregar={onAgregar} />
        <Encuadrar encuadre={encuadre} />
      </MapContainer>
      <div className="mapa__ayuda">
        <span><kbd>Clic</kbd> agregar punto</span>
        <span><kbd>Arrastrar</kbd> mover</span>
        <span><kbd>Clic derecho</kbd> borrar</span>
      </div>
    </div>
  )
}
