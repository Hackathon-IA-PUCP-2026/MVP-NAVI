"""
Pipeline de downscaling GFS (27 km) -> WRF (3 km) de Novatech: el MISMO módulo que corre en los notebooks
de Kaggle que generaron la submission (features, arquitecturas, normalización, guardado y carga de pesos).
El producto lo importa tal cual desde app/predictor.py, así los pesos de la app son los del envío.

Todo lo que usa este módulo sale de la data oficial (train/test/static). El DEM es el de static.npz.
"""
from __future__ import annotations

import copy
import json
import random
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import torch.nn.functional as F

VARS = ["RH", "T", "U", "V"]
PIPELINE_VERSION = "2.4"
DEFAULT_CFG = dict(arch="starter", target="ANOM", lags=[2, 1, 0], width=64,
                   epochs=25, bs=32, lr=2e-3, wd=1e-4, ema=0.0, metric_loss=False)


# ---------------------------------------------------------------------------
# Reproducibilidad
# ---------------------------------------------------------------------------
def set_seed(seed: int = 42) -> None:
    random.seed(seed); np.random.seed(seed); torch.manual_seed(seed); torch.cuda.manual_seed_all(seed)
    torch.backends.cudnn.deterministic = True
    torch.backends.cudnn.benchmark = False


# ---------------------------------------------------------------------------
# Tiempo y geometría
# ---------------------------------------------------------------------------
def to_datetime(times) -> pd.DatetimeIndex:
    return pd.to_datetime(np.asarray(times).astype(str), format="%Y%m%d%H")


def hour_utc(times) -> np.ndarray:
    return to_datetime(times).hour.values


def load_static(path) -> dict:
    st = np.load(path)
    s = {k: np.asarray(st[k]) for k in st.files}
    assert s["wrf_lats"][0] < s["wrf_lats"][-1], "WRF debe tener la fila 0 al sur"
    assert s["gfs_lats"][0] > s["gfs_lats"][-1], "GFS debe tener la fila 0 al norte"
    return s


def interp_to_wrf(X: np.ndarray, static: dict) -> np.ndarray:
    """Bilineal por coordenadas. X: (N,17,13,C), fila 0 = norte → (N,70,35,C), fila 0 = sur.
    Verificado: idéntico (±1e-4) a _interpolar_a_wrf del ejemplo oficial de producto."""
    glat, glon = static["gfs_lats"].astype(float), static["gfs_lons"].astype(float)
    wlat, wlon = static["wrf_lats"].astype(float), static["wrf_lons"].astype(float)
    order = np.argsort(glat); la = glat[order]; Xs = X[:, order]
    fi = np.interp(wlat, la, np.arange(len(la))); fj = np.interp(wlon, glon, np.arange(len(glon)))
    i0 = np.clip(np.floor(fi).astype(int), 0, len(la) - 2); di = (fi - i0)[None, :, None, None].astype(np.float32)
    j0 = np.clip(np.floor(fj).astype(int), 0, len(glon) - 2); dj = (fj - j0)[None, None, :, None].astype(np.float32)
    A, B = Xs[:, i0][:, :, j0], Xs[:, i0][:, :, j0 + 1]
    C, D = Xs[:, i0 + 1][:, :, j0], Xs[:, i0 + 1][:, :, j0 + 1]
    return ((A * (1 - dj) + B * dj) * (1 - di) + (C * (1 - dj) + D * dj) * di).astype(np.float32)


def lag_index(times, lags) -> np.ndarray:
    """(N, len(lags)) índices de las horas t-lag. Lags negativos = horas futuras (válido: test y Open-Meteo las traen).
    Si una hora no existe (hueco o borde), se usa la hora t."""
    T = to_datetime(times); pos = {k: i for i, k in enumerate(T)}
    return np.array([[pos.get(k - pd.Timedelta(hours=int(l)), i) for l in lags] for i, k in enumerate(T)])


def make_windows(X: np.ndarray, times, lags=(2, 1, 0)) -> np.ndarray:
    """(N, len(lags), 17, 13, 4)."""
    return X[lag_index(times, lags)].astype(np.float32)


