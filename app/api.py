"""
Ventana Segura · API (backend)

    uvicorn api:app --app-dir app --reload          # desde la raíz del repo
    -> http://localhost:8000          (web: build de React ya compilado en app/web/)
    -> http://localhost:8000/docs     (documentación interactiva de la API)

El front se escribe en frontend/ (React + Vite + TypeScript) y `npm run build` lo compila
en app/web/. Esa carpeta se sube al repo, así que para USAR la app no hace falta Node:
solo Python y este backend.

Endpoints
    GET  /api/salud     estado y qué modelo está cargado ("modelo" o "relleno")
    GET  /api/dominio   límites de la zona, relieve 70x35 y su grilla (para el mapa del front)
    POST /api/ventana   recibe una ruta y devuelve la mejor hora de salida (ver docs/ejemplo_*.json)
    POST /api/asistente responde una pregunta sobre el resultado que el usuario está viendo (Gemini)

Variables de entorno
    VS_DEMO_GFS=1   usa el GFS de test.npz en vez de Open-Meteo. SOLO para desarrollar sin internet
                    o sin gastar el límite de la API. La respuesta lo marca en "fuente_gfs".
    GEMINI_API_KEY  clave de Google AI Studio para el asistente (opcional; sin ella la web lo oculta).
                    También se lee del archivo .env en la raíz del repo (no se sube: está en .gitignore).
"""
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated, List, Literal, Optional

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

APP = Path(__file__).resolve().parent
RAIZ = APP.parent
sys.path.insert(0, str(APP))


def _cargar_env(ruta):
    """Lee CLAVE=valor de .env sin pisar variables ya definidas (las claves NUNCA van en el código)."""
    if ruta.exists():
        for linea in ruta.read_text(encoding="utf-8-sig").splitlines():
            linea = linea.strip()
            if linea and not linea.startswith("#") and "=" in linea:
                k, v = linea.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_cargar_env(RAIZ / ".env")

import asistente as asis                                  # noqa: E402
import ruta_segura as rs                                  # noqa: E402
from gfs_forecast import get_gfs_forecast, make_windows   # noqa: E402
from predictor import Predictor                           # noqa: E402

STATIC = dict(np.load(os.environ.get("VS_STATIC", RAIZ / "data" / "static.npz")))
PRED = Predictor(STATIC)
DEMO = os.environ.get("VS_DEMO_GFS") == "1"
_CACHE = {}                                               # pronóstico 3 km ya calculado, por clave
CACHE_S = 3600

app = FastAPI(title="Ventana Segura API", version="0.1")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


# ---------------------------------------------------------------------------
# Esquemas
# ---------------------------------------------------------------------------
class Punto(BaseModel):
    nombre: str
    lat: float
    lon: float
    altitud_m: Optional[float] = Field(None, description="altitud real del punto; si falta se usa el relieve de 3 km")
    horas_desde_salida: float = Field(0, ge=0, le=72)


class Ruta(BaseModel):
    nombre: str = "Mi ruta"
    puntos: List[Punto] = Field(..., min_length=2, max_length=12)
    salida_entre: List[Annotated[int, Field(ge=0, le=23)]] = Field(
        [3, 10], min_length=2, max_length=2,
        description="horas locales de salida a evaluar; si la primera es mayor (p. ej. [22, 4]) cruza la medianoche")
    horas: int = Field(48, ge=12, le=120, description="horizonte del pronóstico")
    desde: Optional[str] = Field(None, description="YYYY-MM-DD, fecha pasada (opcional)")
    hasta: Optional[str] = None


