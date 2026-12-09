"""
Comparación con otros modelos globales (ECMWF e ICON vía Open-Meteo) en los puntos de una ruta.

Solo COMPARA: no toca el modelo ni sus predicciones. El front usa estas series para decir cuánta
confianza hay en el pronóstico de 3 km (si los modelos coinciden o no a la hora de llegada).

Open-Meteo corrige la temperatura de cada modelo a la altitud que se le pasa (`elevation`), así que
se compara a la misma altura que usa nuestro modelo en cada punto.
"""
import time
from datetime import date, datetime, timedelta, timezone

import requests

API = "https://api.open-meteo.com/v1/forecast"
API_HIST = "https://historical-forecast-api.open-meteo.com/v1/forecast"   # fechas pasadas (modo demo)
VARIABLES = {"temperature_2m": "temp_c", "wind_speed_10m": "viento_kmh", "relative_humidity_2m": "humedad_pct"}
MODELOS = [  # id de Open-Meteo, clave corta, nombre y resolución aproximada en los Andes
    ("ecmwf_ifs025", "ecmwf", "ECMWF", 25),
    ("icon_seamless", "icon", "ICON", 13),
]
CACHE_S = 3600
_CACHE = {}


class ErrorComparacion(Exception):
    pass


def _hoy_lima():
    return (datetime.now(timezone.utc) - timedelta(hours=5)).date()


def comparar(puntos, desde=None, hasta=None):
    """
    puntos: [{"lat", "lon", "altitud_m" (opcional)}]; desde/hasta: "YYYY-MM-DD" en hora de Lima (opcional).
    Devuelve {"modelos", "horas", "puntos": [{"temp_c": {clave: [...]}, "viento_kmh": {...}, "humedad_pct": {...}}]}.
    Guarda la respuesta 1 h en memoria para no gastar el límite de la API.
    """
    altitudes = [p.get("altitud_m") for p in puntos]
    con_altitud = all(a is not None for a in altitudes)
    clave = (tuple((round(p["lat"], 3), round(p["lon"], 3)) for p in puntos),
             tuple(round(a) for a in altitudes) if con_altitud else None, desde, hasta)
    hit = _CACHE.get(clave)
    if hit and time.time() - hit[0] < CACHE_S:
        return hit[1]

    params = {
        "latitude": ",".join(f"{p['lat']:.4f}" for p in puntos),
        "longitude": ",".join(f"{p['lon']:.4f}" for p in puntos),
        "hourly": ",".join(VARIABLES),
        "models": ",".join(m[0] for m in MODELOS),
        "timezone": "America/Lima",
    }
    if con_altitud:
        params["elevation"] = ",".join(f"{a:.0f}" for a in altitudes)
    url = API
    if desde:
        params.update(start_date=desde, end_date=hasta or desde)
        if date.fromisoformat(desde) < _hoy_lima() - timedelta(days=3):
            url = API_HIST
    else:
        params["forecast_days"] = 3

    datos = None
    for intento in range(2):  # a veces la primera respuesta tarda mucho: un reintento corto
        try:
            r = requests.get(url, params=params, timeout=(6, 25))
            r.raise_for_status()
            datos = r.json()
            break
        except (requests.Timeout, requests.ConnectionError) as e:
            if intento:
                raise ErrorComparacion("Open-Meteo tardó demasiado en responder.") from e
        except (requests.RequestException, ValueError) as e:
            raise ErrorComparacion(f"Open-Meteo no respondió bien ({e.__class__.__name__}).") from e
    datos = datos if isinstance(datos, list) else [datos]
    if len(datos) != len(puntos) or any("hourly" not in d for d in datos):
        raise ErrorComparacion("Open-Meteo devolvió una respuesta incompleta.")

    salida = {
        "fuente": "Open-Meteo: ECMWF IFS 0,25° e ICON",
        "modelos": [{"id": c, "nombre": n, "resolucion_km": km} for _, c, n, km in MODELOS],
        "horas": datos[0]["hourly"]["time"],
        "puntos": [{
            nuestra: {c: d["hourly"].get(f"{var}_{om}") for om, c, _, _ in MODELOS}
            for var, nuestra in VARIABLES.items()
        } for d in datos],
    }
    if len(_CACHE) > 64:
        _CACHE.clear()
    _CACHE[clave] = (time.time(), salida)
    return salida
