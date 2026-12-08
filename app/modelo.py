"""
Modelo de downscaling GFS (27 km) -> WRF (3 km) para la Cordillera Blanca.

Este archivo es la ÚNICA definición del modelo: el notebook de entrenamiento
(train/submission_notebook.ipynb) incluye este mismo código y el producto (app/)
lo importa. Así los pesos de Kaggle y los del producto son exactamente los mismos.

El modelo recibe valores FÍSICOS y devuelve valores FÍSICOS:
    x    : (B, k, 17, 13, 4)  ventanas [t-(k-1), ..., t] del GFS (RH %, T K, U m/s, V m/s), fila 0 = norte
                              k = horas de historia + 1 (3 por defecto; 7 = 6 h, 13 = 12 h)
    hora : (B,)               hora UTC (0-23)
    out  : (B, 70, 35, 4)     RH, T, U, V a 3 km, fila 0 = sur

La normalización de entrada, la climatología por hora, el relieve y la grilla de
interpolación viven dentro del state_dict (buffers): un solo archivo .pt basta.
"""
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

VARS = ["RH", "T", "U", "V"]
# Constantes oficiales de la métrica (RMSE de la climatología en el test)
CLIM_RMSE = (25.360, 2.0652, 2.6776, 2.0876)
N_STATIC = 6


def _box_smooth(a, k=9):
    p = k // 2
    ap = np.pad(a, p, mode="edge")
    out = np.zeros_like(a, dtype=np.float64)
    for i in range(k):
        for j in range(k):
            out += ap[i:i + a.shape[0], j:j + a.shape[1]]
    return out / (k * k)


def static_features(dem, wrf_lats, wrf_lons):
    """(6, 70, 35): relieve, relieve de alta frecuencia, pendientes E-O y N-S, lat, lon (normalizados)."""
    dem = dem.astype(np.float64)
    dem_n = (dem - dem.mean()) / dem.std()
    hf = dem - _box_smooth(dem, 9)                 # lo que el GFS NO ve del relieve
    hf = hf / (hf.std() + 1e-6)
    gy, gx = np.gradient(dem_n)                    # fila = sur->norte, columna = oeste->este
    gy, gx = gy / (gy.std() + 1e-6), gx / (gx.std() + 1e-6)
    lat = (wrf_lats - wrf_lats.mean()) / (wrf_lats.std() + 1e-6)
    lon = (wrf_lons - wrf_lons.mean()) / (wrf_lons.std() + 1e-6)
    LAT, LON = np.meshgrid(lat, lon, indexing="ij")
    return np.stack([dem_n, hf, gx, gy, LAT, LON]).astype(np.float32)


def wrf_grid_in_gfs(gfs_lats, gfs_lons, wrf_lats, wrf_lons):
    """Coordenadas normalizadas [-1, 1] de cada píxel WRF dentro de la grilla GFS, para grid_sample."""
    LAT, LON = np.meshgrid(wrf_lats, wrf_lons, indexing="ij")
    gy = (LAT - gfs_lats[0]) / (gfs_lats[-1] - gfs_lats[0]) * 2 - 1     # GFS: fila 0 = norte
    gx = (LON - gfs_lons[0]) / (gfs_lons[-1] - gfs_lons[0]) * 2 - 1
    return np.stack([gx, gy], -1)[None].astype(np.float32)               # (1, 70, 35, 2)


def _block(cin, cout):
    g = 8 if cout % 8 == 0 else 1
    return nn.Sequential(
        nn.Conv2d(cin, cout, 3, padding=1), nn.GroupNorm(g, cout), nn.GELU(),
        nn.Conv2d(cout, cout, 3, padding=1), nn.GroupNorm(g, cout), nn.GELU())