# ---------------------------------------------------------------------------
# Pronóstico (con caché)
# ---------------------------------------------------------------------------
def _gfs(horas, desde, hasta):
    if DEMO:
        te = np.load(RAIZ / "data" / "test.npz")
        n = horas + PRED.historia - 1
        return te["X"][:n].astype(np.float32), te["times"][:n].astype(str), "demo: test.npz (jul 2024), solo desarrollo"
    if desde:
        X, t = get_gfs_forecast(start_date=desde, end_date=hasta or desde)
        return X, t, f"GFS Open-Meteo histórico {desde}"
    pasadas = PRED.historia - 1                          # horas previas que pide la ventana del modelo
    X, t = get_gfs_forecast(forecast_hours=horas, past_hours=pasadas,
                            cache_path=str(APP / f"gfs_cache_p{pasadas}.npz"))
    return X, t, "GFS Open-Meteo (pronóstico actual)"


def pronostico(horas, desde=None, hasta=None):
    clave = (horas, desde, hasta, DEMO)
    hit = _CACHE.get(clave)
    if hit and time.time() - hit["t"] < CACHE_S:
        return hit["Y"], hit["X"], hit["times"], hit["fuente"]
    X, times, fuente = _gfs(horas, desde, hasta)
    Xw, times = make_windows(X, times, k=PRED.historia)
    Y = PRED(Xw, np.array([int(t[-2:]) for t in times]))
    _CACHE[clave] = dict(t=time.time(), Y=Y, X=X, times=times, fuente=fuente)
    return Y, X, times, fuente


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/salud")
def salud():
    return {"ok": True, "modelo": PRED.tipo, "descripcion": PRED.describir(), "demo_gfs": DEMO,
            "asistente": asis.disponible()}


@app.get("/api/dominio")
def dominio():
    wl, wo, dem = STATIC["wrf_lats"], STATIC["wrf_lons"], STATIC["dem"]
    i, j = np.unravel_index(dem.argmax(), dem.shape)
    return {
        "lat_min": float(wl.min()), "lat_max": float(wl.max()),
        "lon_min": float(wo.min()), "lon_max": float(wo.max()),
        "centro": [float(wl.mean()), float(wo.mean())],
        "lats": wl.round(4).tolist(), "lons": wo.round(4).tolist(),
        "dem": dem.round(0).astype(int).tolist(),            # 70 filas (sur -> norte) x 35 columnas
        "punto_mas_alto": {"lat": float(wl[i]), "lon": float(wo[j]), "altitud_m": float(dem[i, j])},
    }


def _f(x, n=1):
    return None if x is None or not np.isfinite(x) else round(float(x), n)