def hourly_climatology(Y: np.ndarray, times) -> np.ndarray:
    """(24,70,35,4). Con todo train es exactamente la referencia de la métrica de Kaggle (verificado con la sample)."""
    h = hour_utc(times)
    return np.stack([Y[h == k].mean(0) for k in range(24)]).astype(np.float32)


# ---------------------------------------------------------------------------
# Features de terreno (solo del DEM oficial de static.npz)
# ---------------------------------------------------------------------------
def terrain_features(static: dict, dx_m: float = 3000.0) -> tuple[np.ndarray, list[str]]:
    """(70,35,K) normalizado. Pendiente, orientación (sin/cos), TPI multiescala, curvatura y dz vs. celda GFS."""
    from scipy import ndimage
    dem = static["dem"].astype(np.float64)
    gy, gx = np.gradient(dem, dx_m)                      # gy: hacia el norte (fila 0 = sur)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    aspect = np.arctan2(-gx, -gy)                        # dirección hacia la que mira la ladera (0 = norte)
    feats = {"dem": dem, "slope": slope, "aspect_sin": np.sin(aspect), "aspect_cos": np.cos(aspect)}
    for k in (3, 7, 15):
        feats[f"tpi{k}"] = dem - ndimage.uniform_filter(dem, k, mode="nearest")   # + cresta, − valle
    feats["curv"] = ndimage.laplace(ndimage.gaussian_filter(dem, 1.0))
    glat, glon = static["gfs_lats"], static["gfs_lons"]
    ci = np.argmin(np.abs(static["wrf_lats"][:, None] - glat[None]), 1)
    cj = np.argmin(np.abs(static["wrf_lons"][:, None] - glon[None]), 1)
    cid = (ci[:, None] * 100 + cj[None]).ravel()
    feats["dz_cell"] = dem - pd.Series(dem.ravel()).groupby(cid).transform("mean").values.reshape(dem.shape)
    names = list(feats)
    A = np.stack([feats[n] for n in names], -1)
    A = (A - A.mean((0, 1))) / (A.std((0, 1)) + 1e-6)
    return A.astype(np.float32), names


def wind_terrain_raw(I: np.ndarray, static: dict, dx_m: float = 3000.0) -> np.ndarray:
    """Interacción viento GFS × relieve, por píxel y hora. I: GFS interpolado físico (N,70,35,4).
    Devuelve (N,70,35,3): viento cuesta arriba (U·∂z/∂x + V·∂z/∂y), viento a través de la ladera y velocidad."""
    gy, gx = np.gradient(static["dem"].astype(np.float32), dx_m)          # pendiente (m/m); gy hacia el norte
    U, V = I[..., 2], I[..., 3]
    up = U * gx[None] + V * gy[None]
    cross = U * gy[None] - V * gx[None]
    return np.stack([up, cross, np.hypot(U, V)], -1).astype(np.float32)


# ---------------------------------------------------------------------------
# Métrica oficial
# ---------------------------------------------------------------------------
def skill_score(pred: np.ndarray, true: np.ndarray, clim_pred: np.ndarray):
    """1 − media_v(RMSE_v / RMSE_clim_v). Devuelve (score, score_por_variable)."""
    r = np.sqrt(((pred - true) ** 2).mean((0, 1, 2)))
    rc = np.sqrt(((clim_pred - true) ** 2).mean((0, 1, 2)))
    s = 1 - r / rc
    return float(s.mean()), s


