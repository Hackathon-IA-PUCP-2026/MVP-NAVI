# Reporte del producto · Novatech

**Integrantes:** [Nombre 1], [Nombre 2], [Nombre 3]
**Producto:** se ejecuta en local, ver README (`python app/ruta_segura.py --demo`)
**Video pitch:** [LINK]

> Campos entre corchetes: completar con los resultados reales de Kaggle antes de entregar.

---

## 1. ¿Qué modelo o arquitectura usaron?

U-Net a 3 km. Interpola el GFS (ventana de 3 horas: t-2, t-1, t) a la grilla de 70×35 y le suma la hora del día (seno y coseno), el relieve, su parte de alta frecuencia (lo que el GFS no ve), las pendientes y la posición. Tres niveles de reducción con normalización de grupo, y predice la **anomalía respecto de la climatología de esa hora**. La pérdida es la propia métrica (promedio del RMSE de cada variable dividido por el de la climatología). Se entrena con AdamW, OneCycle y EMA de pesos. Validación con corte temporal: se entrena hasta el 15 de junio y se valida del 16 al 30. El modelo final se reentrena con toda la data con las épocas ya validadas y se ensamblan 5 semillas.

| | |
|---|---|
| Arquitectura | U-Net (3 niveles, ancho 48) sobre GFS interpolado + relieve, ensamble de 5 semillas |
| Parámetros / tamaño de los pesos | ~1.9 M por modelo, ~8.7 MB por semilla (~43 MB en total) |
| Score en el leaderboard público | [completar] |
| Score en tu validación local | [completar] (baseline del starter ≈ 0.40 en el test) |
| Tiempo de inferencia (24 horas de pronóstico) y hardware | [medir: CPU y, si aplica, GPU] |

## 2. ¿Para quién es y qué problema le resuelve?

Para guías de montaña y andinistas de la Cordillera Blanca. Hoy deciden a qué hora salir mirando un pronóstico de 27 km que da un solo número para el valle y la cumbre, o con la experiencia de días anteriores. Con el producto deciden la hora de salida y si postergar, con frío, viento y nubosidad estimados donde estarán realmente a la hora en que lleguen a cada punto.

## 3. ¿Cuál es la propuesta de valor del producto?

Responde "¿a qué hora salgo para mi ruta?" con un pronóstico de 3 km por punto de la ruta y por hora de llegada, no un mapa general. Cuantificable con datos reales: [completar con 1 o 2 casos, p. ej. "el GFS daba X °C en el collado; nuestro modelo, Y °C"].

## 4. ¿Por qué tu producto es diferente a algo usual?

Una app de clima muestra un mapa o un número por localidad. Este producto parte de la **ruta** del usuario, evalúa **todas las horas de salida** teniendo en cuenta cuándo llegará a cada punto, corrige por la altura real del punto, calcula sensación térmica con el viento y recomienda una ventana (y cuáles evitar). Además muestra dónde el GFS común subestima el frío o el viento.

## 5. ¿Cómo usa el producto la salida de tu modelo?

1. `gfs_forecast.py` descarga el GFS actual (Open-Meteo) a la grilla 17×13.
2. `app/modelo.py` carga los mismos pesos de la submission (`models/modelo_s*.pt`, con su normalización y climatología dentro) y genera mapas de 70×35 de RH, T, U y V a 3 km.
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