@app.post("/api/ventana")
def ventana(ruta: Ruta):
    r = ruta.model_dump()
    for p in r["puntos"]:
        if p.get("altitud_m") is None:
            p.pop("altitud_m", None)
    try:
        Y, X, times, fuente = pronostico(ruta.horas, ruta.desde, ruta.hasta)
        puntos = rs.muestrear_ruta(r, Y, X, STATIC)
    except SystemExit as e:                              # errores de validación de ruta_segura
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:                               # p. ej. Open-Meteo caído o sin internet
        raise HTTPException(status_code=503, detail=f"No se pudo obtener el pronóstico: {e}")

    resultados, lima = rs.evaluar(r, puntos, times, tuple(ruta.salida_entre))

    def salida(res):
        return {
            "salida": res["salida"].isoformat(), "salida_texto": rs._fh(res["salida"]),
            "nivel": rs.NIVELES[res["nivel"]], "nivel_num": res["nivel"], "carga": res["carga"],
            "puntos": [{
                "nombre": f["punto"], "llegada": f["hora"].isoformat(), "llegada_texto": rs._fh(f["hora"]),
                "temp_c": _f(f["T"]), "sensacion_c": _f(f["st"]), "viento_ms": _f(f["viento"]),
                "humedad_pct": _f(f["rh"], 0), "temp_gfs_c": _f(f["T_gfs"]),
                "diferencia_vs_gfs_c": _f(f["T"] - f["T_gfs"]), "nivel": rs.NIVELES[f["nivel"]],
            } for f in res["filas"]],
        }

    series = []
    for p in puntos:
        st = rs.sensacion_termica(p["T"], p["viento"])
        series.append({
            "nombre": p["nombre"], "lat": p["lat"], "lon": p["lon"],
            "altitud_m": _f(p["altitud"], 0), "altitud_relieve_3km_m": _f(p["alt_pixel"], 0),
            "temp_c": np.round(p["T"], 1).tolist(), "sensacion_c": np.round(st, 1).tolist(),
            "viento_ms": np.round(p["viento"], 1).tolist(), "humedad_pct": np.round(p["RH"], 0).tolist(),
            "temp_gfs_c": np.round(p["T_gfs"], 1).tolist(),
            "nivel_num": rs.nivel(st, p["viento"], p["RH"]).astype(int).tolist(),
        })

    texto = rs.informe(r, resultados)
    mejor = resultados[0] if resultados else None
    whatsapp = None
    if mejor:
        whatsapp = (f"Ventana Segura · {ruta.nombre}\nMejor salida: {rs._fh(mejor['salida'])} "
                    f"(riesgo {rs.NIVELES[mejor['nivel']]})\n" +
                    "\n".join(f"- {f['punto']} {f['hora'].strftime('%H:00')}: {f['T']:.0f}°C, "
                              f"sensación {f['st']:.0f}°C, viento {f['viento'] * 3.6:.0f} km/h"
                              for f in mejor["filas"]) +
                    "\nOrientativo, no reemplaza al SENAMHI.")
    return {
        "ruta": ruta.nombre,
        "modelo": PRED.tipo, "modelo_descripcion": PRED.describir(), "fuente_gfs": fuente,
        "generado_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "zona_horaria": "America/Lima",
        "mejor": salida(mejor) if mejor else None,
        "alternativas": [salida(x) for x in resultados[1:6]],
        "evitar": salida(resultados[-1]) if len(resultados) > 1 and resultados[-1]["nivel"] > resultados[0]["nivel"] else None,
        "series": {"horas": [d.isoformat() for d in lima], "horas_texto": [rs._fh(d) for d in lima], "puntos": series},
        "niveles": rs.NIVELES,
        "texto": texto, "texto_whatsapp": whatsapp,
        "aviso": "Información orientativa. No reemplaza el pronóstico oficial del SENAMHI ni el criterio de un guía.",
    }


class MensajeChat(BaseModel):
    rol: Literal["usuario", "asistente"]
    texto: str = Field(..., max_length=4000)


class Pregunta(BaseModel):
    pregunta: str = Field(..., min_length=1, max_length=1000)
    historial: List[MensajeChat] = Field([], max_length=20, description="turnos anteriores de esta conversación")
    resultado: dict = Field(..., description="la respuesta de /api/ventana que el usuario está viendo")


@app.post("/api/asistente")
def asistente(p: Pregunta):
    if not asis.disponible():
        raise HTTPException(status_code=503, detail="El asistente no está configurado (falta GEMINI_API_KEY).")
    try:
        texto = asis.responder(p.pregunta.strip(), [m.model_dump() for m in p.historial], p.resultado)
    except asis.ErrorAsistente as e:
        raise HTTPException(status_code=502, detail=str(e))
    return {"respuesta": texto}


# ---------------------------------------------------------------------------
# Web: build de React (frontend/ -> npm run build -> app/web/)
# Se monta AL FINAL para que /api/* y /docs tengan prioridad.
# ---------------------------------------------------------------------------
WEB = Path(os.environ.get("VS_WEB", APP / "web"))

if (WEB / "index.html").exists():
    app.mount("/", StaticFiles(directory=WEB, html=True), name="web")
else:
    @app.get("/", include_in_schema=False)
    def inicio():
        return {"mensaje": "API de Ventana Segura. Falta el build del front: cd frontend && npm install && "
                           "npm run build. Documentación de la API en /docs"}