# ---------------------------------------------------------------------------
# Modelos
# ---------------------------------------------------------------------------
class StarterNet(nn.Module):
    """CNN del starter oficial: encoder en grilla GFS → grid_sample a 3 km → decoder con relieve."""

    def __init__(self, static, cfg, n_terrain):
        super().__init__()
        w, L = cfg["width"], len(cfg["lags"])
        glat, glon = static["gfs_lats"].astype(float), static["gfs_lons"].astype(float)
        LAT, LON = np.meshgrid(static["wrf_lats"].astype(float), static["wrf_lons"].astype(float), indexing="ij")
        gy = (LAT - glat[0]) / (glat[-1] - glat[0]) * 2 - 1; gx = (LON - glon[0]) / (glon[-1] - glon[0]) * 2 - 1
        dem = static["dem"].astype(np.float32)
        self.register_buffer("grid", torch.tensor(np.stack([gx, gy], -1)[None], dtype=torch.float32))
        self.register_buffer("dem", torch.tensor((dem - dem.mean()) / dem.std(), dtype=torch.float32)[None, None])
        self.n_in = 4 * L
        self.enc = nn.Sequential(nn.Conv2d(self.n_in + 2, w, 3, padding=1), nn.GELU(), nn.Conv2d(w, w, 3, padding=1), nn.GELU())
        self.static_map = nn.Parameter(torch.zeros(1, 8, 70, 35))
        self.dec = nn.Sequential(nn.Conv2d(w + 9, w, 3, padding=1), nn.GELU(), nn.Conv2d(w, w, 3, padding=1), nn.GELU(), nn.Conv2d(w, 4, 1))

    def forward(self, b):
        x, h = b["xg"], b["h"]; B = x.shape[0]
        x = x.permute(0, 1, 4, 2, 3).reshape(B, self.n_in, 17, 13)
        ang = 2 * np.pi * h / 24
        hh = torch.stack([torch.sin(ang), torch.cos(ang)], 1)[..., None, None].expand(B, 2, 17, 13)
        f = self.enc(torch.cat([x, hh], 1))
        f = F.grid_sample(f, self.grid.expand(B, -1, -1, -1), align_corners=True)
        f = torch.cat([f, self.dem.expand(B, -1, -1, -1), self.static_map.expand(B, -1, -1, -1)], 1)
        return self.dec(f).permute(0, 2, 3, 1)


class FiLMResBlock(nn.Module):
    """Bloque residual GroupNorm + GELU, modulado por la hora/día (FiLM: escala y desplazamiento por canal)."""

    def __init__(self, cin, cout, cond_dim):
        super().__init__()
        self.n1 = nn.GroupNorm(8, cin); self.c1 = nn.Conv2d(cin, cout, 3, padding=1)
        self.n2 = nn.GroupNorm(8, cout); self.c2 = nn.Conv2d(cout, cout, 3, padding=1)
        self.film = nn.Linear(cond_dim, 2 * cout)
        self.skip = nn.Conv2d(cin, cout, 1) if cin != cout else nn.Identity()

    def forward(self, x, c):
        h = self.c1(F.gelu(self.n1(x)))
        g, b = self.film(c)[..., None, None].chunk(2, 1)
        h = self.n2(h) * (1 + g) + b
        return self.skip(x) + self.c2(F.gelu(h))


