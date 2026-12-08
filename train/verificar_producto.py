"""
Comprueba que el PRODUCTO usa el mismo modelo que la submission de Kaggle.

Carga los pesos con app/predictor.py (exactamente como lo hace la app), predice el test oficial
(data/test.npz), escribe el CSV en el formato de Kaggle y, si se le pasa la submission enviada,
mide la diferencia por variable. Si el producto y la submission son el mismo modelo, la diferencia
es ~0 (solo redondeo).

Uso, desde la raíz del repositorio:
    python train/verificar_producto.py --comparar submission.csv
    python train/verificar_producto.py --salida submission_producto.csv
"""
import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "app"))
from modelo import VARS          # noqa: E402
from predictor import Predictor  # noqa: E402


def ventanas(X, times, k):
    """[t-(k-1), ..., t] por hora real; si falta una hora previa se repite la hora t (como el notebook)."""
    ts = pd.to_datetime(times, format="%Y%m%d%H")
    pos = {t: i for i, t in enumerate(ts)}
    out = np.empty((len(X), k) + X.shape[1:], np.float32)
    for i, t in enumerate(ts):
        for j, lag in enumerate(range(k - 1, -1, -1)):
            out[i, j] = X[pos.get(t - pd.Timedelta(hours=lag), i)]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--comparar", help="submission enviada a Kaggle (CSV id,RH,T,U,V)")
    ap.add_argument("--salida", default="submission_producto.csv")
    a = ap.parse_args()

    st = dict(np.load(RAIZ / "data" / "static.npz"))
    te = np.load(RAIZ / "data" / "test.npz")
    X, times = te["X"].astype(np.float32), te["times"].astype(str)
    pred = Predictor(st)
    print("Modelo del producto:", pred.tipo, "|", pred.describir())
    if pred.tipo != "modelo":
        sys.exit("No hay pesos en models/: el producto está usando el modelo de relleno.")

    horas = np.array([int(t[-2:]) for t in times])
    P = pred(ventanas(X, times, pred.historia), horas)                    # (horas_test, 70, 35, 4)

    muestra = RAIZ / "data" / "sample_submission.csv"
    ids = pd.read_csv(muestra if muestra.exists() else a.comparar, usecols=["id"])["id"]
    partes = ids.str.split("_", expand=True)
    pos = {t: i for i, t in enumerate(times)}
    ti = partes[0].map(pos).values
    assert not pd.isna(ti).any(), "hay horas de la submission que no están en test.npz"
    r, c = partes[1].astype(int).values, partes[2].astype(int).values
    sub = pd.DataFrame({"id": ids})
    for k, v in enumerate(VARS):
        sub[v] = P[ti.astype(int), r, c, k].round(3)
    sub.to_csv(a.salida, index=False)
    print(f"Escribí {a.salida}: {len(sub):,} filas")

    if a.comparar:
        ref = pd.read_csv(a.comparar)
        assert (ref["id"].values == sub["id"].values).all(), "los ids no están en el mismo orden"
        print("Diferencia producto vs submission enviada:")
        peor = 0.0
        for v in VARS:
            d = sub[v].values - ref[v].values
            rmse = float(np.sqrt((d ** 2).mean())); peor = max(peor, rmse)
            print(f"  {v}: RMSE {rmse:.4f} | máx {np.abs(d).max():.4f}")
        # redondeo y GPU vs CPU dan ~0.001; otra semilla u otro modelo dan 0.2 o más
        print("MISMO MODELO" if peor < 0.05 else "NO COINCIDEN: el producto no usa el modelo de la submission")


if __name__ == "__main__":
    main()
