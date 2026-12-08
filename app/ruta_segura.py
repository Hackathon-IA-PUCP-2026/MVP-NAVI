"""
Ventana Segura · Cordillera Blanca
==================================
Producto para guías de montaña y andinistas.

Pregunta que responde: "Para MI ruta, ¿a qué hora conviene salir?"

Un pronóstico global (GFS, ~27 km) ve una sola celda para el valle, la morrena y el nevado.
Este producto baja ese pronóstico a 3 km con nuestro modelo (el mismo de Kaggle), toma los puntos
de la ruta (campamento, collado, cumbre...), calcula temperatura, sensación térmica y viento donde
realmente estará la persona a la hora en que llegue a cada punto, y compara todas las horas de
salida posibles para recomendar la mejor ventana y avisar dónde el GFS "común" se queda corto.

Uso:
    python app/ruta_segura.py --demo                          # ruta de ejemplo generada desde el relieve
    python app/ruta_segura.py --ruta app/rutas/plantilla.json # tu ruta
    python app/ruta_segura.py --ruta mi_ruta.json --desde 2026-07-01 --hasta 2026-07-03   # fechas pasadas

Formato de la ruta (JSON): ver app/rutas/plantilla.json
"""
import argparse
import glob
import json
import os
import sys
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np

APP = Path(__file__).resolve().parent
RAIZ = APP.parent
sys.path.insert(0, str(APP))

from gfs_forecast import LATS as GFS_LATS, LONS as GFS_LONS, get_gfs_forecast  # noqa: E402

LAPSE = 0.0065            # K por metro (descenso de temperatura con la altura)
NIVELES = ["BAJO", "MODERADO", "ALTO", "EXTREMO"]


# ---------------------------------------------------------------------------
# 1. Modelo: pronóstico GFS -> mapas de 3 km
# ---------------------------------------------------------------------------
def pronostico_3km(static, horas=48, desde=None, hasta=None, pesos=None, device="cpu"):
    """Devuelve (Y, X, times): Y (N,70,35,4) del modelo; X (N,17,13,4) el GFS crudo; times UTC 'YYYYMMDDHH'."""
    from predictor import Predictor

    pred = Predictor(static, pesos=pesos, device=device)
    if pred.tipo == "relleno":
        print("AVISO: no hay pesos en models/ -> se usa el MODELO DE RELLENO (solo para desarrollo).")
    if desde:
        X, times = get_gfs_forecast(start_date=desde, end_date=hasta or desde)
    else:
        pasadas = pred.historia
        X, times = get_gfs_forecast(forecast_hours=horas, past_hours=pasadas,
                                    cache_path=str(APP / f"gfs_cache_p{pasadas}.npz"))
    Y = pred.predecir(X, times)
    if not desde:                                        # las horas previas solo alimentan los lags del modelo
        r = min(pred.historia, len(times) - 1)
        Y, X, times = Y[r:], X[r:], times[r:]
    return Y, X, times


# ---------------------------------------------------------------------------
# 2. Muestreo en los puntos de la ruta
# ---------------------------------------------------------------------------
def _bilineal(campo, lats, lons, lat, lon):
    """campo (..., nlat, nlon, C) con lats crecientes; devuelve (..., C) en (lat, lon)."""
    fi = float(np.interp(lat, lats, np.arange(len(lats))))
    fj = float(np.interp(lon, lons, np.arange(len(lons))))
    i0 = int(np.clip(np.floor(fi), 0, len(lats) - 2)); j0 = int(np.clip(np.floor(fj), 0, len(lons) - 2))
    di, dj = fi - i0, fj - j0
    a = campo[..., i0, j0, :]; b = campo[..., i0, j0 + 1, :]
    c = campo[..., i0 + 1, j0, :]; d = campo[..., i0 + 1, j0 + 1, :]
    return (a * (1 - dj) + b * dj) * (1 - di) + (c * (1 - dj) + d * dj) * di


def validar_ruta(ruta):
    """Falla con un mensaje claro si falta algún dato de la ruta."""
    pts = ruta.get("puntos", [])
    if len(pts) < 2:
        raise SystemExit("La ruta necesita al menos 2 puntos.")
    for p in pts:
        if p.get("lat") is None or p.get("lon") is None:
            raise SystemExit(f"Completa lat y lon del punto '{p.get('nombre', '?')}' en el JSON de la ruta.")
        if p.get("altitud_m") is None:
            p.pop("altitud_m", None)               # null = usar la altura del relieve