class UNetResid(nn.Module):
    """U-Net a 3 km. Entrada por píxel: GFS interpolado (todas las horas de la ventana, normalizado),
    features de terreno y un mapa estático aprendido. Condicionada por la hora vía FiLM.
    Atención multi-cabeza en el cuello de botella (9×5 tokens). Salida: corrección normalizada (4 variables)."""

    def __init__(self, static, cfg, n_terrain):
        super().__init__()
        w = cfg["width"]; L = len(cfg["lags"]); cd = 32
        self.cond = nn.Sequential(nn.Linear(4, cd), nn.GELU(), nn.Linear(cd, cd))
        self.static_map = nn.Parameter(torch.zeros(1, 8, 70, 35))
        cin = 4 * L + 4 + n_terrain + 8 + (3 if cfg.get("wind_terrain") else 0)   # GFS (L h) + clim + terreno + mapa aprendido (+ viento×relieve)
        ch = [w, 2 * w, 4 * w, 4 * w]
        self.stem = nn.Conv2d(cin, ch[0], 3, padding=1)
        self.d0 = FiLMResBlock(ch[0], ch[0], cd); self.d1 = FiLMResBlock(ch[0], ch[1], cd)
        self.d2 = FiLMResBlock(ch[1], ch[2], cd); self.mid = FiLMResBlock(ch[2], ch[3], cd)
        self.attn = nn.MultiheadAttention(ch[3], 4, batch_first=True); self.an = nn.LayerNorm(ch[3])
        self.u2 = FiLMResBlock(ch[3] + ch[2], ch[2], cd); self.u1 = FiLMResBlock(ch[2] + ch[1], ch[1], cd)
        self.u0 = FiLMResBlock(ch[1] + ch[0], ch[0], cd)
        self.head = nn.Conv2d(ch[0], 4, 1); nn.init.zeros_(self.head.weight); nn.init.zeros_(self.head.bias)  # arranca = base física

    def forward(self, b):
        x = b["xi"]                                         # (B,70,35,C_in) ya concatenado y normalizado
        B = x.shape[0]
        x = torch.cat([x.permute(0, 3, 1, 2), self.static_map.expand(B, -1, -1, -1)], 1)
        x = F.pad(x, (0, 5, 0, 2), mode="replicate")        # 70×35 → 72×40 (divisible por 8)
        a = 2 * np.pi * b["h"] / 24; d = 2 * np.pi * b["doy"] / 365.25
        c = self.cond(torch.stack([torch.sin(a), torch.cos(a), torch.sin(d), torch.cos(d)], 1))
        e0 = self.d0(self.stem(x), c)                       # 72×40
        e1 = self.d1(F.avg_pool2d(e0, 2), c)                # 36×20
        e2 = self.d2(F.avg_pool2d(e1, 2), c)                # 18×10
        m = self.mid(F.avg_pool2d(e2, 2), c)                # 9×5
        t = m.flatten(2).transpose(1, 2); t = t + self.attn(self.an(t), self.an(t), self.an(t))[0]
        m = t.transpose(1, 2).reshape_as(m)
        u = self.u2(torch.cat([F.interpolate(m, size=e2.shape[-2:], mode="bilinear", align_corners=False), e2], 1), c)
        u = self.u1(torch.cat([F.interpolate(u, size=e1.shape[-2:], mode="bilinear", align_corners=False), e1], 1), c)
        u = self.u0(torch.cat([F.interpolate(u, size=e0.shape[-2:], mode="bilinear", align_corners=False), e0], 1), c)
        return self.head(u)[:, :, :70, :35].permute(0, 2, 3, 1)


class RidgeNet(nn.Module):
    """Ridge lineal global: ve TODA la grilla GFS de la hora t (17·13·4 = 884 valores) + 4 armónicos de la hora
    y predice la corrección de los 70·35·4 valores. Se ajusta con la solución exacta (no con épocas),
    pero se guarda como una capa lineal para usar la misma maquinaria (guardar/cargar/predecir) que las redes."""

    def __init__(self, static, cfg, n_terrain):
        super().__init__()
        n_in = 17 * 13 * 4 + 4
        self.lin = nn.Linear(n_in, 70 * 35 * 4)
        self.register_buffer("fmu", torch.zeros(n_in)); self.register_buffer("fsd", torch.ones(n_in))

    def forward(self, b):
        z = (b["xr"] - self.fmu) / self.fsd
        return self.lin(z).reshape(-1, 70, 35, 4)


class DilatedNet(nn.Module):
    """Red residual a resolución completa (3 km) con convoluciones dilatadas 1-2-4-8-16: ve hasta ~60 km de contexto
    sin reducir la resolución (idea validada por el equipo para el viento). Misma entrada que la U-Net y FiLM por hora."""

    def __init__(self, static, cfg, n_terrain):
        super().__init__()
        w = cfg["width"]; L = len(cfg["lags"]); cd = 32
        cin = 4 * L + 4 + n_terrain + 8 + (3 if cfg.get("wind_terrain") else 0)
        self.cond = nn.Sequential(nn.Linear(4, cd), nn.GELU(), nn.Linear(cd, cd))
        self.static_map = nn.Parameter(torch.zeros(1, 8, 70, 35))
        self.stem = nn.Conv2d(cin, w, 3, padding=1, padding_mode="replicate")
        self.dil = cfg.get("dilations", [1, 2, 4, 8, 16, 1, 2, 4])
        self.n1 = nn.ModuleList([nn.GroupNorm(8, w) for _ in self.dil])
        self.c1 = nn.ModuleList([nn.Conv2d(w, w, 3, padding=d, dilation=d, padding_mode="replicate") for d in self.dil])
        self.film = nn.ModuleList([nn.Linear(cd, 2 * w) for _ in self.dil])
        self.n2 = nn.ModuleList([nn.GroupNorm(8, w) for _ in self.dil])
        self.c2 = nn.ModuleList([nn.Conv2d(w, w, 1) for _ in self.dil])
        self.head = nn.Conv2d(w, 4, 1); nn.init.zeros_(self.head.weight); nn.init.zeros_(self.head.bias)

    def forward(self, b):
        x = b["xi"]; B = x.shape[0]
        x = torch.cat([x.permute(0, 3, 1, 2), self.static_map.expand(B, -1, -1, -1)], 1)
        a = 2 * np.pi * b["h"] / 24; d = 2 * np.pi * b["doy"] / 365.25
        c = self.cond(torch.stack([torch.sin(a), torch.cos(a), torch.sin(d), torch.cos(d)], 1))
        h = self.stem(x)
        for n1, c1, fl, n2, c2 in zip(self.n1, self.c1, self.film, self.n2, self.c2):
            g, bb = fl(c)[..., None, None].chunk(2, 1)
            u = c1(F.gelu(n1(h)))
            h = h + c2(F.gelu(n2(u) * (1 + g) + bb))
        return self.head(h).permute(0, 2, 3, 1)


