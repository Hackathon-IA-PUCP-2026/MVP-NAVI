# Arquitectura de Ventana Segura (modelo C4)

El archivo [`workspace.dsl`](workspace.dsl) describe toda la arquitectura con el **modelo C4** escrito en **Structurizr DSL**. Es un solo archivo de texto: de él salen todos los diagramas, así que si cambia el sistema se actualiza ahí y los diagramas se regeneran solos.

## Cómo verlo

### Opción 1: en el navegador, sin instalar nada (recomendada)

1. Entra a **https://playground.structurizr.com**
2. Sube el archivo `docs/arquitectura/workspace.dsl` con la opción para cargar un archivo desde tu computadora.
3. Pulsa **Render**. Arriba puedes elegir cada vista (N1, N2, N3a, N3b, flujo y despliegue).

### Opción 2: en tu computadora, con Docker

Desde la raíz del repositorio, en PowerShell:

```powershell
docker run -it --rm -p 8080:8080 -v "${PWD}\docs\arquitectura:/usr/local/structurizr" structurizr/structurizr local
```

Abre http://localhost:8080. Si editas `workspace.dsl`, recarga la página para ver los cambios. Esta versión reemplaza a la antigua imagen `structurizr/lite`.

Para editar el archivo con colores de sintaxis en VS Code, busca una extensión de "Structurizr DSL" en el marketplace.

## Qué muestra cada vista

C4 explica un sistema como un mapa con zoom: cada nivel acerca la cámara un paso.

| Vista | Nivel C4 | Pregunta que responde |
|---|---|---|
| **N1-Contexto** | 1. Contexto | ¿Quién usa Ventana Segura y con qué servicios externos habla? |
| **N2-Contenedores** | 2. Contenedores | ¿Qué piezas se ejecutan o guardan datos, y cómo se comunican? |
| **N3a-Componentes-API** | 3. Componentes | ¿Cómo está organizado el backend por dentro (`app/`)? |
| **N3b-Componentes-Web** | 3. Componentes | ¿Cómo está organizada la web por dentro (`frontend/src/`)? |
| **Flujo-Calcular** | Dinámica | ¿Qué pasa, paso a paso, al pulsar "Calcular mejor hora de salida"? |
| **Despliegue-Local** | Despliegue | ¿Cómo corre en una laptop, con un solo comando? |
| **Despliegue-Entrenamiento** | Despliegue | ¿Dónde se entrena el modelo y salen los pesos? |

El nivel 4 de C4 (código) no se dibuja: para eso está el propio código, y cada componente indica su archivo (por ejemplo `predictor.py` o `MapaRuta.tsx`).

## Resumen en una pantalla

**Nivel 1 · Contexto.** El **andinista o guía** usa Ventana Segura. Para funcionar, el sistema descarga el pronóstico GFS de **Open-Meteo**, muestra el mapa de **OpenTopoMap** y comparte por **WhatsApp**. El **equipo** entrena el modelo con la data de **Kaggle** y sube ahí la submission.

**Nivel 2 · Contenedores.**

| Contenedor | Tecnología | Qué hace |
|---|---|---|
| Web | React + Vite + TypeScript | La interfaz. Se compila en `app/web/` y la sirve la API: el usuario no necesita Node. |
| API | Python, FastAPI, Uvicorn | Recibe la ruta, obtiene el pronóstico, corre el modelo, calcula el riesgo y responde. |
| CLI de consola | Python | La misma lógica por terminal (`python app/ruta_segura.py --demo`). |
| Notebook de entrenamiento | Jupyter, PyTorch | Entrena la U-Net, genera `submission.csv` y los pesos. |
| Datos de la competencia | `.npz` en `data/` | Relieve, grillas y el GFS de julio 2024 para el modo demo. |
| Pesos del modelo | `.pt` en `models/` | El modelo final que usa el producto. |
| Caché del GFS | `app/gfs_cache.npz` | Evita gastar el límite de Open-Meteo (dura 1 hora). |

**Nivel 3 · Lo más importante del backend.** `predictor.py` es **el único lugar donde se conecta el modelo**: si hay pesos en `models/` usa la U-Net y, si no, el modelo de relleno. Cambiar de modelo no toca nada más del producto.

**Flujo al pulsar "Calcular":**

1. La web envía la ruta a `POST /api/ventana`.
2. El backend pide el pronóstico a 3 km de las próximas 48 h.
3. Si no está en memoria, pide el GFS.
4. Lo descarga de Open-Meteo solo si la caché en disco tiene más de 1 hora.
5. Arma las ventanas t-2, t-1 y t.
6. El modelo (o el relleno) predice los mapas de 3 km.
7. El motor de riesgo evalúa cada punto a la hora en que llegarás, ordena las horas de salida y devuelve la recomendación a la web.

## Cómo mantenerlo al día

- Si agregas un archivo importante (un componente React nuevo, un endpoint, otra fuente de datos), agrégalo en `workspace.dsl` dentro del contenedor que corresponda.
- Las relaciones están ordenadas de nivel 1 a nivel 3. Si agregas una nueva, ponla en su sección para no duplicar flechas en los diagramas.
- Los colores usan la paleta del producto: Taupe (personas), Buff (nuestro sistema), Tan (contenedores), Ecru (componentes), Greige (sistemas externos) y Beige (archivos).
