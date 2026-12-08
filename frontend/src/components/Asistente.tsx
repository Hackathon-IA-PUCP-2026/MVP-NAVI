import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, type MensajeChat, type RespuestaVentana } from '../api'

const SUGERENCIAS = [
  '¿Por qué esa es la mejor hora?',
  '¿Qué ropa y equipo llevo?',
  '¿Qué pasa si salgo 2 horas más tarde?',
  '¿Cuál es el tramo más peligroso?',
]

/** Chat sobre el resultado que el usuario está viendo. El backend responde con Gemini usando solo esas cifras. */
export function Asistente({ r }: { r: RespuestaVentana }) {
  const [mensajes, setMensajes] = useState<MensajeChat[]>([])
  const [texto, setTexto] = useState('')
  const [pensando, setPensando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const refChat = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = refChat.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [mensajes, pensando])

  async function enviar(pregunta: string) {
    const q = pregunta.trim()
    if (!q || pensando) return
    const historial = mensajes.slice(-12)
    setMensajes(ms => [...ms, { rol: 'usuario', texto: q }])
    setTexto('')
    setError(null)
    setPensando(true)
    try {
      const { respuesta } = await api.asistente({ pregunta: q, historial, resultado: r })
      setMensajes(ms => [...ms, { rol: 'asistente', texto: respuesta }])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo contactar al asistente.')
      setMensajes(ms => ms.slice(0, -1))   // la pregunta vuelve a la caja para reintentar
      setTexto(q)
    } finally {
      setPensando(false)
    }
  }

  return (
    <section className="tarjeta asistente" id="asistente" aria-labelledby="t-asistente">
      <div className="asistente__cabecera">
        <span className="asistente__icono" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-8.7 14.9L2 22l5.3-1.3A10 10 0 1 0 12 2Zm-4 9a1.3 1.3 0 1 1 0 2.6A1.3 1.3 0 0 1 8 11Zm4 0a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6Zm4 0a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6Z" /></svg>
        </span>
        <div>
          <h2 id="t-asistente">Pregúntale al asistente</h2>
          <p className="tenue">Responde sobre <strong>este</strong> resultado, con las cifras de nuestro modelo a 3 km en cada punto de tu ruta.</p>
        </div>
      </div>

      {(mensajes.length > 0 || pensando) && (
        <div className="chat" ref={refChat} aria-live="polite">
          {mensajes.map((m, i) => (
            <div key={i} className={`burbuja burbuja--${m.rol}`}>
              {m.rol === 'asistente' ? <TextoSimple texto={m.texto} /> : m.texto}
            </div>
          ))}
          {pensando && (
            <div className="burbuja burbuja--asistente escribiendo" aria-label="El asistente está escribiendo">
              <span /><span /><span />
            </div>
          )}
        </div>
      )}

      {mensajes.length === 0 && (
        <div className="sugerencias">
          {SUGERENCIAS.map(s => (
            <button key={s} type="button" className="chip-boton" onClick={() => enviar(s)} disabled={pensando}>{s}</button>
          ))}
        </div>
      )}

      {error && <div className="banda banda--error asistente__error"><span>{error}</span></div>}

      <form className="chat-form" onSubmit={e => { e.preventDefault(); void enviar(texto) }}>
        <textarea
          value={texto}
          onChange={e => setTexto(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void enviar(texto) }
          }}
          placeholder="Escribe tu pregunta… (Enter para enviar)"
          maxLength={1000}
          rows={1}
          aria-label="Tu pregunta al asistente"
        />
        <button type="submit" className="boton boton--primario" disabled={pensando || !texto.trim()}>
          {pensando ? 'Pensando…' : 'Enviar'}
        </button>
      </form>
      <p className="asistente__nota">Usa Gemini (Google). Puede equivocarse: verifica con las cifras de arriba. No reemplaza al SENAMHI ni a un guía.</p>
    </section>
  )
}

/** Markdown mínimo y seguro (sin HTML): párrafos, viñetas y **negritas**. */
function TextoSimple({ texto }: { texto: string }) {
  const bloques: ReactNode[] = []
  let lista: string[] = []
  const cerrarLista = () => {
    if (lista.length) bloques.push(<ul key={bloques.length}>{lista.map((l, i) => <li key={i}>{enLinea(l)}</li>)}</ul>)
    lista = []
  }
  for (const cruda of texto.split('\n')) {
    const linea = cruda.trim()
    const vineta = linea.match(/^([-*•]|\d+[.)])\s+(.*)$/)
    if (vineta) { lista.push(vineta[2]); continue }
    cerrarLista()
    if (linea) bloques.push(<p key={bloques.length}>{enLinea(linea.replace(/^#+\s*/, ''))}</p>)
  }
  cerrarLista()
  return <>{bloques}</>
}

function enLinea(t: string): ReactNode[] {
  return t.split(/(\*\*[^*]+\*\*)/g).map((trozo, i) =>
    trozo.startsWith('**') && trozo.endsWith('**') ? <strong key={i}>{trozo.slice(2, -2)}</strong> : trozo,
  )
}
