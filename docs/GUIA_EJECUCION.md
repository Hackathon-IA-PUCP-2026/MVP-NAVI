# Guía para ejecutar Ventana Segura

Paso a paso para correr el producto en tu computadora. Los comandos son para **Windows (PowerShell)**; al final de cada paso están los de macOS y Linux.

Todo se corre **desde la carpeta del repositorio**, salvo el paso 1.

## Requisitos

- **Python 3.10 o más nuevo.** Lo probamos con 3.13 y 3.14.
  - En Windows, comprueba con `py --version`.
  - Si no lo tienes, instálalo desde https://www.python.org/downloads/ marcando **"Add python.exe to PATH"**, o con `winget install Python.Python.3.13`.
- **Git**, para bajar el código. También puedes bajar el ZIP desde GitHub (*Code → Download ZIP*).
- **Internet**, para descargar el pronóstico GFS de Open-Meteo. Es gratis y no pide clave.
- Unos **2 GB libres** para PyTorch y las demás librerías.
- **No hace falta Node.** La web ya viene compilada en `app/web/` y la sirve el mismo backend.

## 1. Bajar el código

```powershell
git clone https://github.com/Hackathon-IA-PUCP-2026/MVP-Ventana-Segura-.git
cd MVP-Ventana-Segura-
```

## 2. Instalar las dependencias

Se instalan en un entorno virtual (`.venv`), sin tocar el Python del sistema:

```powershell
py -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

Tarda unos minutos, sobre todo por PyTorch.

No hace falta "activar" el entorno: todos los comandos de esta guía llaman directo a `.venv\Scripts\python`. Así se evita el bloqueo de scripts de PowerShell.

> macOS / Linux: `python3 -m venv .venv` y `.venv/bin/python -m pip install -r requirements.txt`.
> En Linux, si no tienes GPU, instala antes PyTorch para CPU, que pesa mucho menos: `.venv/bin/python -m pip install torch --index-url https://download.pytorch.org/whl/cpu`.

## 3. Poner la data de la competencia

La app necesita **`data/static.npz`**: el relieve de 3 km y las coordenadas de la grilla. Es data de la competencia, así que no está en GitHub.

1. Entra a https://www.kaggle.com/competitions/hackathon-ia-pucp-2026/data. Si te lo pide, acepta las reglas de la competencia.
2. Descarga `static.npz` y guárdalo en la carpeta `data/` del repositorio.
3. Opcional: descarga también `test.npz`, para el modo sin internet (sección "Modo sin internet").

También se puede con la API de Kaggle: ver [data/README.md](../data/README.md).

## 4. Poner los pesos del modelo

Los pesos del modelo final y `mezcla.json` van en la carpeta `models/`. En [models/README.md](../models/README.md) están el link y el formato.

Si `models/` no tiene pesos, la app igual arranca, pero con un **modelo de relleno**: interpolación del GFS con corrección por altura, solo para desarrollo. La web lo avisa con una banda amarilla.

## 5. Activar el asistente de IA (opcional)

El chat "Pregúntale al asistente" usa Gemini de Google. Sin clave, todo lo demás funciona igual y la web oculta el chat.

1. Crea una clave en https://aistudio.google.com/apikey (*Create API key*).
2. Crea tu archivo `.env` a partir del ejemplo y ábrelo:

   ```powershell
   Copy-Item .env.example .env
   notepad .env
   ```

3. Pega la clave después de `GEMINI_API_KEY=` y guarda.

El archivo `.env` **no se sube a GitHub**: está en el `.gitignore`. Nunca pongas la clave en el código.

> macOS / Linux: `cp .env.example .env` y edítalo con cualquier editor.

## 6. Arrancar la app

```powershell
.venv\Scripts\python -m uvicorn api:app --app-dir app --port 8000
```

Cuando aparezca `Uvicorn running on http://127.0.0.1:8000`, ya está lista.

Deja esa ventana abierta: si la cierras, la app se apaga. Para apagarla a propósito, presiona **Ctrl+C**.

> macOS / Linux: `.venv/bin/python -m uvicorn api:app --app-dir app --port 8000`.

## 7. Usarla

1. Abre **http://localhost:8000** en el navegador.
2. Pulsa **"Usar ruta de ejemplo"**, o marca tus puntos en el mapa dentro del recuadro azul, en el orden en que los recorres.
3. Ajusta las horas para llegar a cada punto y entre qué horas puedes salir.
4. Pulsa **"Calcular mejor hora de salida"**. La primera vez tarda más, porque descarga el GFS y corre el modelo; después queda en caché 1 hora.

El resultado aparece en secciones:

