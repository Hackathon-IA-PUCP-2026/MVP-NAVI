// Íconos en línea (trazo de 2 px, color = currentColor). Decorativos por defecto: el texto al lado los nombra.
import type { ReactNode } from 'react'

function Icono({ children, titulo, className }: { children: ReactNode; titulo?: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`icono ${className ?? ''}`} aria-hidden={titulo ? undefined : true}
         role={titulo ? 'img' : undefined} aria-label={titulo} fill="none" stroke="currentColor" strokeWidth={2}
         strokeLinecap="round" strokeLinejoin="round">
      {titulo && <title>{titulo}</title>}
      {children}
    </svg>
  )
}

type P = { titulo?: string; className?: string }

export const IcoMenu = (p: P) => <Icono {...p}><path d="M4 6h16M4 12h16M4 18h16" /></Icono>
export const IcoCerrar = (p: P) => <Icono {...p}><path d="M6 6l12 12M18 6 6 18" /></Icono>
export const IcoMapa = (p: P) => <Icono {...p}><path d="m3 7 6-3 6 3 6-3v13l-6 3-6-3-6 3Z" /><path d="M9 4v13M15 7v13" /></Icono>
export const IcoRuta = (p: P) => <Icono {...p}><circle cx="6" cy="19" r="2" /><circle cx="18" cy="5" r="2" /><path d="M8 19h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7" /></Icono>
export const IcoReloj = (p: P) => <Icono {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Icono>
export const IcoAlerta = (p: P) => <Icono {...p}><path d="M12 3 2 20h20Z" /><path d="M12 10v4M12 17h.01" /></Icono>
export const IcoEscudo = (p: P) => <Icono {...p}><path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.2 7.5 9.5 4.4-1.3 7.5-4.9 7.5-9.5V6Z" /><path d="m9 12 2 2 4-4" /></Icono>
export const IcoInfo = (p: P) => <Icono {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></Icono>
export const IcoCopo = (p: P) => <Icono {...p}><path d="M12 2v20M4.2 7l15.6 10M4.2 17 19.8 7" /><path d="m9 4 3 2 3-2M9 20l3-2 3 2" /></Icono>
export const IcoViento = (p: P) => <Icono {...p}><path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8" /></Icono>
export const IcoTermometro = (p: P) => <Icono {...p}><path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0Z" /></Icono>
export const IcoGota = (p: P) => <Icono {...p}><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z" /></Icono>
export const IcoCheck = (p: P) => <Icono {...p}><path d="m5 12 5 5 9-10" /></Icono>
export const IcoExclamacion = (p: P) => <Icono {...p}><path d="M12 5v9M12 18.5h.01" /></Icono>
export const IcoFlecha = (p: P) => <Icono {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Icono>
export const IcoEnviar = (p: P) => <Icono {...p}><path d="M5 12h13M12 5l7 7-7 7" /></Icono>
export const IcoCompartir = (p: P) => <Icono {...p}><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="6" r="2.5" /><circle cx="18" cy="18" r="2.5" /><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6" /></Icono>
export const IcoBasura = (p: P) => <Icono {...p}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></Icono>
export const IcoPin = (p: P) => <Icono {...p}><path d="M12 21s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12Z" /><circle cx="12" cy="9" r="2.5" /></Icono>
export const IcoCapas = (p: P) => <Icono {...p}><path d="m12 3 9 5-9 5-9-5Z" /><path d="m3 13 9 5 9-5" /></Icono>

/** Montaña con chispa: el botón del asistente. */
export const IcoAsistente = (p: P) => (
  <Icono {...p}>
    <path d="M2 20 9 8l4 6 2-3 7 9Z" />
    <path d="M18 2v4M16 4h4" />
  </Icono>
)

export function Logo() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className="logo">
      <path d="M3 26 13 9l4 6 3-4 9 15Z" fill="currentColor" />
      <path d="m13 9 2.7 4.1-2.7 1.7-2.4-1.5Z" fill="#F5F5DC" />
    </svg>
  )
}
