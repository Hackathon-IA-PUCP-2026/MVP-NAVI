import type { ReactNode } from 'react'
import mascota from '../assets/mascota.png'
import { ESCALAS, type Capa } from '../mapa3km'
import { IcoAlerta, IcoCerrar, IcoInfo, IcoMapa, IcoMenu, IcoReloj, IcoRuta } from './Iconos'

export type Seccion = 'pronostico' | 'ruta' | 'horario' | 'alertas' | 'como'

export const SECCIONES: { id: Seccion; texto: string; icono: ReactNode }[] = [
  { id: 'pronostico', texto: 'Pronóstico', icono: <IcoMapa /> },
  { id: 'ruta', texto: 'Mi ruta', icono: <IcoRuta /> },
  { id: 'horario', texto: 'Mejor horario', icono: <IcoReloj /> },
  { id: 'alertas', texto: 'Alertas', icono: <IcoAlerta /> },
  { id: 'como', texto: 'Cómo funciona', icono: <IcoInfo /> },
]

interface Props {
  seccion: Seccion
  onSeccion: (s: Seccion) => void
  colapsado: boolean
  onColapsar: () => void
  cajonAbierto: boolean
  onCerrarCajon: () => void
  alertas: number | null
  capa: Capa | null
  onCapa: (c: Capa | null) => void
  /** La mascota (el satélite) abre el asistente. */
  onMascota: () => void
}

export function Menu(p: Props) {
  return (
    <>
      <div className={`cajon-fondo ${p.cajonAbierto ? 'visible' : ''}`} onClick={p.onCerrarCajon} aria-hidden="true" />
      <nav className={`menu ${p.colapsado ? 'menu--colapsado' : ''} ${p.cajonAbierto ? 'menu--abierto' : ''}`} aria-label="Secciones">
        <div className="menu__cabecera">
          <button type="button" className="menu__alternar" onClick={p.onColapsar}
                  aria-label={p.colapsado ? 'Expandir el menú' : 'Contraer el menú'} aria-expanded={!p.colapsado}>
            <IcoMenu />
          </button>
          <button type="button" className="menu__cerrar" onClick={p.onCerrarCajon} aria-label="Cerrar el menú">
            <IcoCerrar />
          </button>
          <span className="menu__rotulo">Menú</span>
        </div>
        <ul className="menu__lista">
          {SECCIONES.map(s => (
            <li key={s.id}>
              <button
                type="button"
                className={`menu__item ${p.seccion === s.id ? 'activo' : ''}`}
                aria-current={p.seccion === s.id ? 'page' : undefined}
                title={p.colapsado ? s.texto : undefined}
                onClick={() => p.onSeccion(s.id)}
              >
                {s.icono}
                <span className="menu__texto">{s.texto}</span>
                {s.id === 'alertas' && p.alertas != null && p.alertas > 0 && (
                  <span className="menu__insignia" aria-label={`${p.alertas} alertas`}>{p.alertas}</span>
                )}
              </button>
            </li>
          ))}
        </ul>

        <div className="menu__capas">
          <span className="menu__rotulo">Capa del mapa</span>
          <SelectorCapa capa={p.capa} onCapa={p.onCapa} />
        </div>
        <button type="button" className="mascota" onClick={p.onMascota} title={p.colapsado ? '¿Dudas? Pregúntale al asistente' : undefined}
                aria-label="¿Dudas? Abrir el asistente de montaña">
          <span className="mascota__globo" aria-hidden="true">¿Dudas? ¡Pregúntame!</span>
          <img className="mascota__img" src={mascota} alt="" width={224} height={143} />
        </button>
        <p className="menu__pie">Mapas a 3 km · próximas 48 h</p>
      </nav>
    </>
  )
}

/** Temperatura / Viento / Humedad. Un segundo clic en la capa activa la oculta. */
export function SelectorCapa({ capa, onCapa }: { capa: Capa | null; onCapa: (c: Capa | null) => void }) {
  return (
    <div className="capas" role="group" aria-label="Capa del mapa">
      {(Object.keys(ESCALAS) as Capa[]).map(c => (
        <button key={c} type="button" className={`capa ${capa === c ? 'activa' : ''}`} aria-pressed={capa === c}
                onClick={() => onCapa(capa === c ? null : c)}>
          {ESCALAS[c].titulo}
        </button>
      ))}
    </div>
  )
}