def dentro_del_dominio(lat, lon, static):
    return (static["wrf_lats"].min() <= lat <= static["wrf_lats"].max()
            and static["wrf_lons"].min() <= lon <= static["wrf_lons"].max())


def muestrear_ruta(ruta, Y, X, static):
    """Para cada punto: serie horaria del modelo (corregida por altura) y la del GFS crudo."""
    wl, wo = static["wrf_lats"], static["wrf_lons"]
    dem = static["dem"][..., None]
    out = []
    for p in ruta["puntos"]:
        lat, lon = p["lat"], p["lon"]
        if not dentro_del_dominio(lat, lon, static):
            raise SystemExit(f"El punto '{p['nombre']}' ({lat}, {lon}) está fuera del dominio del modelo "
                             f"(lat {wl.min():.2f} a {wl.max():.2f}, lon {wo.min():.2f} a {wo.max():.2f}).")
        m = _bilineal(Y.transpose(1, 2, 0, 3).reshape(70, 35, -1), wl, wo, lat, lon)
        m = m.reshape(Y.shape[0], 4)                                          # (N, 4) RH, T, U, V
        alt_pix = float(_bilineal(dem, wl, wo, lat, lon)[0])
        alt = float(p.get("altitud_m", alt_pix))
        T = m[:, 1] - LAPSE * (alt - alt_pix)                                  # corrección por altura del punto
        g = _bilineal(X[:, ::-1].transpose(1, 2, 0, 3).reshape(17, 13, -1), GFS_LATS[::-1], GFS_LONS, lat, lon)
        g = g.reshape(X.shape[0], 4)
        Tg = g[:, 1]
        out.append(dict(nombre=p["nombre"], lat=lat, lon=lon, altitud=alt, alt_pixel=alt_pix,
                        eta_h=float(p.get("horas_desde_salida", 0)),
                        RH=m[:, 0], T=T - 273.15, viento=np.hypot(m[:, 2], m[:, 3]),
                        T_gfs=Tg - 273.15, viento_gfs=np.hypot(g[:, 2], g[:, 3]), RH_gfs=g[:, 0]))
    return out


# ---------------------------------------------------------------------------
# 3. Riesgo
# ---------------------------------------------------------------------------
def sensacion_termica(T_c, v_ms):
    """Sensación térmica (índice de enfriamiento por viento, fórmula JAG/TI). T en °C, viento en m/s."""
    v = np.maximum(v_ms * 3.6, 4.8)                                           # km/h
    wc = 13.12 + 0.6215 * T_c - 11.37 * v ** 0.16 + 0.3965 * T_c * v ** 0.16
    return np.where(T_c <= 10, wc, T_c)


def nivel(st, viento, rh):
    n_frio = np.select([st < -25, st < -15, st < -5], [3, 2, 1], 0)
    n_vien = np.select([viento >= 17, viento >= 12, viento >= 8], [3, 2, 1], 0)
    n_hum = np.where(rh >= 95, 1, 0)                                          # nube/niebla/nieve probable
    return np.maximum.reduce([n_frio, n_vien, n_hum])


def evaluar(ruta, puntos, times, salida_entre=(3, 10)):
    """Prueba cada hora de salida y mide el riesgo en cada punto a la hora en que se llega a él."""
    lima = [datetime.strptime(t, "%Y%m%d%H") - timedelta(hours=5) for t in times]
    N = len(times)
    h1, h2 = salida_entre
    # Si h1 > h2 el rango cruza la medianoche (p. ej. 22 a 4: salida alpina de madrugada)
    en_rango = (lambda h: h1 <= h <= h2) if h1 <= h2 else (lambda h: h >= h1 or h <= h2)
    resultados = []
    for s in range(N):
        if not en_rango(lima[s].hour):
            continue
        filas, ok = [], True
        for p in puntos:
            k = s + int(round(p["eta_h"]))
            if k >= N:
                ok = False; break
            st = float(sensacion_termica(p["T"][k], p["viento"][k]))
            filas.append(dict(punto=p["nombre"], hora=lima[k], T=float(p["T"][k]), st=st,
                              viento=float(p["viento"][k]), rh=float(p["RH"][k]),
                              T_gfs=float(p["T_gfs"][k]), nivel=int(nivel(st, p["viento"][k], p["RH"][k]))))
        if not ok:
            continue
        resultados.append(dict(salida=lima[s], idx=s, filas=filas,
                               nivel=max(f["nivel"] for f in filas),
                               carga=sum(f["nivel"] for f in filas)))
    resultados.sort(key=lambda r: (r["nivel"], r["carga"], r["salida"]))
    return resultados, lima


