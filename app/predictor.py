"""
El punto ÚNICO donde el producto llama al modelo de downscaling.

    pred = Predictor(static)
    Xw, times = make_windows(X, times, k=pred.historia)   # pred.historia = cuadros de GFS que necesita
    Y = pred(Xw, horas_utc)     # Xw (N, k, 17, 13, 4) físico -> Y (N, 70, 35, 4) físico, fila 0 = sur

Qué modelo usa, en este orden:
1. models/mezcla.json: la mezcla de la submission final, con el peso de cada modelo:
       {"descripcion": "Mezcla Novatech (NUEVO)",
        "modelos": [{"archivo": "unet_h6_s0.pt", "peso": 0.6}, {"archivo": "unet_h12_s0.pt", "peso": 0.4}],
        "sesgo": {"T": -0.1}}
   "sesgo" (opcional) se suma a la mezcla por variable, igual que en la submission.
2. models/modelo_s*.pt: ensamble con promedio simple (lo que genera train/submission_notebook.ipynb).
3. Si no hay pesos, un MODELO DE RELLENO (interpolación + corrección por altura) para poder desarrollar
   el front y el back sin esperar al modelo. pred.tipo == "relleno" lo indica. NO se entrega así.

Cada .pt es un state_dict de app/modelo.py (DownscaleNet); su historia (3, 7, 13 cuadros...) y su ancho
se leen de los propios pesos. Para conectar OTRA arquitectura: agrega su clase en modelo.py y su carga
en cargar_modelos(); nada más del producto cambia.
"""
import glob
import os
import json
from pathlib import Path

import numpy as np

APP = Path(__file__).resolve().parent
RAIZ = APP.parent
MODELS = Path(os.environ.get("VS_MODELS", RAIZ / "models"))   # VS_MODELS: otra carpeta de pesos (pruebas)


class Predictor:
    def __init__(self, static, pesos=None, device="cpu"):
        self.static = static
        self.device = device
        self.mezcla = None                      # peso de cada modelo; None = promedio simple
        self.sesgo = {}                         # corrección final por variable, p. ej. {"T": -0.1}
        self.nombre = "U-Net Novatech"
        manifiesto = MODELS / "mezcla.json"
        if pesos is None and manifiesto.exists():
            m = json.loads(manifiesto.read_text(encoding="utf-8"))
            self.pesos = [str(MODELS / e["archivo"]) for e in m["modelos"]]
            self.mezcla = [float(e.get("peso", 1.0)) for e in m["modelos"]]
            self.nombre = m.get("descripcion", self.nombre)
            self.sesgo = {v: float(b) for v, b in m.get("sesgo", {}).items()}
        else:
            self.pesos = pesos if pesos is not None else sorted(glob.glob(str(MODELS / "modelo_s*.pt")))
        if self.pesos:
            from modelo import cargar_modelos
            self.modelos = cargar_modelos(self.pesos, device=device)
            self.tipo = "modelo"
            self.historia = max(m.k for m in self.modelos)
        else:
            self.modelos = None
            self.tipo = "relleno"
            self.historia = 3

    def __call__(self, Xw, horas_utc):
        if self.tipo == "modelo":
            from modelo import VARS, predecir_ensamble
            Y = predecir_ensamble(self.modelos, Xw, np.asarray(horas_utc), pesos=self.mezcla,
                                  device=self.device)
            for v, b in self.sesgo.items():
                Y[..., VARS.index(v)] += b
            Y[..., 0] = np.clip(Y[..., 0], 0, 100)          # RH acotada a [0, 100]
            return Y
        from ejemplo_producto import predecir as predecir_relleno
        return predecir_relleno(Xw, self.static)

    def describir(self):
        if self.tipo == "modelo":
            hs = sorted({m.k - 1 for m in self.modelos})
            return f"{self.nombre} · {len(self.modelos)} modelos · historia GFS de {'/'.join(map(str, hs))} h"
        return "MODELO DE RELLENO (solo desarrollo: interpolación + corrección por altura)"