ARCHS = {"starter": StarterNet, "unet": UNetResid, "ridge": RidgeNet, "dilated": DilatedNet}


def build_model(static, cfg, n_terrain):
    return ARCHS[cfg["arch"]](static, cfg, n_terrain)


# ---------------------------------------------------------------------------
# Artefactos: todo lo que el producto necesita además de los pesos
# ---------------------------------------------------------------------------
class Artefactos:
    """Configuración + estadísticas de normalización + base de la corrección. Se guarda junto a los pesos."""

    def __init__(self, cfg, mu_x, sd_x, sd_t, clim, loss_w, alpha=None):
        self.cfg = dict(cfg); self.mu_x, self.sd_x, self.sd_t, self.clim, self.loss_w = mu_x, sd_x, sd_t, clim, loss_w
        t = self.cfg["target"]
        assert t in ("ANOM", "RESID", "BLEND")
        # base = alpha·GFS_interp + (1−alpha)·clim, por hora y variable. ANOM: alpha=0 · RESID: alpha=1 · BLEND: ajustado en train
        self.alpha = (np.zeros((24, 4), np.float32) if t == "ANOM" else np.ones((24, 4), np.float32)) if alpha is None else alpha

    @classmethod
    def fit(cls, X, Y, times, static, cfg):
        cfg = {**DEFAULT_CFG, **cfg}
        clim = hourly_climatology(Y, times)
        art = cls(cfg, X.mean((0, 1, 2)), X.std((0, 1, 2)), None, clim, None)
        if cfg["target"] == "BLEND":
            # alpha por mínimos cuadrados (sobre train): minimiza ||Y − C − alpha·(I − C)||² en cada hora y variable
            I = interp_to_wrf(X, static); H = hour_utc(times); alpha = np.zeros((24, 4), np.float32)
            for h in range(24):
                m = H == h; d = I[m] - clim[h][None]; r = Y[m] - clim[h][None]
                alpha[h] = np.clip((d * r).sum((0, 1, 2)) / ((d * d).sum((0, 1, 2)) + 1e-9), 0, 1)
            art.alpha = alpha
        if cfg.get("wind_terrain"):
            wt = wind_terrain_raw(interp_to_wrf(X, static), static)
            art.cfg["wt_mu"] = wt.mean((0, 1, 2)).tolist(); art.cfg["wt_sd"] = (wt.std((0, 1, 2)) + 1e-6).tolist()
        base = art.base(X, times, static)
        art.sd_t = (Y - base).std((0, 1, 2)).astype(np.float32)
        # pérdida alineada con la métrica: el error de cada variable pesa 1/RMSE_clim²
        rc = np.sqrt(((clim[hour_utc(times)] - Y) ** 2).mean((0, 1, 2)))
        w = (art.sd_t / rc) ** 2
        art.loss_w = (w / w.mean()).astype(np.float32) if cfg["metric_loss"] else np.ones(4, np.float32)
        return art

    def base(self, X, times, static):
        H = hour_utc(times); C = self.clim[H]
        if self.cfg["target"] == "ANOM":
            return C
        a = self.alpha[H][:, None, None, :]
        return (a * interp_to_wrf(X, static) + (1 - a) * C).astype(np.float32)

    def save(self, path):
        np.savez(path, cfg=json.dumps(self.cfg), mu_x=self.mu_x, sd_x=self.sd_x, sd_t=self.sd_t, clim=self.clim,
                 loss_w=self.loss_w, alpha=self.alpha, version=PIPELINE_VERSION)

    @classmethod
    def load(cls, path):
        d = np.load(path)
        return cls(json.loads(str(d["cfg"])), d["mu_x"], d["sd_x"], d["sd_t"], d["clim"], d["loss_w"], d["alpha"])


