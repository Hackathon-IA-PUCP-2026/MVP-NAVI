# Reporte del producto · Novatech

**Integrantes:** [Nombre 1], [Nombre 2], [Nombre 3]
**Producto:** se ejecuta en local, ver README (`python app/ruta_segura.py --demo`)
**Video pitch:** [LINK]

> Campos entre corchetes: completar con los resultados reales de Kaggle antes de entregar.

---

## 1. ¿Qué modelo o arquitectura usaron?

Mezcla de redes a 3 km entrenadas con `app/pipeline.py`, el mismo módulo de los notebooks de Kaggle. La principal es una **U-Net residual**: interpola el GFS a la grilla de 70×35 en varias horas de historia (lags de 0, 1, 3, 6 y 12 h, o hasta 6 h según la red), le agrega la climatología de esa hora, 10 features de relieve del DEM oficial (pendiente, orientación, TPI multiescala, curvatura, desnivel respecto de la celda GFS), la interacción viento × ladera y un mapa estático aprendido. Bloques residuales con GroupNorm condicionados por la hora y el día del año (FiLM), atención multi-cabeza en el cuello de botella, y predice la **corrección sobre el GFS interpolado**. La pérdida pondera cada variable igual que la métrica (1/RMSE de la climatología²). La mezcla se completa con una CNN tipo starter con 6 h de historia.

**Versión de la app.** La submission final (`sub_big42`, LB público 0.51678) promedia 39 redes y predicciones previas del equipo guardadas en CSV, que no tienen pesos propios. Para que el producto corra en CPU y use pesos reales, la app carga una **versión reducida con las redes principales de esa mezcla** (definidas en `models/mezcla.json`: U-Net de ancho 128, 256 y 384 con 6 y 12 h de historia, más la CNN de 6 h, con los mismos pesos relativos y el mismo sesgo de T de −0.1 K). Las predicciones de la app son, por eso, muy cercanas pero no idénticas a la submission: en el test, la red U-Net 128 sola difiere de la submission en RMSE 0.39 K de T y 0.6–0.7 m/s de viento, frente a 2.07 K y 2.1–2.7 m/s de error de la climatología.

| | |
|---|---|
| Arquitectura | U-Net residual con FiLM y atención (ancho 128–384, historia GFS de 6 y 12 h) + CNN de 6 h |
| Parámetros / tamaño de los pesos | ~21.7 M (83 MB) la U-Net de ancho 128; las de 256 y 384 son más grandes |
| Score en el leaderboard público | 0.51678 (`sub_big42`, mezcla completa) |
| Score en tu validación local | [completar] (baseline del starter ≈ 0.40 en el test) |
| Tiempo de inferencia (36 horas de pronóstico) y hardware | ~1.8 s por U-Net de ancho 128 en CPU de 4 núcleos |

## 2. ¿Para quién es y qué problema le resuelve?

Para guías de montaña y andinistas de la Cordillera Blanca. Hoy deciden a qué hora salir mirando un pronóstico de 27 km que da un solo número para el valle y la cumbre, o con la experiencia de días anteriores. Con el producto deciden la hora de salida y si postergar, con frío, viento y nubosidad estimados donde estarán realmente a la hora en que lleguen a cada punto.

## 3. ¿Cuál es la propuesta de valor del producto?

Responde "¿a qué hora salgo para mi ruta?" con un pronóstico de 3 km por punto de la ruta y por hora de llegada, no un mapa general. Cuantificable con datos reales: [completar con 1 o 2 casos, p. ej. "el GFS daba X °C en el collado; nuestro modelo, Y °C"].

## 4. ¿Por qué tu producto es diferente a algo usual?

Una app de clima muestra un mapa o un número por localidad. Este producto parte de la **ruta** del usuario, evalúa **todas las horas de salida** teniendo en cuenta cuándo llegará a cada punto, corrige por la altura real del punto, calcula sensación térmica con el viento y recomienda una ventana (y cuáles evitar). Además muestra dónde el GFS común subestima el frío o el viento.

## 5. ¿Cómo usa el producto la salida de tu modelo?

1. `gfs_forecast.py` descarga el GFS actual (Open-Meteo) a la grilla 17×13.
2. `app/predictor.py` lee `models/mezcla.json`, carga cada red con `app/pipeline.py` (pesos `modelo_0.pt` más su normalización, climatología y lags en `artefactos.npz` y `config.json`, tal como salieron de Kaggle), las mezcla con sus pesos y genera mapas de 70×35 de RH, T, U y V a 3 km. Pide a Open-Meteo las horas pasadas que necesitan los lags (hasta 12 h).
3. `app/ruta_segura.py` interpola bilinealmente los mapas en cada punto de la ruta, corrige la temperatura por la diferencia entre la altura real del punto y la del relieve de 3 km (6.5 °C/km), calcula sensación térmica y viento, y asigna un nivel de riesgo (frío, viento, humedad alta) a la hora en que se llega a cada punto, para cada hora de salida posible.
4. Entrega un informe en texto y un gráfico con la mejor salida, las peores y la comparación contra el GFS crudo.

Sin el modelo, el producto no funciona: la temperatura y el viento por punto salen de sus mapas de 3 km.

## 6. Limitaciones y próximos pasos

- El modelo aproxima al WRF, no a la realidad: sus errores son mayores en viento y en cumbres más altas que el relieve de 3 km. La corrección por altura es una aproximación lineal.
- Los umbrales de riesgo (sensación térmica, viento, humedad) son orientativos, no calibrados con guías ni con observaciones. Falta validarlos con estaciones y con guías de montaña.
- No incluye precipitación, nubosidad ni radiación; la humedad alta es solo un indicador indirecto.
- Dominio limitado a la zona de la Cordillera Blanca de la data de la competencia.
- Próximos pasos: validar umbrales con guías, agregar aviso por WhatsApp o texto, y un resumen en lenguaje natural con un LLM.
- Aviso: no reemplaza el pronóstico oficial del SENAMHI ni el criterio de un guía.
