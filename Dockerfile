# Ventana Segura en Hugging Face Spaces (SDK Docker, hardware "CPU basic" gratis).
# Pasos en docs/DESPLIEGUE.md. Lo que no está en el repo (data/static.npz y los pesos) lo arma
# app/preparar_despliegue.py al arrancar, desde los secrets/variables del Space.
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1

# PyTorch solo-CPU: la versión normal de pip trae CUDA y pesa varios GB
RUN pip install --index-url https://download.pytorch.org/whl/cpu "torch>=2.1" \
 && pip install "numpy>=1.24" "pandas>=2.0" "scipy>=1.10" "requests>=2.31" "fastapi>=0.110" "uvicorn>=0.29" "huggingface_hub>=0.23"

# Hugging Face corre el contenedor con el usuario 1000; la app escribe la caché del GFS en app/
RUN useradd -m -u 1000 user
USER user
WORKDIR /home/user/app
COPY --chown=user . .

EXPOSE 7860
CMD ["sh", "-c", "python app/preparar_despliegue.py && exec uvicorn api:app --app-dir app --host 0.0.0.0 --port 7860"]