class Dataset:
    """Prepara una vez todo lo que el modelo necesita (en CPU, float32) y sirve lotes."""

    def __init__(self, X, times, static, art: Artefactos, Y=None):
        cfg = art.cfg; self.arch = cfg["arch"]
        idx = lag_index(times, cfg["lags"])
        Xn = ((X - art.mu_x) / art.sd_x).astype(np.float32)
        self.h = hour_utc(times).astype(np.float32)
        tt = to_datetime(times); self.age_days = ((tt.max() - tt).total_seconds().values / 86400).astype(np.float64)
        self.doy = to_datetime(times).dayofyear.values.astype(np.float32)
        self.base = art.base(X, times, static)
        if self.arch == "ridge":
            a = 2 * np.pi * self.h / 24
            harm = np.stack([np.sin(a), np.cos(a), np.sin(2 * a), np.cos(2 * a)], 1)
            self.xr = np.concatenate([Xn.reshape(len(Xn), -1), harm], 1).astype(np.float32)   # solo la hora t
        elif self.arch == "starter":
            self.xg = Xn[idx]                                                  # (N,L,17,13,4)
        else:
            Ii = interp_to_wrf(Xn, static)                                     # interpolar 1 vez y luego indexar lags
            terr, _ = terrain_features(static)
            self.terr = terr
            self.xi_lags = Ii; self.idx = idx
            self.climn = ((art.clim - art.mu_x) / art.sd_x).astype(np.float32)   # (24,70,35,4) en la escala del GFS
            self.hi = hour_utc(times)
            self.wt = None
            if cfg.get("wind_terrain"):
                wt = wind_terrain_raw(interp_to_wrf(X, static), static)
                self.wt = ((wt - np.array(cfg["wt_mu"])) / np.array(cfg["wt_sd"])).astype(np.float32)
        self.yn = None if Y is None else ((Y - self.base) / art.sd_t).astype(np.float32)

    def __len__(self): return len(self.h)

    def batch(self, b, device):
        out = {"h": torch.from_numpy(self.h[b]).to(device), "doy": torch.from_numpy(self.doy[b]).to(device)}
        if self.arch == "ridge":
            out["xr"] = torch.from_numpy(self.xr[b]).to(device)
        elif self.arch == "starter":
            out["xg"] = torch.from_numpy(self.xg[b]).to(device)
        else:
            lag = self.xi_lags[self.idx[b]]                                    # (B,L,70,35,4)
            lag = lag.transpose(0, 2, 3, 1, 4).reshape(len(b), 70, 35, -1)
            ter = np.broadcast_to(self.terr, (len(b),) + self.terr.shape)
            cl = self.climn[self.hi[b]]
            parts = [lag, cl, ter] + ([self.wt[b]] if self.wt is not None else [])
            out["xi"] = torch.from_numpy(np.concatenate(parts, -1).astype(np.float32)).to(device)
        if self.yn is not None:
            out["y"] = torch.from_numpy(self.yn[b]).to(device)
        return out


