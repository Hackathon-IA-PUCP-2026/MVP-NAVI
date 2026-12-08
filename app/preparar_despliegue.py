"""
Arranque en un servidor (Hugging Face Spaces u otro): prepara lo que NO está en el repositorio.

1. data/static.npz (relieve y coordenadas, data de la competencia: no se publica).
   Si no existe, se arma desde la variable de entorno VS_STATIC_B64, que es el archivo en base64
   guardado como *secret* del Space. Plan B, si el secret es muy largo para Hugging Face:
   VS_STATIC_HF = repo de datos PRIVADO con static.npz, más el secret HF_TOKEN (token de lectura).
2. Pesos del modelo. Si VS_PESOS_HF tiene un repo de modelos de Hugging Face
   (p. ej. "usuario/ventana-segura-pesos") y models/ no tiene .pt, descarga de ahí mezcla.json y las
   carpetas de cada red (config.json, artefactos.npz, modelo_*.pt).

En local no hace falta: el README explica cómo poner data/ y models/ a mano.
Ver docs/DESPLIEGUE.md.
"""
import base64
import os
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
CLAVES_STATIC = {"dem", "wrf_lats", "wrf_lons", "gfs_lats", "gfs_lons"}


def preparar_static():
    destino = RAIZ / "data" / "static.npz"
    if destino.exists():
        print("static.npz: ya está en data/")
        return
    b64 = os.environ.get("VS_STATIC_B64", "").strip()
    repo = os.environ.get("VS_STATIC_HF", "").strip()      # plan B: repo de datos PRIVADO + secret HF_TOKEN
    destino.parent.mkdir(exist_ok=True)
    if b64:
        destino.write_bytes(base64.b64decode(b64))
        origen = "VS_STATIC_B64"
    elif repo:
        from huggingface_hub import hf_hub_download
        hf_hub_download(repo_id=repo, filename="static.npz", repo_type="dataset", local_dir=str(destino.parent),
                        token=os.environ.get("HF_TOKEN") or None)
        origen = f"el repo de datos {repo}"
    else:
        sys.exit("Falta data/static.npz: ponlo en data/ o define VS_STATIC_B64 o VS_STATIC_HF (ver docs/DESPLIEGUE.md).")
    import numpy as np
    with np.load(destino) as d:
        faltan = CLAVES_STATIC - set(d.files)
    if faltan:
        destino.unlink()
        sys.exit(f"Lo que vino de {origen} no es el static.npz de la competencia (faltan {sorted(faltan)}).")
    print(f"static.npz: armado desde {origen}")


def preparar_pesos():
    models = RAIZ / "models"
    repo = os.environ.get("VS_PESOS_HF", "").strip()
    if any(models.glob("**/*.pt")):
        print(f"pesos: {len(list(models.glob('**/*.pt')))} archivos .pt ya están en models/")
        return
    if not repo:
        print("pesos: no hay .pt en models/ ni VS_PESOS_HF definido -> la app usará el modelo de relleno")
        return
    from huggingface_hub import snapshot_download
    snapshot_download(repo_id=repo, local_dir=str(models), allow_patterns=["*.pt", "mezcla.json", "*/*.pt", "*/config.json", "*/artefactos.npz"],
                      token=os.environ.get("HF_TOKEN") or None)
    print(f"pesos: {len(list(models.glob('**/*.pt')))} archivos .pt descargados de {repo}")


if __name__ == "__main__":
    preparar_static()
    preparar_pesos()
