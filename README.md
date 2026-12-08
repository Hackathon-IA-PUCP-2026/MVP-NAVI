# Ventana Segura · Cordillera Blanca

**¿A qué hora salgo para MI ruta?** Un producto para guías de montaña y andinistas, construido sobre un modelo de IA que baja el pronóstico global (GFS, 27 km) a mapas de 3 km de temperatura, viento y humedad.

> Hackathon IA PUCP 2026 · Equipo: **Novatech**
> Integrantes: **[Nombre 1], [Nombre 2], [Nombre 3]**
> Video pitch: **[LINK AL VIDEO]**

## El problema

En la Cordillera Blanca puede haber hasta 20 °C de diferencia, a la misma hora, entre un valle y un nevado. Los pronósticos globales ven la sierra en celdas de ~27 km: un solo número para el pueblo, la morrena y la cumbre. Quien decide a qué hora salir a una cumbre (frío, viento, nubes) lo hace hoy con esa información borrosa o con la experiencia de otros días.

## Qué hace

Le das los puntos de tu ruta (inicio, campamento, collado, cumbre) y cuánto tardas en llegar a cada uno. El producto:

1. Descarga el pronóstico GFS actual (Open-Meteo) y lo pasa por **nuestro modelo de downscaling** (U-Net, el mismo de la submission de Kaggle) para obtener mapas de 3 km.
2. Toma el valor del modelo **en cada punto de tu ruta**, lo corrige por la altura real del punto y calcula temperatura, **sensación térmica** (con viento) y humedad.
3. Prueba **todas las horas de salida** posibles y mide el riesgo (frío, viento, nubosidad) en cada punto **a la hora en que llegarías a él**.
4. Te recomienda la mejor ventana de salida, te dice cuáles evitar y **dónde el GFS común se queda corto** (diferencia de temperatura frente al pronóstico de 27 km).

Salida: un informe en texto y un gráfico en `app/salidas/`.

## Instalar y ejecutar

Solo necesitas Python 3.10+. **No hace falta Node**: la web ya viene compilada en `app/web/` y la sirve el mismo backend.

```bash
git clone [URL DE ESTE REPOSITORIO] && cd [CARPETA]
pip install -r requirements.txt
# data/static.npz: relieve y coordenadas, de la pestaña Data de Kaggle (kaggle.com/competitions/hackathon-ia-pucp-2026)
# models/: pesos del modelo final y mezcla.json (ver models/README.md)

python -m uvicorn api:app --app-dir app
```

Abre **http://localhost:8000**, marca tu ruta en el mapa (o "Usar ruta de ejemplo") y pulsa **Calcular**. La documentación de la API está en http://localhost:8000/docs.

### Modificar la web (solo para desarrollo)

El código de la web está en `frontend/` (React + Vite + TypeScript) y necesita Node 20+.

```bash
cd frontend
npm install
npm run dev     # http://localhost:5173, recarga al guardar; /api va al backend en :8000 (déjalo corriendo)
npm run build   # compila en app/web/: súbelo al repo junto con el código
```

También por consola: `python app/ruta_segura.py --demo` o `python app/ruta_segura.py --ruta mi_ruta.json` (plantilla en `app/rutas/plantilla.json`).

El pronóstico GFS se guarda en caché (1 hora) para no agotar el límite gratuito de Open-Meteo.

### Demo con URL pública (opcional)

Para mostrarla en vivo fuera de tu red, con la app corriendo, abre un túnel gratis de Cloudflare (no pide cuenta):

```bash
cloudflared tunnel --url http://localhost:8000
```

Imprime una URL `https://….trycloudflare.com` que funciona mientras la laptop y la app sigan encendidas; cambia cada vez que se abre el túnel. Para un servidor permanente hay un `Dockerfile` listo: ver [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).

## Reproducir la submission de Kaggle

`train/submission_notebook.ipynb`, corrido de principio a fin solo con la data oficial (`data/`), entrena el modelo, valida con corte temporal, genera `submission.csv` y guarda los pesos en `models/`. Corre en Kaggle (GPU T4) o Colab. Semillas fijas, rutas relativas.

## Estructura

```text
app/api.py             backend (FastAPI): /api/salud, /api/dominio, /api/ventana; además sirve la web
frontend/              código de la web: React + Vite + TypeScript (mapa Leaflet, gráficos Chart.js)
app/web/               web compilada (npm run build); es lo que ve el usuario en http://localhost:8000
app/predictor.py       único punto donde se llama al modelo
app/modelo.py          modelo U-Net (la misma definición que usa el notebook)
app/ruta_segura.py     lógica del producto: muestreo por punto, sensación térmica, riesgo, ranking de salidas
app/gfs_forecast.py    descarga del GFS actual (Open-Meteo)
docs/                  ejemplos de petición y respuesta de la API
docs/arquitectura/     modelo C4 de la arquitectura (Structurizr DSL) y cómo verlo
train/submission_notebook.ipynb   entrenamiento + submission
models/                pesos del modelo final (o link a ellos) y mezcla.json
train/verificar_producto.py       comprueba que el producto usa el mismo modelo que la submission
Dockerfile             despliegue en un servidor con Docker (ver docs/DESPLIEGUE.md)
app/preparar_despliegue.py        al arrancar en el servidor, arma data/static.npz y baja los pesos
REPORTE_PRODUCTO.md    reporte para el jurado
```

## Aviso

Información orientativa. No reemplaza el pronóstico oficial del SENAMHI ni el criterio de un guía. El modelo es una aproximación del modelo físico WRF y tiene errores, sobre todo en viento y en cumbres por encima del relieve de 3 km.

## Datos y referencia

Data de la competencia: DSC PUCP y Grupo IA-PUCP. Carhuancho, C., Villanueva, E., Yarlequé, C., Principe, R. E., & Castromonte, M. (2025). *Artificial Intelligence in Geosciences, 6*, 100143. https://doi.org/10.1016/j.aiig.2025.100143
