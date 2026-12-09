import { useEffect, useRef, useState } from 'react'
import mascotaPlana from '../assets/mascota.png'

/** API de public/sati/sati.js (personaje 3D de plastilina hecho con three.js r128). */
interface SatiApi { saludar(): void; destruir(): void }
declare global {
  interface Window { SatiMascota?: { montar(host: HTMLElement, op?: { onTap?: () => void }): SatiApi } }
}

const BASE = import.meta.env.BASE_URL

function cargarScript(src: string) {
  return new Promise<void>((ok, falla) => {
    const s = document.createElement('script')
    s.src = src
    s.async = false
    s.onload = () => ok()
    s.onerror = () => falla(new Error(`No se pudo cargar ${src}`))
    document.head.appendChild(s)
  })
}

// El motor 3D pesa ~600 KB: se pide una sola vez y después de que la app terminó de cargar.
let cargando: Promise<void> | null = null
function cargarSati() {
  if (window.SatiMascota) return Promise.resolve()
  cargando ??= cargarScript(`${BASE}sati/three.min.js`).then(() => cargarScript(`${BASE}sati/sati.js`))
  return cargando
}

function hayWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

// Safari no tiene requestIdleCallback: ahí se espera un poco con setTimeout.
const conIdle = typeof window.requestIdleCallback === 'function'
const cuandoEsteLibre = (fn: () => void): number =>
  conIdle ? window.requestIdleCallback(fn, { timeout: 2500 }) : window.setTimeout(fn, 1200)
const cancelar = (id: number) => (conIdle ? window.cancelIdleCallback(id) : window.clearTimeout(id))

/**
 * Sati, la mascota de NAVI, en 3D: respira, parpadea y saluda al tocarla (arrastrar la gira).
 * Mientras carga, o si el equipo no tiene WebGL, se ve el dibujo plano.
 */
export function Sati({ onTocar }: { onTocar: () => void }) {
  const caja = useRef<HTMLDivElement>(null)
  const tocar = useRef(onTocar)
  tocar.current = onTocar
  const [en3d, setEn3d] = useState(false)

  useEffect(() => {
    if (!hayWebGL()) return
    let api: SatiApi | null = null
    let vivo = true
    const id = cuandoEsteLibre(() => {
      cargarSati()
        .then(() => {
          if (!vivo || !caja.current || !window.SatiMascota) return
          api = window.SatiMascota.montar(caja.current, { onTap: () => tocar.current() })
          setEn3d(true)
        })
        .catch(() => { /* sin internet o bloqueado: se queda el dibujo plano */ })
    })
    return () => {
      vivo = false
      cancelar(id)
      api?.destruir()
    }
  }, [])

  return (
    <div className={`sati ${en3d ? 'sati--3d' : ''}`}>
      <div ref={caja} className="sati__escena" aria-hidden="true" />
      {!en3d && (
        <img className="sati__plana" src={mascotaPlana} alt="" width={224} height={143} onClick={onTocar} />
      )}
    </div>
  )
}
