# models/

Aquí van los **pesos de tu modelo final**: los mismos que generaron tu submission de Kaggle y que carga tu producto.

- Guarda solo los pesos, sin el estado del optimizador. Por ejemplo, en PyTorch: `torch.save(model.state_dict(), "models/modelo.pt")`.
- Si aun así pasan de **100 MB** (el límite de GitHub), súbelos a Google Drive o Hugging Face, con acceso para cualquiera con el link, y pon el link en el README principal y aquí.

**Link a los pesos: [https://huggingface.co/USUARIO/ventana-segura-pesos]**. Están en un repo de modelos de Hugging Face, porque el Space no acepta archivos de más de 10 MB ni GitHub los de más de 100 MB. Por eso `models/*.pt` está en el `.gitignore`. Para bajarlos aquí: `hf download USUARIO/ventana-segura-pesos --local-dir models`. Ver [docs/DESPLIEGUE.md](../docs/DESPLIEGUE.md).

## Cómo los carga el producto (`app/predictor.py`)

Cada red es una carpeta tal como la guarda `pipeline.save_models()` en los notebooks de Kaggle:

```text
models/
├── mezcla.json
├── unet128_h12_s42/
│   ├── config.json      arquitectura, ancho, lags del GFS
│   ├── artefactos.npz   normalización, climatología por hora (va en el repo)
│   └── modelo_0.pt      pesos (Hugging Face, no van en GitHub)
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

2. Sin `mezcla.json`: todas las carpetas `models/*/config.json` con promedio simple.
3. Si no hay pesos: el modelo de relleno, que **no se entrega**.

La historia del GFS que usa cada red (hasta 12 h) se lee de su `config.json`, y la app pide a Open-Meteo esas horas pasadas. `"sesgo"` es una corrección que se suma al final por variable, igual que en la submission.

**Versión reducida.** La submission final (`sub_big42`) mezcla 39 redes y CSV de etapas previas. La app usa solo las redes principales de esa mezcla (ver `REPORTE_PRODUCTO.md`), así que su predicción del test se parece mucho a la submission, pero no es idéntica.

Para comprobar que la app usa el modelo real:

- Arráncala **sin** `VS_DEMO_GFS` y abre `/api/salud`. Debe decir `"modelo": "modelo"`.
- Corre `python train/verificar_producto.py --comparar submission.csv` con la submission enviada a Kaggle. Predice el test con los mismos pesos que carga la app y debe terminar en `MISMO MODELO` cuando se compara con una submission hecha con esas mismas redes. Contra `sub_big42` la diferencia es pequeña pero no cero, por la versión reducida.
