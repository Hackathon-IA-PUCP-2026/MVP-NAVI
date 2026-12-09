"""
El punto ÚNICO donde el producto llama al modelo de downscaling.

    pred = Predictor(static)
    Y = pred.predecir(X, times)   # X (N, 17, 13, 4) GFS físico por hora, times 'YYYYMMDDHH' UTC
                                  # -> Y (N, 70, 35, 4) físico, fila 0 = sur
    pred.historia                 # horas de GFS previas que necesita (hay que pedirlas a Open-Meteo)

Qué modelo usa, en este orden:
1. models/mezcla.json: la mezcla de la submission final, con el peso de cada red:
       {"descripcion": "Mezcla Novatech",
        "modelos": [{"carpeta": "unet384_h6_s42", "peso": 0.4}, {"carpeta": "unet128_h12_s42", "peso": 0.2}],
        "sesgo": {"T": -0.1}}
   Cada "carpeta" es una salida de pipeline.save_models() de los notebooks de Kaggle:
   config.json + artefactos.npz (normalización, climatología, lags) + modelo_*.pt.
   También acepta {"archivo": "x.pt"} con un state_dict de app/modelo.py (DownscaleNet).
   "sesgo" (opcional) se suma a la mezcla por variable, igual que en la submission.
2. Carpetas models/*/config.json con sus pesos, promedio simple: si no hay mezcla.json, o si
   ninguna red de mezcla.json tiene sus modelo_*.pt (hoy: las 14 redes de S06, models/m0 … m13).
   En cuanto lleguen los pesos de la mezcla, esa vuelve a tener prioridad sola.
3. models/modelo_s*.pt: ensamble de DownscaleNet con promedio simple.
4. Si no hay pesos, un MODELO DE RELLENO (interpolación + corrección por altura) para poder desarrollar
   el front y el back sin esperar al modelo. pred.tipo == "relleno" lo indica. NO se entrega así.
"""
import glob
import json
import os
from pathlib import Path

import numpy as np

APP = Path(__file__).resolve().parent
RAIZ = APP.parent
MODELS = Path(os.environ.get("VS_MODELS", RAIZ / "models"))   # VS_MODELS: otra carpeta de pesos (pruebas)
VARS = ["RH", "T", "U", "V"]


def _ventanas(X, times, k):
    """[t-(k-1), ..., t] por hora real; si falta una hora previa se usa la hora t."""
    import pandas as pd
    ts = pd.to_datetime(np.asarray(times).astype(str), format="%Y%m%d%H")
    pos = {t: i for i, t in enumerate(ts)}
    idx = np.array([[pos.get(t - pd.Timedelta(hours=lag), i) for lag in range(k - 1, -1, -1)]
                    for i, t in enumerate(ts)])
    return X[idx].astype(np.float32)


def _tiene_pesos(ruta):
    """Un .pt suelto, o una carpeta del pipeline que trae sus modelo_*.pt. En el repo solo están
    config.json y artefactos.npz (los .pt pesan mucho): sin ellos la red se omite y no tumba la app."""
    ruta = Path(ruta)
    return ruta.is_file() or (ruta.is_dir() and any(ruta.glob("modelo_*.pt")))


class _Miembro:
    """Una red de la mezcla: carpeta del pipeline de Kaggle o .pt de DownscaleNet."""

    def __init__(self, ruta, peso, static, device):
        self.ruta, self.peso = Path(ruta), float(peso)
        if self.ruta.is_dir():
            import pipeline
            self.modelos, self.art = pipeline.load_models(self.ruta, static, device=device)
            lags = self.art.cfg["lags"]
            self.historia = max(0, max(lags))
            self.etiqueta = f"{self.art.cfg['arch']}{self.art.cfg.get('width', '')}"
        else:
            from modelo import cargar_modelos
            self.modelos, self.art = cargar_modelos([str(self.ruta)], device=device), None
            self.historia = self.modelos[0].k - 1
            self.etiqueta = "unet"

    def predecir(self, X, times, static):
        if self.art is not None:
            import pipeline
            return pipeline.predict(self.modelos, X, times, static, self.art)
        from modelo import predecir_ensamble
        horas = np.array([int(str(t)[-2:]) for t in times])
        return predecir_ensamble(self.modelos, _ventanas(X, times, self.historia + 1), horas)


class Predictor:
    def __init__(self, static, pesos=None, device="cpu"):
        self.static = static
        self.device = device
        self.sesgo = {}                         # corrección final por variable, p. ej. {"T": -0.1}
        self.nombre = "Mezcla Novatech"
        entradas = []                           # (ruta, peso)
        manifiesto = MODELS / "mezcla.json"
        if pesos is not None:
            entradas = [(p, 1.0) for p in pesos]
        elif manifiesto.exists():
            m = json.loads(manifiesto.read_text(encoding="utf-8"))
            for e in m["modelos"]:
                ruta = MODELS / (e.get("carpeta") or e["archivo"])
                if _tiene_pesos(ruta):
                    entradas.append((ruta, float(e.get("peso", 1.0))))
                elif ruta.exists():
                    print(f"AVISO: {ruta} no tiene sus pesos modelo_*.pt; se omite")
                else:
                    print(f"AVISO: {ruta} está en mezcla.json pero no en models/; se omite")
            if entradas:
                self.nombre = m.get("descripcion", self.nombre)
                self.sesgo = {v: float(b) for v, b in m.get("sesgo", {}).items()}
            else:
                print("AVISO: ninguna red de mezcla.json tiene sus pesos; se usan las carpetas de models/ que sí los tienen")
        if pesos is None and not entradas:
            carpetas = sorted((p.parent for p in MODELS.glob("*/config.json") if _tiene_pesos(p.parent)),
                              key=lambda c: (len(c.name), c.name))           # m0, m1, …, m10 en orden
            entradas = [(c, 1.0) for c in carpetas] or [(p, 1.0) for p in sorted(glob.glob(str(MODELS / "modelo_s*.pt")))]

        self.miembros = [_Miembro(r, w, static, device) for r, w in entradas]
        if self.miembros:
            self.tipo = "modelo"
            self.historia = max(m.historia for m in self.miembros)   # horas previas de GFS que hacen falta
        else:
            self.tipo = "relleno"
            self.historia = 2

    def predecir(self, X, times):
        """X (N, 17, 13, 4) GFS físico, una fila por hora; times (N,) 'YYYYMMDDHH'. Devuelve (N, 70, 35, 4)."""
        X = np.asarray(X, dtype=np.float32)
        times = np.asarray(times).astype(str)
        if self.tipo == "modelo":
            w = np.array([m.peso for m in self.miembros], dtype=np.float64)
            w = w / w.sum()
            Y = sum(wi * m.predecir(X, times, self.static) for wi, m in zip(w, self.miembros)).astype(np.float32)
            for v, b in self.sesgo.items():
                Y[..., VARS.index(v)] += b
            Y[..., 0] = np.clip(Y[..., 0], 0, 100)          # RH acotada a [0, 100]
            return Y
        from ejemplo_producto import predecir as predecir_relleno
        return predecir_relleno(_ventanas(X, times, 3), self.static)

    def __call__(self, X, times):
        return self.predecir(X, times)

    def describir(self):
        if self.tipo == "modelo":
            redes = sum(len(m.modelos) for m in self.miembros)
            return f"{self.nombre} · {redes} redes · historia GFS de hasta {self.historia} h"
        return "MODELO DE RELLENO (solo desarrollo: interpolación + corrección por altura)"
