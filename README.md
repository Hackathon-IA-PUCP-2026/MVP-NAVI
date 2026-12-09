# NAVI · Cordillera Blanca

**¿A qué hora salgo para MI ruta?** Un producto para guías de montaña y andinistas, construido sobre un modelo de IA que baja el pronóstico global (GFS, 27 km) a mapas de 3 km de temperatura, viento y humedad.

<div align="center">

![Hackathon IA PUCP 2026](https://img.shields.io/badge/Hackathon_IA_PUCP-2026-b4552f?style=for-the-badge)
![Equipo Novatech](https://img.shields.io/badge/Equipo-Novatech-3b3029?style=for-the-badge)

| 👥 Integrantes |
| :---: |
| Sebastian Ubaldo Pariachi Limahuaya |
| Vitaly Baca Camargo Arturo |
| Yeraldi Mercedes Montufar Paiva |
| Christoper Steven Rivas Castillo |

🎬 **Video pitch:** [LINK AL VIDEO]

</div>

## El problema

En la Cordillera Blanca puede haber hasta 20 °C de diferencia, a la misma hora, entre un valle y un nevado. Los pronósticos globales ven la sierra en celdas de ~27 km: un solo número para el pueblo, la morrena y la cumbre. Quien decide a qué hora salir a una cumbre (frío, viento, nubes) lo hace hoy con esa información borrosa o con la experiencia de otros días.

## Qué hace

Le das los puntos de tu ruta (inicio, campamento, collado, cumbre) y cuánto tardas en llegar a cada uno. El producto:

1. Descarga el pronóstico GFS actual (Open-Meteo) y lo pasa por **nuestro modelo de downscaling** (una mezcla de redes neuronales entrenadas para la competencia de Kaggle, con el mismo código de la submission) para obtener mapas de 3 km.
2. Toma el valor del modelo **en cada punto de tu ruta**, lo corrige por la altura real del punto y calcula temperatura, **sensación térmica** (con viento) y humedad.
3. Prueba **todas las horas de salida** posibles y mide el riesgo (frío, viento, nubosidad) en cada punto **a la hora en que llegarías a él**.
4. Te recomienda la mejor ventana de salida, te dice cuáles evitar y **dónde el GFS común se queda corto** (diferencia de temperatura frente al pronóstico de 27 km).
5. Lo resume **en palabras simples** y, si configuras una clave de Gemini, un **asistente** responde tus dudas sobre ese resultado usando solo sus cifras (opcional: sin clave, todo lo demás funciona igual).

Salida: un informe en texto y un gráfico en `app/salidas/`.

## Cómo ejecutarlo

**Guía completa paso a paso, con problemas frecuentes: [docs/GUIA_EJECUCION.md](docs/GUIA_EJECUCION.md).**

Solo necesitas **Python 3.10+**. **No hace falta Node**: la web ya viene compilada en `app/web/` y la sirve el mismo backend.

**1. Bajar el código e instalar** (Windows, PowerShell):

```powershell
git clone https://github.com/Hackathon-IA-PUCP-2026/MVP-NAVI.git
cd MVP-NAVI
py -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

**2. Data:** baja `static.npz` de la [pestaña Data de la competencia en Kaggle](https://www.kaggle.com/competitions/hackathon-ia-pucp-2026/data) y ponlo en `data/`. Ver [data/README.md](data/README.md).

**3. Pesos del modelo:** ya vienen en el repo (`models/m0` … `models/m13`; ver [models/README.md](models/README.md)). No hay que bajar nada.

**4. Asistente de IA (opcional):** el chat "Pregúntale al asistente" usa Gemini de Google y necesita una **clave**.

Sin clave, todo lo demás funciona igual (mapa, mejor hora de salida, Confianza), pero el chat solo responde:

> El asistente no está activado en este servidor: falta la clave de Gemini.

**Por qué no viene activado al clonar:** la clave va en un archivo llamado `.env`, y ese archivo **no se sube a GitHub**. Está en el `.gitignore` y, además, GitHub bloquea cualquier commit que contenga una clave, para que nadie de afuera pueda usarla. Por eso **cada persona que clona el repo crea su propio `.env` una sola vez**:

1. **Consigue una clave.** Dos opciones:
   - créala gratis con tu cuenta de Google en https://aistudio.google.com/apikey (botón *Create API key*), o
   - pide la del equipo a quien la tenga, **por mensaje privado**. Nunca la pegues en el repo, en un issue ni en el grupo.
2. **Crea tu archivo `.env`** en la carpeta del proyecto (`MVP-NAVI`), a partir del ejemplo, y ábrelo:

   ```powershell
   Copy-Item .env.example .env
   notepad .env
   ```

   Si ya tenías un `.env`, no lo copies de nuevo porque borrarías tu clave: solo ábrelo con `notepad .env`.
3. **Pega la clave** justo después de `GEMINI_API_KEY=`, en la misma línea, sin espacios ni comillas. Debe quedar así:

   ```
   GEMINI_API_KEY=tu_clave
   ```

   Guarda con **Ctrl+S** y cierra el Bloc de notas.
4. **Reinicia la app** si ya estaba prendida: **Ctrl+C** en su terminal y otra vez el comando del paso 5. La clave solo se lee al arrancar.
5. **Comprueba** que quedó activado: con la app prendida, abre http://localhost:8000/api/salud. Debe decir `"asistente": true`.

**Si no funciona:**

| Qué pasa | Qué hacer |
|---|---|
| `/api/salud` sigue diciendo `"asistente": false` | Windows a veces guarda el archivo como `.env.txt`. Revísalo con `Get-ChildItem -Force .env*`; si aparece `.env.txt`, renómbralo con `Rename-Item .env.txt .env` y reinicia la app. |
| Editaste `.env` y el chat sigue igual | Reinicia la app: la clave solo se lee al arrancar. |
| El chat responde "Gemini respondió 400" o "403" | La clave está mal copiada o ya no es válida: revisa `.env` (sin espacios ni comillas) o crea una nueva. |
| El chat responde "… 429" | Se alcanzó el límite de uso gratuito de la clave: espera un minuto y vuelve a preguntar. |

Más detalle en la [guía completa](docs/GUIA_EJECUCION.md#5-activar-el-asistente-de-ia-opcional).

**5. Arrancar:**

```powershell
.venv\Scripts\python -m uvicorn api:app --app-dir app --port 8000
```

**6. Usar:** abre **http://localhost:8000**, pulsa **"Usar ruta de ejemplo"** (o marca tus puntos en el mapa) y luego **"Calcular mejor hora de salida"**. Para apagar la app, presiona Ctrl+C.

Para comprobar que todo está bien, abre http://localhost:8000/api/salud:

- `"modelo"` dice qué cargó: `"modelo"` son los pesos finales y `"relleno"` significa que no hay pesos.
- `"asistente"` dice si el asistente está activo.

La documentación de la API está en http://localhost:8000/docs.

En macOS o Linux los pasos son los mismos, cambiando los comandos:

- crear el entorno: `python3 -m venv .venv`;
- instalar: `.venv/bin/python -m pip install -r requirements.txt`;
- copiar el ejemplo: `cp .env.example .env`;
- arrancar: `.venv/bin/python -m uvicorn api:app --app-dir app --port 8000`.

También por consola: `.venv\Scripts\python app/ruta_segura.py --demo` o `--ruta mi_ruta.json` (plantilla en `app/rutas/plantilla.json`).

El pronóstico GFS se guarda en caché (1 hora) para no agotar el límite gratuito de Open-Meteo.

### Demo con URL pública (opcional)

Para mostrarla en vivo fuera de tu red, con la app corriendo, abre un túnel gratis de Cloudflare. No pide cuenta. Se instala una vez con `winget install --id Cloudflare.cloudflared -e`. Después, en otra terminal:

```powershell
cloudflared tunnel --url http://localhost:8000
```

Imprime una URL `https://….trycloudflare.com`.

- Funciona mientras la laptop y la app sigan encendidas.
- La URL cambia cada vez que se abre el túnel.
- Para un servidor permanente hay un `Dockerfile` listo: ver [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).

### Modificar la web (solo para desarrollo)

El código de la web está en `frontend/` (React + Vite + TypeScript) y necesita Node 20+.

```bash
cd frontend
npm install
npm run dev     # http://localhost:5173, recarga al guardar; /api va al backend en :8000 (déjalo corriendo)
npm run build   # compila en app/web/: súbelo al repo junto con el código
```

## Reproducir la submission de Kaggle

`train/submission_notebook.ipynb`, corrido de principio a fin solo con la data oficial (`data/`), entrena el modelo, valida con corte temporal, genera `submission.csv` y guarda los pesos en `models/`. Corre en Kaggle (GPU T4) o Colab. Semillas fijas, rutas relativas.

## Estructura

```text
app/api.py             backend (FastAPI): /api/salud, /api/dominio, /api/ventana, /api/asistente; además sirve la web
app/asistente.py       asistente (Gemini): responde dudas sobre el resultado y sobre cómo funciona el producto
.env.example           plantilla del archivo .env con la clave de Gemini (el .env real no se sube)
frontend/              código de la web: React + Vite + TypeScript (mapa Leaflet, gráficos Chart.js)
app/web/               web compilada (npm run build); es lo que ve el usuario en http://localhost:8000
app/predictor.py       único punto donde se llama al modelo
app/modelo.py          modelo U-Net (la misma definición que usa el notebook)
app/ruta_segura.py     lógica del producto: muestreo por punto, sensación térmica, riesgo, ranking de salidas
app/gfs_forecast.py    descarga del GFS actual (Open-Meteo)
docs/GUIA_EJECUCION.md guía paso a paso para ejecutar el producto y problemas frecuentes
docs/                  ejemplos de petición y respuesta de la API
docs/arquitectura/     modelo C4 de la arquitectura (Structurizr DSL) y cómo verlo
train/submission_notebook.ipynb   entrenamiento + submission
models/                pesos del modelo (m0 … m13, en el repo) y mezcla.json
train/verificar_producto.py       comprueba que el producto usa el mismo modelo que la submission
Dockerfile             despliegue en un servidor con Docker (ver docs/DESPLIEGUE.md)
app/preparar_despliegue.py        al arrancar en el servidor, arma data/static.npz y baja los pesos
REPORTE_PRODUCTO.md    reporte para el jurado
```

## Aviso

Información orientativa. No reemplaza el pronóstico oficial del SENAMHI ni el criterio de un guía. El modelo es una aproximación del modelo físico WRF y tiene errores, sobre todo en viento y en cumbres por encima del relieve de 3 km.

## Datos y referencia

Data de la competencia: DSC PUCP y Grupo IA-PUCP. Carhuancho, C., Villanueva, E., Yarlequé, C., Principe, R. E., & Castromonte, M. (2025). *Artificial Intelligence in Geosciences, 6*, 100143. https://doi.org/10.1016/j.aiig.2025.100143