- **En pocas palabras:** el veredicto en frases simples.
- **1. Tu mejor hora de salida:** cada punto a la hora en que llegas, la diferencia con el GFS de 27 km y otras horas que también sirven.
- **2. Hora a hora:** gráfico y matriz de riesgo de cada punto.
- **3. ¿Dudas?:** el asistente. Solo aparece si configuraste la clave en el paso 5.

## 8. Comprobar que todo está bien

Abre http://localhost:8000/api/salud. Debe responder algo así:

```json
{"ok": true, "modelo": "modelo", "asistente": true, ...}
```

- `"modelo": "modelo"`: cargó los pesos finales.
- `"modelo": "relleno"`: no hay pesos (paso 4).
- `"asistente": true`: el asistente está activo. Si sale `false`, revisa el paso 5.

La documentación interactiva de la API está en http://localhost:8000/docs.

## Mostrarla por internet (opcional)

Para que otros la abran desde su celular o su casa, con la app corriendo, abre un túnel gratis de Cloudflare. No pide cuenta.

1. Instala `cloudflared` una sola vez y abre una terminal **nueva**:

   ```powershell
   winget install --id Cloudflare.cloudflared -e
   ```

2. En esa terminal nueva, abre el túnel:

   ```powershell
   cloudflared tunnel --url http://localhost:8000
   ```

3. Comparte la URL `https://….trycloudflare.com` que imprime.

A tener en cuenta:

- Funciona mientras tu laptop, la app y el túnel sigan encendidos.
- La URL **cambia cada vez** que abres el túnel. Si solo reinicias la app, deja el túnel abierto y la URL se mantiene.
- Antes de presentar, pulsa **Calcular** una vez. Cloudflare corta las respuestas que tardan más de 100 s, y la primera es la más lenta.

Para un servidor permanente, ver [DESPLIEGUE.md](DESPLIEGUE.md).

## Modo sin internet (solo para desarrollo)

Si no hay internet o no quieres gastar el límite de Open-Meteo, la app puede usar el GFS de `data/test.npz` (julio de 2024) en vez del pronóstico de hoy:

```powershell
$env:VS_DEMO_GFS = "1"
.venv\Scripts\python -m uvicorn api:app --app-dir app --port 8000
```

La web lo marca como "GFS de demostración". **No es el pronóstico real.** Para volver al modo normal, cierra esa terminal o corre `Remove-Item Env:VS_DEMO_GFS`.

> macOS / Linux: `VS_DEMO_GFS=1 .venv/bin/python -m uvicorn api:app --app-dir app --port 8000`.

## Sin la web (por consola)

```powershell
.venv\Scripts\python app/ruta_segura.py --demo
```

Deja un informe en texto y un gráfico en `app/salidas/`. Para tu propia ruta, usa `--ruta mi_ruta.json`; la plantilla está en `app/rutas/plantilla.json`.

## Actualizar a la última versión

```powershell
git pull
.venv\Scripts\python -m pip install -r requirements.txt
```

Luego reinicia la app: **Ctrl+C** y el comando del paso 6.

## Problemas frecuentes

| Qué pasa | Qué hacer |
|---|---|
| `py` no se reconoce | Instala Python (ver Requisitos) y abre una terminal nueva. |
| Al arrancar: `FileNotFoundError` con `static.npz` | Falta `data/static.npz` (paso 3). |
| Al arrancar: el puerto 8000 está ocupado | Otra app lo usa. Arranca con `--port 8001` y abre http://localhost:8001; si usas túnel, apúntalo a ese puerto. |
| La web dice "No se pudo conectar con el backend" | La app no está corriendo: vuelve al paso 6. |
| Banda amarilla "Modelo de relleno" | No hay pesos en `models/` (paso 4). |
| Calcular tarda mucho o falla con un mensaje de Open-Meteo | Open-Meteo pone un límite de uso; espera un minuto y vuelve a intentar. |
| No aparece "Pregúntale al asistente" | Falta la clave en `.env`, o editaste `.env` con la app prendida: reiníciala (paso 6). |
| El asistente responde "Gemini respondió 400" | La clave está mal copiada: revisa `.env`, sin espacios ni comillas de más. |
| El asistente responde "… el modelo … no existe para tu clave" | Agrega a `.env` una línea `VS_GEMINI_MODELO=` con un modelo de Gemini disponible para tu clave, y reinicia. |
| El asistente responde "… 429" | Se alcanzó el límite de uso de la clave; espera un minuto. |
| `cloudflared`: `failed with status 429` | Cloudflare limita los túneles gratis; reintenta en un minuto. |
| `cloudflared`: "Unable to reach the origin service" | El túnel funciona pero la app no está corriendo en ese puerto: arráncala (paso 6). |
