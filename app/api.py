"""
NAVI · API (backend)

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
    GET  /api/mapa      mapas de 3 km hora por hora (temperatura, viento, humedad) y alertas por zona de altitud
    POST /api/asistente responde una pregunta sobre el resultado que el usuario está viendo (Gemini)
    POST /api/comparar  ECMWF e ICON (Open-Meteo) en los puntos de una ruta, para la sección Confianza.
                        Solo compara: no cambia el modelo ni sus predicciones.

Variables de entorno
    VS_DEMO_GFS=1   usa el GFS de test.npz en vez de Open-Meteo. SOLO para desarrollar sin internet
                    o sin gastar el límite de la API. La respuesta lo marca en "fuente_gfs".
    GEMINI_API_KEY  clave de Google AI Studio para el asistente (opcional; sin ella el chat avisa que falta).
                    También se lee del archivo .env en la raíz del repo (no se sube: está en .gitignore).
"""
import base64
import os
import sys
import time
from datetime import datetime, timedelta, timezone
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
import comparar as cmp                                    # noqa: E402
import ruta_segura as rs                                  # noqa: E402
from gfs_forecast import get_gfs_forecast                 # noqa: E402
from predictor import Predictor                           # noqa: E402

STATIC = dict(np.load(os.environ.get("VS_STATIC", RAIZ / "data" / "static.npz")))
PRED = Predictor(STATIC)
DEMO = os.environ.get("VS_DEMO_GFS") == "1"
_CACHE = {}                                               # pronóstico 3 km ya calculado, por clave
CACHE_S = 3600

app = FastAPI(title="NAVI API", version="0.1")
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
        n = horas + PRED.historia
        return te["X"][:n].astype(np.float32), te["times"][:n].astype(str), "demo: test.npz (jul 2024), solo desarrollo"
    if desde:
        X, t = get_gfs_forecast(start_date=desde, end_date=hasta or desde)
        return X, t, f"GFS Open-Meteo histórico {desde}"
    pasadas = PRED.historia                              # horas previas de GFS que piden los lags del modelo
    X, t = get_gfs_forecast(forecast_hours=horas, past_hours=pasadas,
                            cache_path=str(APP / f"gfs_cache_p{pasadas}.npz"))
    return X, t, "GFS Open-Meteo (pronóstico actual)"


