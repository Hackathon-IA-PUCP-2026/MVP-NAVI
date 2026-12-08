import type { Nivel } from '../api'
import { NIVELES } from '../api'
import { nivelNum } from '../util'

export function ChipNivel({ nivel, grande = false }: { nivel: Nivel | number; grande?: boolean }) {
  const n = nivelNum(nivel)
  return <span className={`chip-nivel nivel-${n} ${grande ? 'chip-nivel--grande' : ''}`}>{NIVELES[n] ?? '—'}</span>
}
