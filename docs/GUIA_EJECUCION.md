# Guía para ejecutar NAVI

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
git clone https://github.com/Hackathon-IA-PUCP-2026/MVP-NAVI.git
cd MVP-NAVI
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

**No tienes que hacer nada:** los pesos ya vienen en el repositorio (las 14 redes de `models/m0` … `models/m13`). En [models/README.md](../models/README.md) está el detalle.

Si `models/` no tuviera pesos, la app igual arranca, pero con un **modelo de relleno**: interpolación del GFS con corrección por altura, solo para desarrollo. La web lo avisa con una banda amarilla.

## 5. Activar el asistente de IA (opcional)

El chat "Pregúntale al asistente" usa Gemini de Google y necesita una **clave**. Sin clave, todo lo demás funciona igual, pero el chat solo responde:

> El asistente no está activado en este servidor: falta la clave de Gemini.

**Por qué no viene activado al clonar:** la clave va en un archivo llamado `.env`, y ese archivo **no se sube a GitHub**. Está en el `.gitignore` y, además, GitHub bloquea cualquier commit que contenga una clave. Así nadie de afuera puede usarla. Por eso **cada persona que clona el repo crea su propio `.env` una sola vez**, siguiendo estos pasos:

1. **Consigue una clave.** Dos opciones:
   - créala gratis con tu cuenta de Google en https://aistudio.google.com/apikey (*Create API key*), o
   - pide la del equipo a quien la tenga, **por mensaje privado**. Nunca la pegues en el repo, en un issue ni en el grupo.
2. **Crea tu archivo `.env`** en la carpeta del proyecto, a partir del ejemplo, y ábrelo:

   ```powershell
   Copy-Item .env.example .env
   notepad .env
   ```

   Si ya tenías un `.env`, no lo copies de nuevo (borrarías tu clave): solo ábrelo con `notepad .env`.
3. **Pega la clave** justo después de `GEMINI_API_KEY=`, sin espacios ni comillas, en la misma línea. Debe quedar así: `GEMINI_API_KEY=tu_clave`. Guarda con **Ctrl+S** y cierra el Bloc de notas.
4. **Reinicia la app** si ya estaba prendida: **Ctrl+C** en su terminal y otra vez el comando del paso 6. La clave solo se lee al arrancar.
5. **Comprueba** que quedó activado: con la app prendida, abre http://localhost:8000/api/salud. Debe decir `"asistente": true`.

Si sigue diciendo `false`, casi siempre es porque Windows guardó el archivo como `.env.txt`. Revísalo con:

```powershell
Get-ChildItem -Force .env*
```

Si aparece `.env.txt`, renómbralo con `Rename-Item .env.txt .env` y reinicia la app.

> macOS / Linux: `cp .env.example .env`, edítalo con cualquier editor y reinicia la app.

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
| El chat dice "El asistente no está activado en este servidor: falta la clave de Gemini." | No hay clave: el `.env` no viene al clonar y cada uno crea el suyo (paso 5). Si ya lo creaste, reinicia la app (paso 6) y revisa que no se haya guardado como `.env.txt`. |
| El asistente responde "Gemini respondió 400" | La clave está mal copiada: revisa `.env`, sin espacios ni comillas de más. |
| El asistente responde "… el modelo … no existe para tu clave" | Agrega a `.env` una línea `VS_GEMINI_MODELO=` con un modelo de Gemini disponible para tu clave, y reinicia. |
| El asistente responde "… 429" | Se alcanzó el límite de uso de la clave; espera un minuto. |
| `cloudflared`: `failed with status 429` | Cloudflare limita los túneles gratis; reintenta en un minuto. |
| `cloudflared`: "Unable to reach the origin service" | El túnel funciona pero la app no está corriendo en ese puerto: arráncala (paso 6). |
