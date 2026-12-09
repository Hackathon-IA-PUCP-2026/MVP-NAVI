import { useState } from 'react'
import { IcoCerrar } from './Iconos'

/**
 * Franja de aviso de SENAMHI bajo el encabezado. El texto se escribe A MANO aquí (no se lee de la web
 * de SENAMHI). Cuando haya un aviso vigente para Áncash, copia su resumen, por ejemplo:
 *   { titulo: 'Aviso vigente para Áncash', texto: 'descenso de temperatura nocturna en zonas altas · hasta el jueves' }
 * Con null no se muestra la franja.
 */
export const AVISO_SENAMHI: { titulo: string; texto: string } | null = {
  titulo: 'Antes de salir',
  texto: 'revisa si SENAMHI tiene avisos meteorológicos vigentes para Áncash.',
}
export const URL_AVISOS_SENAMHI = 'https://www.senamhi.gob.pe/?p=aviso-meteorologico'

const CLAVE = 'navi-aviso-senamhi-cerrado'
const firma = (a: { titulo: string; texto: string }) => `${a.titulo}|${a.texto}`

function cerradoAntes(a: { titulo: string; texto: string }) {
  try {
    return sessionStorage.getItem(CLAVE) === firma(a)
  } catch {
    return false
  }
}

/** Se cierra con la ✕ hasta que cambie el texto del aviso (o se abra otra pestaña). */
export function AvisoSenamhi() {
  const aviso = AVISO_SENAMHI
  const [cerrado, setCerrado] = useState(() => !aviso || cerradoAntes(aviso))
  if (!aviso || cerrado) return null

  const cerrar = () => {
    try { sessionStorage.setItem(CLAVE, firma(aviso)) } catch { /* modo privado: solo se cierra en esta vista */ }
    setCerrado(true)
  }
  return (
    <div className="aviso-senamhi" role="region" aria-label="Aviso de SENAMHI">
      <span className="aviso-senamhi__etiqueta">SENAMHI</span>
      <p className="aviso-senamhi__texto" title={`${aviso.titulo}: ${aviso.texto}`}>
        <strong>{aviso.titulo}:</strong> {aviso.texto}
      </p>
      <a className="aviso-senamhi__enlace" href={URL_AVISOS_SENAMHI} target="_blank" rel="noopener noreferrer">
        <span className="aviso-senamhi__largo">Ver aviso oficial</span>
        <span className="aviso-senamhi__corto">Ver aviso</span> ↗<span className="sr-only"> (se abre en otra pestaña)</span>
      </a>
      <button type="button" className="aviso-senamhi__cerrar" onClick={cerrar} aria-label="Cerrar el aviso de SENAMHI">
        <IcoCerrar />
      </button>
    </div>
  )
}
