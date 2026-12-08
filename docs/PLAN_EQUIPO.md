# Plan del equipo · Novatech

## Cómo correr el prototipo (5 minutos)

```bash
pip install -r requirements.txt
# copiar static.npz y test.npz de Kaggle a data/
VS_DEMO_GFS=1 python -m uvicorn api:app --app-dir app --reload   # Windows PowerShell: $env:VS_DEMO_GFS="1"; python -m uvicorn api:app --app-dir app --reload
```

Abrir http://localhost:8000. Para ver la API: http://localhost:8000/docs

La web ya está compilada en `app/web/`, así que para usarla basta con Python. Solo quien modifique el front necesita Node 20+:

```bash
cd frontend && npm install
npm run dev     # http://localhost:5173 con recarga instantánea (el backend debe estar corriendo en :8000)
npm run build   # antes de hacer commit: actualiza app/web/
```

**Regla del equipo:** si cambias algo en `frontend/src/`, corre `npm run build` y sube también `app/web/`. Si no, el jurado verá la versión anterior.

- `VS_DEMO_GFS=1` usa el GFS de `test.npz` y no llama a Open-Meteo. Sirve para desarrollar sin internet ni gastar el límite. **Quitarlo para el video y la entrega**: sin esa variable usa el pronóstico actual.
- Sin pesos en `models/`, el backend usa un **modelo de relleno** y la web lo avisa con un recuadro amarillo. En la entrega tiene que estar el modelo de nuestra submission final.

## Cómo está armado

Diagramas completos (modelo C4): [`docs/arquitectura/`](arquitectura/README.md). Se ven subiendo `workspace.dsl` a https://playground.structurizr.com.

```
Front (frontend/ -> build en app/web/)  --POST /api/ventana-->  Back (app/api.py, también sirve app/web/)
                                                                   |-- gfs_forecast.py  (GFS actual, con caché)
                                                                   |-- predictor.py     (modelo final o relleno)  <- AQUÍ se conecta el modelo
                                                                   `-- ruta_segura.py   (riesgo y ranking de horas de salida)
```

Contrato de la API: `docs/ejemplo_peticion.json` (lo que manda el front) y `docs/ejemplo_respuesta.json` (lo que devuelve el back, recortado). Los mismos tipos están en `frontend/src/api.ts`: si cambia la respuesta del backend, actualízalos ahí.

Front (`frontend/src/`):

```
App.tsx                      estado de la ruta y llamada a la API
components/MapaRuta.tsx      mapa: agregar, mover y borrar puntos; marcadores coloreados por riesgo
components/EditorRuta.tsx    puntos, horas de llegada, altitud y rango de salida
components/Recomendacion.tsx mejor hora + línea de tiempo por punto + contraste con el GFS
components/GraficoSeries.tsx sensación, temperatura, viento y humedad por punto
components/MatrizRiesgo.tsx  riesgo hora por hora en cada punto
estilos.css                  diseño (modo claro y oscuro, versión celular)
```

El prototipo anterior en HTML puro quedó en `docs/prototipo_v0.html`, como referencia.

## Reparto sugerido

| Quién | Qué | Entregable |
|---|---|---|
| Modelo | Superar 0.4976, comparar U-Net vs. modelo actual, ensamble. Dejar `train/submission_notebook.ipynb` reproducible y los pesos en `models/` | Score + pesos |
| Integración | Conectar el modelo ganador en `app/predictor.py`; probar con el GFS real (sin `VS_DEMO_GFS`) | Producto con modelo real |
| Front | Web en React + Vite + TypeScript (`frontend/`). Pendiente: rutas conocidas precargadas (p. ej. Pisco, Ishinca), probar en celular real. Siempre `npm run build` antes de subir | Web lista para el video |
| Producto y pitch | Validar con 1 o 2 guías/andinistas (¿los umbrales tienen sentido?, ¿qué ruta usar en el demo?), guion y video de máx. 3 min, completar README y REPORTE | Video + documentos |

## Pendientes antes del 8 dic, 23:59

- [ ] Modelo final elegido y sus pesos en `models/`
- [ ] Producto probado con el GFS actual (sin `VS_DEMO_GFS`)
- [ ] Ruta real para el demo (p. ej. un acceso a un nevado), con coordenadas
- [ ] Repo público creado desde la plantilla oficial, con todos como colaboradores
- [ ] README: integrantes, link del video; REPORTE: scores reales
- [ ] Alguien fuera del equipo clona el repo y lo corre siguiendo solo el README
- [ ] Formulario de entrega