# ---------------------------------------------------------------------------
# Entrenamiento e inferencia
# ---------------------------------------------------------------------------
def train_model(X, Y, times, static, art: Artefactos, seed=42, device=None, verbose=True):
    """Épocas fijas (sin early stopping sobre validación). AdamW + OneCycle + clip de gradiente + EMA opcional + AMP en GPU."""
    cfg = art.cfg; device = device or ("cuda" if torch.cuda.is_available() else "cpu")
    set_seed(seed)
    ds = Dataset(X, times, static, art, Y)
    n_terr = terrain_features(static)[0].shape[-1]
    model = build_model(static, cfg, n_terr).to(device)
    if cfg["arch"] == "ridge":
        return _fit_ridge(model, ds, cfg.get("alpha", 0.3), art, cfg.get("recency_tau"))
    ema = copy.deepcopy(model).eval() if cfg["ema"] > 0 else None
    opt = torch.optim.AdamW(model.parameters(), lr=cfg["lr"], weight_decay=cfg["wd"])
    idx = np.arange(len(ds)); bs = cfg["bs"]; steps = cfg["epochs"] * int(np.ceil(len(idx) / bs))
    sch = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=cfg["lr"], total_steps=steps, pct_start=0.15)
    amp = device == "cuda"; scaler = torch.amp.GradScaler("cuda", enabled=amp)
    W = torch.tensor(art.loss_w, device=device)
    tau = cfg.get("recency_tau")
    sw = np.ones(len(ds)) if not tau else np.exp(-ds.age_days / tau)
    sw = (sw / sw.mean()).astype(np.float32)                        # peso por muestra (horas recientes pesan más)
    g = np.random.default_rng(seed)
    for ep in range(cfg["epochs"]):
        model.train(); g.shuffle(idx); tot = 0.0
        for s in range(0, len(idx), bs):
            b = idx[s:s + bs]; bt = ds.batch(b, device)
            with torch.autocast(device_type="cuda", dtype=torch.float16, enabled=amp):
                pred = model(bt)
            wb = torch.from_numpy(sw[b]).to(device)
            loss = ((((pred.float() - bt["y"]) ** 2).mean((1, 2)) * wb[:, None]).mean(0) * W).mean()
            opt.zero_grad(set_to_none=True); scaler.scale(loss).backward()
            scaler.unscale_(opt); torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(opt); scaler.update(); sch.step()
            if ema is not None:
                with torch.no_grad():
                    for pe, pm in zip(ema.parameters(), model.parameters()):
                        pe.mul_(cfg["ema"]).add_(pm.detach(), alpha=1 - cfg["ema"])
            tot += loss.item() * len(b)
        if verbose and (ep == 0 or (ep + 1) % 5 == 0 or ep == cfg["epochs"] - 1):
            print(f"    época {ep+1:02d}/{cfg['epochs']} · loss {tot/len(idx):.4f}", flush=True)
    if ema is not None:
        for be, bm in zip(ema.buffers(), model.buffers()):
            be.copy_(bm)
        return ema.eval()
    return model.eval()


@torch.no_grad()
def _fit_ridge(model, ds, alpha, art, recency_tau=None):
    """Solución exacta de ridge (multi-salida) en float64. La pérdida es la misma que la de las redes (MSE normalizado).
    recency_tau (días): pondera cada hora con exp(−antigüedad/τ) para parecerse más a la estación de test (validado: τ=60)."""
    F = ds.xr.astype(np.float64); n = len(F)
    w = np.ones(n) if not recency_tau else np.exp(-ds.age_days / recency_tau)
    w = w / w.mean(); sw = np.sqrt(w)[:, None]
    mu = (F * w[:, None]).sum(0) / w.sum(); sd = np.sqrt((((F - mu) ** 2) * w[:, None]).sum(0) / w.sum()) + 1e-6
    Z = (F - mu) / sd
    Yn = ds.yn.reshape(n, -1).astype(np.float64); ym = (Yn * w[:, None]).sum(0) / w.sum()
    Zw = Z * sw
    B = np.linalg.solve(Zw.T @ Zw + alpha * n * np.eye(Z.shape[1]), Zw.T @ ((Yn - ym) * sw))
    model.fmu.copy_(torch.tensor(mu, dtype=torch.float32)); model.fsd.copy_(torch.tensor(sd, dtype=torch.float32))
    model.lin.weight.copy_(torch.tensor(B.T, dtype=torch.float32)); model.lin.bias.copy_(torch.tensor(ym, dtype=torch.float32))
    return model.eval()


