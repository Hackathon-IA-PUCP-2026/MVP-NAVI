import type { Salud } from '../api'

export function Encabezado({ salud, sinConexion }: { salud: Salud | null; sinConexion: boolean }) {
  return (
    <header className="encabezado">
      <svg className="encabezado__cordillera" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 120 L0 92 L90 60 L150 78 L250 22 L300 50 L340 38 L430 88 L520 46 L560 60 L640 10 L700 54 L760 40 L850 84 L930 34 L990 58 L1060 28 L1130 70 L1200 52 L1200 120 Z" />
      </svg>
      <div className="encabezado__contenido">
        <div className="marca">
          <span className="marca__logo" aria-hidden="true">
            <svg viewBox="0 0 32 32"><path d="M3 26 13 9l4 6 3-4 9 15Z" fill="currentColor" /><path d="m13 9 2.7 4.1-2.7 1.7-2.4-1.5Z" fill="#F5F5DC" /></svg>
          </span>
          <div>
            <h1>Ventana Segura</h1>
            <p>¿A qué hora salgo para mi ruta? Pronóstico a 3 km con IA en cada punto, a la hora en que llegarás.</p>
          </div>
        </div>
        <div className="estado-sistema" aria-label="Estado del sistema">
          {salud ? (
            <>
              <span className={`pastilla ${salud.modelo === 'modelo' ? 'pastilla--ok' : 'pastilla--aviso'}`}>
                <i /> {salud.modelo === 'modelo' ? 'Modelo U-Net' : 'Modelo de relleno'}
              </span>
              <span className={`pastilla ${salud.demo_gfs ? 'pastilla--aviso' : 'pastilla--ok'}`}>
                <i /> {salud.demo_gfs ? 'GFS demo (jul 2024)' : 'GFS en vivo'}
              </span>
            </>
          ) : sinConexion ? (
            <span className="pastilla pastilla--error"><i /> Sin conexión con la API</span>
          ) : (
            <span className="pastilla"><i /> Conectando…</span>
          )}
        </div>
      </div>
    </header>
  )
}