# ---------------------------------------------------------------------------
# 4. Salidas: texto y gráfico
# ---------------------------------------------------------------------------
DIAS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]


def _fh(d): return f"{DIAS[d.weekday()]} {d.strftime('%d/%m %H:00')}"


def informe(ruta, resultados):
    L = [f"VENTANA SEGURA · {ruta['nombre']}", "Horas en hora de Lima. Pronóstico a 3 km con IA sobre GFS. Orientativo.", ""]
    if not resultados:
        return "\n".join(L + ["No hay horas de salida evaluables con el pronóstico disponible."])
    mejor = resultados[0]
    L.append(f"Mejor salida: {_fh(mejor['salida'])} · riesgo máximo {NIVELES[mejor['nivel']]}")
    for f in mejor["filas"]:
        extra = ""
        if abs(f["T"] - f["T_gfs"]) >= 2:
            extra = f"  ← el GFS (27 km) daría {f['T_gfs']:.0f} °C: {abs(f['T'] - f['T_gfs']):.0f} °C de diferencia"
        L.append(f"  {f['punto']:<22} {_fh(f['hora'])}  {f['T']:>5.1f} °C · sensación {f['st']:>5.1f} °C · "
                 f"viento {f['viento']:>4.1f} m/s · HR {f['rh']:>3.0f}% · {NIVELES[f['nivel']]}{extra}")
    peor = resultados[-1]
    L += ["", "Otras salidas (de mejor a peor):"]
    for r in resultados[1:6]:
        L.append(f"  {_fh(r['salida'])} · {NIVELES[r['nivel']]} (carga {r['carga']})")
    if peor["nivel"] > mejor["nivel"]:
        L.append(f"Evitar: {_fh(peor['salida'])} · riesgo máximo {NIVELES[peor['nivel']]}")
    if mejor["nivel"] >= 2:
        L += ["", "AVISO: aun la mejor salida tiene riesgo ALTO o mayor. Considera postergar."]
    L += ["", "No reemplaza el pronóstico oficial del SENAMHI ni el criterio del guía."]
    return "\n".join(L)