@torch.no_grad()
def predict(models, X, times, static, art: Artefactos, bs=64, device=None) -> np.ndarray:
    """Ensemble (promedio) de uno o varios modelos. (N,70,35,4) en unidades físicas, fila 0 = sur.
    X debe traer las horas vecinas que piden los lags (test y Open-Meteo las traen)."""
    device = device or next(models[0].parameters()).device
    ds = Dataset(X, times, static, art)
    SD = torch.tensor(art.sd_t, dtype=torch.float32, device=device)
    out = np.empty((len(X), 70, 35, 4), np.float32)
    for s in range(0, len(X), bs):
        b = np.arange(s, min(s + bs, len(X))); bt = ds.batch(b, device)
        corr = torch.stack([m(bt).float() for m in models]).mean(0) * SD
        out[b] = ds.base[b] + corr.cpu().numpy()
    out[..., 0] = np.clip(out[..., 0], 0.0, 100.0)   # RH física: la verdad siempre está en [0,100]
    return out


def save_models(models, art: Artefactos, folder) -> None:
    folder = Path(folder); folder.mkdir(parents=True, exist_ok=True)
    for f in folder.glob("modelo_*.pt"):
        f.unlink()
    for i, m in enumerate(models):
        torch.save(m.state_dict(), folder / f"modelo_{i}.pt")
    art.save(folder / "artefactos.npz")
    (folder / "config.json").write_text(json.dumps(dict(n_models=len(models), version=PIPELINE_VERSION, **art.cfg), indent=1))


def load_models(folder, static, device="cpu"):
    folder = Path(folder)
    cfg = json.loads((folder / "config.json").read_text())
    art = Artefactos.load(folder / "artefactos.npz")
    n_terr = terrain_features(static)[0].shape[-1]
    models = []
    for i in range(cfg["n_models"]):
        m = build_model(static, art.cfg, n_terr)
        m.load_state_dict(torch.load(folder / f"modelo_{i}.pt", map_location=device, weights_only=True))
        models.append(m.to(device).eval())
    return models, art


# ---------------------------------------------------------------------------
# Submission
# ---------------------------------------------------------------------------
def to_submission(P: np.ndarray, times, sample: pd.DataFrame) -> pd.DataFrame:
    """P: (N,70,35,4) fila 0 = sur, alineado con `times`. Formato id = YYYYMMDDHH_fila_col."""
    pos = {k: i for i, k in enumerate(np.asarray(times).astype(str))}
    parts = sample["id"].str.split("_", expand=True)
    ti = parts[0].map(pos)
    assert ti.notna().all(), "Hay horas de la submission que no están en times"
    ti, r, c = ti.values.astype(int), parts[1].astype(int).values, parts[2].astype(int).values
    sub = pd.DataFrame({"id": sample["id"]})
    for k, v in enumerate(VARS):
        sub[v] = P[ti, r, c, k].round(3)
    assert np.isfinite(sub[VARS].values).all(), "Hay NaN o inf en la submission"
    return sub


# ---------------------------------------------------------------------------
# Ensembles de configuraciones distintas (p. ej. U-Net RESID + CNN BLEND)
# ---------------------------------------------------------------------------
def save_ensemble(members, folder, weights=None) -> None:
    """members: lista de (models, art). Cada miembro va en folder/m{i}/; los pesos (por miembro y variable) en ensemble.json."""
    folder = Path(folder); folder.mkdir(parents=True, exist_ok=True)
    k = len(members)
    W = np.full((k, 4), 1.0 / k) if weights is None else np.asarray(weights, float)
    for i, (models, art) in enumerate(members):
        save_models(models, art, folder / f"m{i}")
    (folder / "ensemble.json").write_text(json.dumps(dict(n_members=k, weights=W.tolist(), version=PIPELINE_VERSION,
                                                         members=[a.cfg for _, a in members]), indent=1))


def load_ensemble(folder, static, device="cpu"):
    folder = Path(folder)
    meta = json.loads((folder / "ensemble.json").read_text())
    members = [load_models(folder / f"m{i}", static, device) for i in range(meta["n_members"])]
    return members, np.asarray(meta["weights"], np.float32)


def predict_ensemble(members, weights, X, times, static) -> np.ndarray:
    """Promedio ponderado por variable de las predicciones de cada miembro. (N,70,35,4) físico, fila 0 = sur."""
    P = sum(weights[i][None, None, None, :] * predict(m, X, times, static, a) for i, (m, a) in enumerate(members))
    P[..., 0] = np.clip(P[..., 0], 0.0, 100.0)
    return P.astype(np.float32)
