# models/

Aquí están los **pesos del modelo que carga el producto**.

**Lo que usa hoy la app: las 14 redes de S06 (`m0` … `m13`), con sus pesos en el repo.** Ninguno pasa de 100 MB (el más grande pesa 35 MB; unos 82 MB en total), así que van en GitHub y quien clone el repo tiene el modelo real sin bajar nada más. Son CNN, U-Net, redes dilatadas y regresiones ridge del mismo `pipeline.py` de los notebooks de Kaggle, con 2 h de historia del GFS, y se promedian con el mismo peso.

`models/**/*.pt` sigue en el `.gitignore` para no subir pesos por accidente: los de `m0` … `m13` se agregaron a propósito con `git add -f models/m*/modelo_0.pt`.

**La mezcla de `sub_big42` (`mezcla.json`)** tiene prioridad en cuanto sus carpetas traigan sus `modelo_*.pt`. Hoy solo tienen `config.json` y `artefactos.npz`, así que la app la salta con un aviso y usa S06.

## Cómo los carga el producto (`app/predictor.py`)

Cada red es una carpeta tal como la guarda `pipeline.save_models()` en los notebooks de Kaggle:

```text
models/
├── mezcla.json
├── unet128_h12_s42/
│   ├── config.json      arquitectura, ancho, lags del GFS
│   ├── artefactos.npz   normalización, climatología por hora (va en el repo)
│   └── modelo_0.pt      pesos (los de m0 … m13 están en GitHub)
├── unet384_h6_s42/
└── ...
```

1. **`mezcla.json`**: las redes de la submission y el peso de cada una. Si falta alguna carpeta, la app la omite con un aviso y renormaliza los pesos de las demás.

   ```json
   {
     "descripcion": "Mezcla Novatech (redes de sub_big42)",
     "modelos": [
       {"carpeta": "unet128_h12_s42", "peso": 0.08125},
       {"carpeta": "cnn_h6_s42", "peso": 0.35}
     ],
     "sesgo": {"T": -0.1}
   }
   ```

2. Sin `mezcla.json`, o si ninguna red de `mezcla.json` tiene sus pesos: todas las carpetas `models/*/config.json` que sí los tienen, con promedio simple (hoy, S06).
3. Si no hay pesos: el modelo de relleno, que **no se entrega**.

La historia del GFS que usa cada red (hasta 12 h) se lee de su `config.json`, y la app pide a Open-Meteo esas horas pasadas. `"sesgo"` es una corrección que se suma al final por variable, igual que en la submission.

**Versión reducida.** La submission final (`sub_big42`) mezcla 39 redes y CSV de etapas previas. Cuando estén sus pesos, la app usará solo las redes principales de esa mezcla (ver `REPORTE_PRODUCTO.md`), así que su predicción del test se parece mucho a la submission, pero no es idéntica.

Para comprobar que la app usa el modelo real:

- Arráncala **sin** `VS_DEMO_GFS` y abre `/api/salud`. Debe decir `"modelo": "modelo"`.
- Corre `python train/verificar_producto.py --comparar submission.csv` con la submission enviada a Kaggle. Predice el test con los mismos pesos que carga la app y debe terminar en `MISMO MODELO` cuando se compara con una submission hecha con esas mismas redes. Contra `sub_big42` la diferencia es pequeña pero no cero, por la versión reducida.
