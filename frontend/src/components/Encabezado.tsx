import { IcoMenu, Logo } from './Iconos'

export type EstadoPronostico =
  | { tipo: 'cargando' }
  | { tipo: 'ok'; actualizadoUtc: string }
  | { tipo: 'guardado' }
  | { tipo: 'error' }

/** "hoy 13:00" o "08/12 13:00", en hora de Lima. */
function cuando(iso: string) {
  const f = new Date(iso)
  const opc = { timeZone: 'America/Lima' } as const
  const dia = f.toLocaleDateString('es-PE', opc)
  const hoy = new Date().toLocaleDateString('es-PE', opc)
  const hora = f.toLocaleTimeString('es-PE', { ...opc, hour: '2-digit', minute: '2-digit', hour12: false })
  return dia === hoy ? `hoy ${hora}` : `${f.toLocaleDateString('es-PE', { ...opc, day: '2-digit', month: '2-digit' })} ${hora}`
}

export function Encabezado({ estado, onMenu }: { estado: EstadoPronostico; onMenu: () => void }) {
  const [clase, texto, corto] =
    estado.tipo === 'ok' ? ['ok', `Pronóstico actualizado: ${cuando(estado.actualizadoUtc)}`, `Actualizado ${cuando(estado.actualizadoUtc)}`]
      : estado.tipo === 'guardado' ? ['aviso', 'Usando último pronóstico guardado', 'Pronóstico guardado']
        : estado.tipo === 'error' ? ['error', 'Sin pronóstico: revisa la conexión', 'Sin conexión']
          : ['cargando', 'Cargando pronóstico…', 'Cargando…']
  return (
    <header className="barra">
      <button type="button" className="barra__menu" onClick={onMenu} aria-label="Abrir el menú">
        <IcoMenu />
      </button>
      <div className="barra__marca">
        <span className="barra__logo"><Logo /></span>
        <h1>Ventana Segura</h1>
        <p className="barra__lema">¿A qué hora salgo para mi ruta?</p>
      </div>
      <p className={`estado estado--${clase}`} role="status">
        <i aria-hidden="true" />
        <span className="estado__largo">{texto}</span>
        <span className="estado__corto">{corto}</span>
      </p>
    </header>
  )
}