class DownscaleNet(nn.Module):
    """U-Net a 3 km. Entrada: GFS interpolado + hora + relieve. Salida: climatología + anomalía."""

    def __init__(self, w=48, k=3):
        super().__init__()
        self.k = k                                   # cuadros de GFS que mira: [t-(k-1), ..., t]
        # buffers: se llenan con set_stats() al entrenar y se cargan desde el .pt al usar
        self.register_buffer("mu_x", torch.zeros(4))
        self.register_buffer("sd_x", torch.ones(4))
        self.register_buffer("clim", torch.zeros(24, 70, 35, 4))
        self.register_buffer("scale", torch.tensor(CLIM_RMSE, dtype=torch.float32))
        self.register_buffer("static", torch.zeros(1, N_STATIC, 70, 35))
        self.register_buffer("grid", torch.zeros(1, 70, 35, 2))
        cin = 4 * k + 2 + N_STATIC
        self.e1 = _block(cin, w)
        self.e2 = _block(w, 2 * w)
        self.e3 = _block(2 * w, 4 * w)
        self.mid = _block(4 * w, 4 * w)
        self.d3 = _block(4 * w + 4 * w, 2 * w)
        self.d2 = _block(2 * w + 2 * w, w)
        self.d1 = _block(w + w + cin, w)
        self.head = nn.Conv2d(w, 4, 1)
        nn.init.zeros_(self.head.weight)
        nn.init.zeros_(self.head.bias)

    @torch.no_grad()
    def set_stats(self, mu_x, sd_x, clim, dem, gfs_lats, gfs_lons, wrf_lats, wrf_lons):
        dev = self.mu_x.device
        t = lambda a: torch.as_tensor(np.asarray(a), dtype=torch.float32, device=dev)
        self.mu_x.copy_(t(mu_x)); self.sd_x.copy_(t(sd_x)); self.clim.copy_(t(clim))
        self.static.copy_(t(static_features(dem, wrf_lats, wrf_lons))[None])
        self.grid.copy_(t(wrf_grid_in_gfs(gfs_lats, gfs_lons, wrf_lats, wrf_lons)))

    def forward(self, x, hora):
        B = x.shape[0]
        hora = hora.long()
        x = x[:, -self.k:]                                                       # solo su historia
        xn = ((x - self.mu_x) / self.sd_x).permute(0, 1, 4, 2, 3).reshape(B, 4 * self.k, 17, 13)
        up = F.grid_sample(xn, self.grid.expand(B, -1, -1, -1), mode="bilinear",
                           padding_mode="border", align_corners=True)           # (B, 4k, 70, 35)
        ang = 2 * np.pi * hora.float() / 24
        hh = torch.stack([torch.sin(ang), torch.cos(ang)], 1)[..., None, None].expand(B, 2, 70, 35)
        z = torch.cat([up, hh, self.static.expand(B, -1, -1, -1)], 1)
        s1 = self.e1(z)
        s2 = self.e2(F.max_pool2d(s1, 2, ceil_mode=True))
        s3 = self.e3(F.max_pool2d(s2, 2, ceil_mode=True))
        m = self.mid(F.max_pool2d(s3, 2, ceil_mode=True))
        up_to = lambda a, ref: F.interpolate(a, size=ref.shape[-2:], mode="bilinear", align_corners=False)
        d3 = self.d3(torch.cat([up_to(m, s3), s3], 1))
        d2 = self.d2(torch.cat([up_to(d3, s2), s2], 1))
        d1 = self.d1(torch.cat([up_to(d2, s1), s1, z], 1))
        anom = self.head(d1).permute(0, 2, 3, 1)                                 # (B, 70, 35, 4)
        return self.clim[hora] + anom * self.scale


def cargar_modelos(rutas, device="cpu"):
    """Carga uno o varios .pt (ensamble). El ancho w y la historia k se leen de los propios pesos."""
    modelos = []
    for r in rutas:
        sd = torch.load(r, map_location=device)
        w, cin = sd["e1.0.weight"].shape[:2]
        m = DownscaleNet(w=w, k=(cin - 2 - N_STATIC) // 4).to(device)
        m.load_state_dict(sd)
        modelos.append(m.eval())
    return modelos


@torch.no_grad()
def predecir_ensamble(modelos, X, horas_utc, pesos=None, bs=64, device="cpu"):
    """X: (N, K, 17, 13, 4) físico, con K >= la historia de cada modelo; horas_utc: (N,) enteros.
    pesos: peso de cada modelo en la mezcla (None = promedio simple). Devuelve (N, 70, 35, 4)."""
    p = np.ones(len(modelos)) if pesos is None else np.asarray(pesos, dtype=np.float64)
    p = torch.as_tensor(p / p.sum(), dtype=torch.float32, device=device)[:, None, None, None, None]
    out = []
    for s in range(0, len(X), bs):
        x = torch.as_tensor(X[s:s + bs], dtype=torch.float32, device=device)
        h = torch.as_tensor(horas_utc[s:s + bs], dtype=torch.long, device=device)
        out.append((torch.stack([m(x, h) for m in modelos]) * p).sum(0).cpu().numpy())
    Y = np.concatenate(out)
    Y[..., 0] = np.clip(Y[..., 0], 0, 100)          # la humedad relativa no puede salir de 0-100 %
    return Y
