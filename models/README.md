# models/

Aquí van los **pesos de tu modelo final**: los mismos que generaron tu submission de Kaggle y que carga tu producto.

- Guarda solo los pesos, sin el estado del optimizador. Por ejemplo, en PyTorch: `torch.save(model.state_dict(), "models/modelo.pt")`.
- Si aun así pasan de **100 MB** (el límite de GitHub), súbelos a Google Drive o Hugging Face, con acceso para cualquiera con el link, y pon el link en el README principal y aquí.

**Link a los pesos: [https://huggingface.co/USUARIO/ventana-segura-pesos]**. Están en un repo de modelos de Hugging Face, porque el Space no acepta archivos de más de 10 MB ni GitHub los de más de 100 MB. Por eso `models/*.pt` está en el `.gitignore`. Para bajarlos aquí: `hf download USUARIO/ventana-segura-pesos --local-dir models`. Ver [docs/DESPLIEGUE.md](../docs/DESPLIEGUE.md).

## Cómo los carga el producto (`app/predictor.py`)

1. **`mezcla.json`**, si existe: la mezcla de la submission final, con el peso de cada modelo.

   ```json
   {
     "descripcion": "Mezcla Novatech (sub_big42)",
     "modelos": [
       {"archivo": "unet_h6_s0.pt",  "peso": 0.6},
       {"archivo": "unet_h12_s0.pt", "peso": 0.4}
     ]
   }
   ```

2. Si no hay `mezcla.json`: todos los `modelo_s*.pt`, con promedio simple (lo que genera `train/submission_notebook.ipynb`).
3. Si no hay pesos: el modelo de relleno, que **no se entrega**.

Cada `.pt` es un `state_dict` de `DownscaleNet` (`app/modelo.py`). La historia del GFS que usa cada modelo (2, 6 o 12 h) y su ancho se leen de los propios pesos, y la app descarga del GFS las horas pasadas que haga falta.

`"sesgo"` es opcional: una corrección que se suma al final por variable, por ejemplo `{"T": -0.1}`, igual que en la submission.

Para comprobar que la app usa el modelo real:

- Arráncala **sin** `VS_DEMO_GFS` y abre `/api/salud`. Debe decir `"modelo": "modelo"`.
- Corre `python train/verificar_producto.py --comparar submission.csv` con la submission enviada a Kaggle. Predice el test con los mismos pesos que carga la app y debe terminar en `MISMO MODELO`.