def pronostico(horas, desde=None, hasta=None):
    clave = (horas, desde, hasta, DEMO)
    hit = _CACHE.get(clave)
    if hit and time.time() - hit["t"] < CACHE_S:
        return hit["Y"], hit["X"], hit["times"], hit["fuente"]
    X, times, fuente = _gfs(horas, desde, hasta)
    Y = PRED.predecir(X, times)
    r = 0 if desde else min(PRED.historia, len(times) - 1)   # las horas previas solo alimentan los lags del modelo
    Y, X, times = Y[r:], X[r:], times[r:]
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
        whatsapp = (f"NAVI · {ruta.nombre}\nMejor salida: {rs._fh(mejor['salida'])} "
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


# ---------------------------------------------------------------------------
# Mapa de 3 km y alertas por zona (solo lectura: reusa el pronóstico en caché de /api/ventana)
# ---------------------------------------------------------------------------
ZONAS = [  # bandas de altitud del relieve de 3 km
    ("Zonas bajas", "menos de 2 500 m", 0, 2500),
    ("Valles", "2 500 a 3 500 m, como Huaraz", 2500, 3500),
    ("Quebradas y punas", "3 500 a 4 500 m: quebradas, lagunas y campamentos base", 3500, 4500),
    ("Alta montaña", "más de 4 500 m: nevados y campamentos altos", 4500, None),
]


def _campos(Y):
    """Y (horas, 70, 35, [RH, T, U, V]) -> temperatura °C, viento m/s, humedad %."""
    return Y[..., 1] - 273.15, np.hypot(Y[..., 2], Y[..., 3]), np.clip(Y[..., 0], 0, 100)


def _hora_lima(times):
    return [datetime.strptime(t, "%Y%m%d%H") - timedelta(hours=5) for t in times]


def _periodos(activo, lima):
    """Tramos seguidos de horas con la alerta activa."""
    out, i = [], 0
    while i < len(activo):
        if activo[i]:
            j = i
            while j + 1 < len(activo) and activo[j + 1]:
                j += 1
            out.append({"desde": rs._fh(lima[i]), "hasta": rs._fh(lima[j]), "horas": j - i + 1})
            i = j + 1
        else:
            i += 1
    return out


def resumen_zonas(Y, times):
    """Por zona de altitud y hora: lo peor que da el modelo, y las alertas con los umbrales de ruta_segura.nivel."""
    lima = _hora_lima(times)
    T, V, RH = _campos(Y)
    ST = rs.sensacion_termica(T, V)
    dem = STATIC["dem"]
    zonas = []
    for nombre, detalle, a, b in ZONAS:
        m = (dem >= a) & (dem < (b if b is not None else np.inf))
        if not m.any():
            continue
        tmin, stmin, vmax, rhmax = T[:, m].min(1), ST[:, m].min(1), V[:, m].max(1), RH[:, m].max(1)
        alertas = []
        for tipo, titulo, criterio, activo, peor, unidad in [
            ("helada", "Helada", "temperatura bajo 0 °C", tmin < 0, tmin.min(), "°C"),
            ("viento", "Viento fuerte", "viento desde 43 km/h", vmax >= 12, vmax.max() * 3.6, "km/h"),
            ("frio", "Frío intenso", "sensación térmica bajo -15 °C", stmin < -15, stmin.min(), "°C"),
        ]:
            if activo.any():
                alertas.append({"tipo": tipo, "titulo": titulo, "criterio": criterio, "peor": round(float(peor), 1),
                                "unidad": unidad, "periodos": _periodos(activo, lima)})
        zonas.append({
            "nombre": nombre, "detalle": detalle, "desde_m": a, "hasta_m": b, "alertas": alertas,
            "temp_min_c": np.round(tmin, 1).tolist(), "sensacion_min_c": np.round(stmin, 1).tolist(),
            "viento_max_kmh": np.round(vmax * 3.6).astype(int).tolist(), "humedad_max_pct": np.round(rhmax).astype(int).tolist(),
        })
    return {"horas_texto": [rs._fh(d) for d in lima], "zonas": zonas}


def _b64(a, dtype):
    return base64.b64encode(np.ascontiguousarray(a, dtype=dtype).tobytes()).decode("ascii")


@app.get("/api/mapa")
def mapa():
    """Mapas de 3 km del modelo para las próximas 48 h y alertas por zona. Mismo pronóstico (y caché) que /api/ventana."""
    try:
        Y, X, times, fuente = pronostico(48)
    except Exception as e:                               # p. ej. Open-Meteo caído o sin internet
        raise HTTPException(status_code=503, detail=f"No se pudo obtener el pronóstico: {e}")
    T, V, RH = _campos(Y)
    lima = _hora_lima(times)
    hit = _CACHE.get((48, None, None, DEMO))
    actualizado = datetime.fromtimestamp(hit["t"], timezone.utc) if hit else datetime.now(timezone.utc)
    return {
        "fuente_gfs": fuente, "demo": DEMO, "modelo": PRED.tipo, "modelo_descripcion": PRED.describir(),
        "actualizado_utc": actualizado.isoformat(timespec="seconds"),
        "horas": [d.isoformat() for d in lima], "horas_texto": [rs._fh(d) for d in lima],
        "filas": int(Y.shape[1]), "columnas": int(Y.shape[2]),
        # [hora][fila sur -> norte][columna oeste -> este], little-endian, en base64
        "temp_c_x10": _b64(np.round(T * 10), "<i2"),
        "viento_kmh": _b64(np.clip(np.round(V * 3.6), 0, 255), "u1"),
        "humedad_pct": _b64(np.round(RH), "u1"),
        **resumen_zonas(Y, times),
    }


class MensajeChat(BaseModel):
    rol: Literal["usuario", "asistente"]
    texto: str = Field(..., max_length=4000)


class FilaComparacion(BaseModel):
    punto: str = Field(..., max_length=80)
    llegada: str = Field(..., max_length=40)
    nuestra_ia: str = Field(..., max_length=40)
    ecmwf: str = Field("s/d", max_length=40)
    icon: str = Field("s/d", max_length=40)
    confianza: str = Field(..., max_length=20)


class Comparacion(BaseModel):
    veredicto: str = Field(..., max_length=200)
    filas: List[FilaComparacion] = Field(..., max_length=12)


class Pregunta(BaseModel):
    pregunta: str = Field(..., min_length=1, max_length=1000)
    historial: List[MensajeChat] = Field([], max_length=20, description="turnos anteriores de esta conversación")
    resultado: dict = Field(..., description="la respuesta de /api/ventana que el usuario está viendo ({} si aún no calculó su ruta)")
    comparacion: Optional[Comparacion] = Field(None, description="tabla de la sección Confianza (nuestra IA vs ECMWF e ICON), si la vio")


@app.post("/api/asistente")
def asistente(p: Pregunta):
    if not asis.disponible():
        raise HTTPException(status_code=503, detail="El asistente no está configurado (falta GEMINI_API_KEY).")
    zonas = None
    hit = _CACHE.get((48, None, None, DEMO))              # pronóstico por zonas, si ya está calculado (lo pide el mapa)
    if hit and time.time() - hit["t"] < CACHE_S:
        zonas = resumen_zonas(hit["Y"], hit["times"])
    ahora = rs._fh(datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(hours=5))
    try:
        texto = asis.responder(p.pregunta.strip(), [m.model_dump() for m in p.historial], p.resultado,
                               zonas=zonas, ahora=ahora,
                               comparacion=p.comparacion.model_dump() if p.comparacion else None)
    except asis.ErrorAsistente as e:
        raise HTTPException(status_code=502, detail=str(e))
    return {"respuesta": texto}


class PuntoComparar(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)
    altitud_m: Optional[float] = Field(None, ge=-500, le=9000)


class PedidoComparar(BaseModel):
    puntos: List[PuntoComparar] = Field(..., min_length=1, max_length=12)
    desde: Optional[str] = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$", description="primer día (hora de Lima)")
    hasta: Optional[str] = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")


@app.post("/api/comparar")
def comparar(p: PedidoComparar):
    """Series horarias de ECMWF e ICON en cada punto (temperatura °C, viento km/h, humedad %). Caché de 1 h."""
    try:
        return cmp.comparar([x.model_dump() for x in p.puntos], p.desde, p.hasta)
    except cmp.ErrorComparacion as e:
        raise HTTPException(status_code=503, detail=f"Comparación no disponible ahora. {e}")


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
        return {"mensaje": "API de NAVI. Falta el build del front: cd frontend && npm install && "
                           "npm run build. Documentación de la API en /docs"}
