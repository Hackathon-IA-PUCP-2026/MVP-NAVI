import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, type ComparacionChat, type MensajeChat, type RespuestaVentana } from '../api'
import { IcoAsistente, IcoCerrar, IcoEnviar } from './Iconos'

const SUGERENCIAS = ['¿Es seguro subir mañana?', '¿A qué hora hace menos viento?', '¿Habrá helada esta noche?']

/**
 * Asistente de montaña: botón flotante abajo a la derecha y un panel de chat.
 * Responde con Gemini usando el pronóstico que la persona está viendo (su ruta, si la calculó, y las zonas).
 * Queda montado al cerrarse, así la conversación no se pierde.
 */
export function Asistente({ resultado, comparacion, borrador, disponible, abierto, onAbrir, onCerrar }: {
  resultado: RespuestaVentana | null
  /** Tabla de la sección Confianza (nuestra IA vs ECMWF e ICON), si ya se calculó: va como contexto. */
  comparacion: ComparacionChat | null
  /** Pregunta que se deja escrita en la caja (p. ej. desde "Preguntarle a NAVI por qué"); cambia con cada id. */
  borrador: { id: number; texto: string } | null
  disponible: boolean
  abierto: boolean
  onAbrir: () => void
  onCerrar: () => void
}) {
  const [mensajes, setMensajes] = useState<MensajeChat[]>([])
  const [texto, setTexto] = useState('')
  const [pensando, setPensando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const refChat = useRef<HTMLDivElement>(null)
  const refTexto = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (borrador) setTexto(borrador.texto)
  }, [borrador])

  useEffect(() => {
    const el = refChat.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [mensajes, pensando, abierto])

  useEffect(() => {
    if (!abierto) return
    refTexto.current?.focus()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [abierto, onCerrar])

  async function enviar(pregunta: string) {
    const q = pregunta.trim()
    if (!q || pensando || !disponible) return
    const historial = mensajes.slice(-12)
    setMensajes(ms => [...ms, { rol: 'usuario', texto: q }])
    setTexto('')
    setError(null)
    setPensando(true)
    try {
      const { respuesta } = await api.asistente({ pregunta: q, historial, resultado: resultado ?? {}, comparacion })
      setMensajes(ms => [...ms, { rol: 'asistente', texto: respuesta }])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo contactar al asistente.')
      setMensajes(ms => ms.slice(0, -1)) // la pregunta vuelve a la caja para reintentar
      setTexto(q)
    } finally {
      setPensando(false)
    }
  }

  const saludo = resultado?.mejor
    ? `Hola. Ya vi tu ruta "${resultado.ruta}". Pregúntame lo que quieras sobre ella: a qué hora salir, qué llevar o qué pasa si sales más tarde.`
    : 'Hola. ¿A dónde vas? Te digo cómo estará el clima en la Cordillera Blanca, la mejor hora y qué llevar.'

  return (
    <>
      <button type="button" className={`fab ${abierto ? 'fab--abierto' : ''}`} onClick={abierto ? onCerrar : onAbrir}
              aria-label={abierto ? 'Cerrar el asistente de montaña' : 'Abrir el asistente de montaña'} aria-expanded={abierto}>
        {abierto ? <IcoCerrar /> : <IcoAsistente />}
        {!abierto && <span className="fab__punto" aria-hidden="true" />}
      </button>

      <section className="chat-panel" hidden={!abierto} role="dialog" aria-labelledby="t-asistente">
        <header className="chat-panel__cabecera">
          <h2 id="t-asistente">Asistente de montaña</h2>
          <button type="button" className="chat-panel__cerrar" onClick={onCerrar} aria-label="Cerrar el asistente">
            <IcoCerrar />
          </button>
        </header>

        <div className="chat" ref={refChat} aria-live="polite">
          <div className="burbuja burbuja--asistente">{saludo}</div>
          {!disponible && (
            <div className="burbuja burbuja--asistente">
              El asistente no está activado en este servidor: falta la clave de Gemini. Ver la guía de instalación.
            </div>
          )}
          {disponible && mensajes.length === 0 && (
            <div className="sugerencias">
              {SUGERENCIAS.map(s => (
                <button key={s} type="button" className="chip-boton" onClick={() => enviar(s)} disabled={pensando}>{s}</button>
              ))}
            </div>
          )}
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

        {error && <p className="mensaje mensaje--error chat-panel__error" role="alert">{error}</p>}

        <form className="chat-form" onSubmit={e => { e.preventDefault(); void enviar(texto) }}>
          <textarea
            ref={refTexto}
            value={texto}
            onChange={e => setTexto(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void enviar(texto) }
            }}
            placeholder="Escribe tu pregunta…"
            maxLength={1000}
            rows={1}
            disabled={!disponible}
            aria-label="Tu pregunta al asistente"
          />
          <button type="submit" className="chat-form__enviar" disabled={pensando || !texto.trim() || !disponible} aria-label="Enviar pregunta">
            {pensando ? <span className="girando" aria-hidden="true" /> : <IcoEnviar />}
          </button>
        </form>
        <p className="chat-panel__nota">Usa Gemini de Google y puede equivocarse. No reemplaza al SENAMHI ni a un guía.</p>
      </section>
    </>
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