def grafico(ruta, puntos, times, lima, resultados, ruta_png):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    n = len(lima); x = np.arange(n)
    fig, ax = plt.subplots(3, 1, figsize=(11, 9), sharex=True, constrained_layout=True)
    for p in puntos:
        st = sensacion_termica(p["T"], p["viento"])
        ax[0].plot(x, st, label=f"{p['nombre']} ({p['altitud']:.0f} m)")
        ax[1].plot(x, p["viento"])
    ax[0].set_ylabel("Sensación térmica (°C)"); ax[0].legend(fontsize=8, ncol=2); ax[0].grid(alpha=.3)
    ax[0].axhline(-15, color="r", ls="--", lw=.8); ax[1].axhline(12, color="r", ls="--", lw=.8)
    ax[1].set_ylabel("Viento (m/s)"); ax[1].grid(alpha=.3)
    M = np.zeros((len(puntos), n))
    for i, p in enumerate(puntos):
        M[i] = nivel(sensacion_termica(p["T"], p["viento"]), p["viento"], p["RH"])
    ax[2].imshow(M, aspect="auto", cmap="RdYlGn_r", vmin=0, vmax=3, origin="lower",
                 extent=[-.5, n - .5, 0, len(puntos)], interpolation="nearest")
    ax[2].set_yticks(np.arange(len(puntos)) + .5); ax[2].set_yticklabels([p["nombre"] for p in puntos], fontsize=8)
    ax[2].set_title("Riesgo en cada punto si estuvieras ahí a esa hora (verde = bajo, rojo = alto)", fontsize=9)
    paso = max(1, n // 12)
    ax[2].set_xticks(range(0, n, paso)); ax[2].set_xticklabels([_fh(lima[i]) for i in range(0, n, paso)], rotation=30, ha="right", fontsize=8)
    ax[2].set_xlim(-.5, n - .5)
    if resultados:
        s = resultados[0]["idx"]; fin = min(s + max(int(round(p["eta_h"])) for p in puntos), n - 1)
        for a in ax:
            a.axvspan(s, fin, color="green", alpha=.15)
    fig.suptitle(f"Ventana Segura · {ruta['nombre']} (franja verde = mejor salida)")
    fig.savefig(ruta_png, dpi=130); plt.close(fig)


# ---------------------------------------------------------------------------
# 5. Ruta de demostración (desde el relieve) y CLI
# ---------------------------------------------------------------------------
def ruta_demo(static):
    """Sube del punto más bajo cercano hasta el punto más alto del dominio, en 4 tramos."""
    dem, wl, wo = static["dem"], static["wrf_lats"], static["wrf_lons"]
    ci, cj = np.unravel_index(dem.argmax(), dem.shape)
    ys, xs = np.mgrid[0:dem.shape[0], 0:dem.shape[1]]
    cerca = (np.hypot(ys - ci, xs - cj) <= 6)
    bi, bj = np.unravel_index(np.where(cerca, dem, np.inf).argmin(), dem.shape)
    nombres = ["Inicio (valle)", "Campamento", "Collado", "Cumbre"]
    horas = [0, 3, 6, 8]
    pts = []
    for k, (n, h) in enumerate(zip(nombres, horas)):
        f = k / 3
        i, j = bi + (ci - bi) * f, bj + (cj - bj) * f
        pts.append(dict(nombre=n, lat=float(np.interp(i, np.arange(len(wl)), wl)),
                        lon=float(np.interp(j, np.arange(len(wo)), wo)), horas_desde_salida=h))
    return dict(nombre="Ruta de demostración (generada del relieve)", puntos=pts)


def main():
    ap = argparse.ArgumentParser(description="Ventana Segura: la mejor hora de salida para tu ruta de montaña")
    ap.add_argument("--ruta", help="JSON con la ruta (ver app/rutas/plantilla.json)")
    ap.add_argument("--demo", action="store_true", help="usa una ruta de ejemplo generada del relieve")
    ap.add_argument("--static", default=str(RAIZ / "data" / "static.npz"))
    ap.add_argument("--horas", type=int, default=48)
    ap.add_argument("--desde"); ap.add_argument("--hasta")
    ap.add_argument("--salida-entre", nargs=2, type=int, default=[3, 10], metavar=("H1", "H2"),
                    help="rango de horas locales de salida a evaluar (por defecto 3 a 10)")
    ap.add_argument("--pesos", nargs="*", help="archivos .pt (por defecto models/modelo_s*.pt)")
    ap.add_argument("--salida", default=str(APP / "salidas"))
    a = ap.parse_args()

    if not os.path.exists(a.static):
        raise SystemExit(f"No encuentro {a.static}. Baja la data de Kaggle a data/ (ver README).")
    static = dict(np.load(a.static))
    if a.demo:
        ruta = ruta_demo(static)
    elif a.ruta:
        ruta = json.load(open(a.ruta, encoding="utf-8"))
        validar_ruta(ruta)
    else:
        raise SystemExit("Indica --ruta mi_ruta.json o prueba con --demo")

    Y, X, times = pronostico_3km(static, a.horas, a.desde, a.hasta, a.pesos)
    puntos = muestrear_ruta(ruta, Y, X, static)
    resultados, lima = evaluar(ruta, puntos, times, tuple(a.salida_entre))
    texto = informe(ruta, resultados)
    os.makedirs(a.salida, exist_ok=True)
    png = os.path.join(a.salida, "ventana_segura.png")
    grafico(ruta, puntos, times, lima, resultados, png)
    with open(os.path.join(a.salida, "ventana_segura.txt"), "w", encoding="utf-8") as f:
        f.write(texto)
    print(texto); print("\nGráfico:", png)


if __name__ == "__main__":
    main()
