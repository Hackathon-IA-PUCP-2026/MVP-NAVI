import type { RespuestaMapa, Salud } from '../api'

/** Explicación simple + el estado técnico (lo que antes eran las etiquetas del encabezado). */
export function ComoFunciona({ salud, mapa }: { salud: Salud | null; mapa: Omit<RespuestaMapa, 'temp_c_x10' | 'viento_kmh' | 'humedad_pct'> | null }) {
  const relleno = (mapa?.modelo ?? salud?.modelo) === 'relleno'
  const demo = mapa?.demo ?? salud?.demo_gfs
  return (
    <div className="como">
      <h3 className="panel__subtitulo">Qué hace</h3>
      <p>
        Te dice <strong>a qué hora salir</strong> para tu ruta en la Cordillera Blanca: prueba cada hora de salida y mira el frío,
        el viento y la humedad en cada punto, <strong>a la hora en que llegarías</strong>.
      </p>

      <h3 className="panel__subtitulo">Cómo lo calcula</h3>
      <ol className="pasos">
        <li>Descarga el pronóstico mundial más reciente (GFS). Ese pronóstico ve la sierra en cuadros de unos 27 km: un solo número para el valle y la cumbre.</li>
        <li>Nuestra inteligencia artificial lo convierte en un mapa de <strong>3 km</strong>, que distingue valles, quebradas y nevados. Aprendió de simulaciones de alta resolución de la zona.</li>
        <li>En cada punto de tu ruta corrige la temperatura por la altura y calcula la <strong>sensación térmica</strong> con el viento.</li>
        <li>Le pone un semáforo a cada hora de salida y te recomienda la mejor.</li>
      </ol>

      <h3 className="panel__subtitulo">El semáforo</h3>
      <ul className="lista-semaforo">
        <li><span className="punto-color verde" aria-hidden="true" /><span><strong>Buenas condiciones:</strong> sin frío fuerte, viento fuerte ni niebla.</span></li>
        <li><span className="punto-color ambar" aria-hidden="true" /><span><strong>Precaución:</strong> sensación bajo −5 °C, viento desde 29 km/h o humedad desde 95 % (nube o niebla).</span></li>
        <li><span className="punto-color rojo" aria-hidden="true" /><span><strong>No recomendado:</strong> sensación bajo −15 °C o viento desde 43 km/h.</span></li>
      </ul>

      <h3 className="panel__subtitulo">Límites</h3>
      <ul>
        <li>Es una ayuda para decidir: <strong>no reemplaza el pronóstico oficial del SENAMHI ni el criterio de un guía</strong>.</li>
        <li>Se equivoca más con el viento y en las cumbres más altas.</li>
        <li>No pronostica lluvia, tormentas eléctricas, avalanchas ni el estado de los glaciares.</li>
        <li>Solo cubre el recuadro azul del mapa.</li>
      </ul>

      <h3 className="panel__subtitulo">Datos técnicos</h3>
      <dl className="ficha">
        <div><dt>Modelo</dt><dd>{relleno ? 'Modelo de relleno (solo desarrollo, no es el modelo final)' : 'Downscaling con IA (mezcla de redes neuronales) de 27 km a 3 km'}</dd></div>
        <div><dt>Pronóstico base</dt><dd>{demo ? 'GFS de demostración (julio 2024), no es el de hoy' : 'GFS en vivo (NOAA, vía Open-Meteo); la app lo vuelve a descargar cada hora'}</dd></div>
        {mapa && <div><dt>Detalle</dt><dd>{mapa.modelo_descripcion}</dd></div>}
        <div><dt>Asistente</dt><dd>{salud?.asistente ? 'Activo (Gemini de Google)' : 'No configurado en este servidor'}</dd></div>
        <div><dt>Datos de entrenamiento</dt><dd>DSC PUCP y Grupo IA-PUCP (Carhuancho et al., 2025)</dd></div>
      </dl>
      <p className="tenue nota">Hackathon IA PUCP 2026 · Equipo Novatech.</p>
    </div>
  )
}
