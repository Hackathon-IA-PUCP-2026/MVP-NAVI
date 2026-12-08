# Despliegue

## Opción gratis: túnel de Cloudflare desde la laptop

Sirve para una demo en vivo: la app corre en tu laptop y Cloudflare le da una URL pública mientras esté encendida.

1. Instala `cloudflared` (una sola vez): `winget install --id Cloudflare.cloudflared -e` y abre una terminal nueva.
2. Arranca la app: `python -m uvicorn api:app --app-dir app --port 8000`.
3. En otra terminal: `cloudflared tunnel --url http://localhost:8000` y comparte la URL `https://….trycloudflare.com` que imprime.

Antes de presentar, pulsa **Calcular** una vez: la primera consulta descarga el GFS y corre el modelo, y Cloudflare corta las respuestas que tardan más de 100 s. El resultado queda en caché 1 hora.

## Servidor permanente: Hugging Face Spaces (de pago)

Hoy los Spaces con Docker requieren el plan PRO de Hugging Face; los gratuitos solo sirven páginas estáticas, que no alcanzan para esta app (necesita Python y PyTorch). Con PRO, hardware "CPU basic" (2 CPU, 16 GB de RAM). Un Space es un repo git: cada `git push` lo vuelve a construir solo. El mismo `Dockerfile` sirve para otro servidor con Docker (exponiendo el puerto 7860).

Lo que **no** está en el repositorio lo arma `app/preparar_despliegue.py` al arrancar:

- `data/static.npz` (data de la competencia, no se publica) sale de un *secret*.
- Los pesos se bajan de un repo de modelos de Hugging Face.

### 1. Crear el Space (una sola vez)

1. Entra a https://huggingface.co/new-space y elige:
   - nombre `ventana-segura`;
   - SDK **Docker**, plantilla *Blank*;
   - hardware **CPU basic · free**;
   - visibilidad **Public**.
2. Crea un token de escritura en https://huggingface.co/settings/tokens (*New token*, tipo **Write**). Es la contraseña que te pide `git push`.

### 2. Secret con `static.npz`

Desde la raíz del repositorio, copia el archivo en base64 al portapapeles:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("data\static.npz")) | Set-Clipboard
```

En el Space ve a **Settings → Variables and secrets → New secret**, ponle de nombre `VS_STATIC_B64` y pega el valor.

Si Hugging Face lo rechaza por largo, usa esta alternativa:

1. Crea un repo de datos **privado** en https://huggingface.co/new-dataset y súbele `static.npz`.
2. En el Space crea la **variable** `VS_STATIC_HF` con el valor `USUARIO/nombre-del-dataset`.
3. Crea también el **secret** `HF_TOKEN` con un token de lectura.

### 3. Subir el código

```powershell
git remote add hf https://huggingface.co/spaces/USUARIO/ventana-segura
```

```powershell
git push --force hf main
```

- El `--force` va **solo la primera vez**: reemplaza el README de ejemplo con el que nace el Space.
- Al hacer push te pide usuario y contraseña: usa tu usuario de Hugging Face y, como contraseña, el token de escritura.
- La construcción tarda unos 5 minutos y se sigue en la pestaña **Logs**.

La app queda en `https://USUARIO-ventana-segura.hf.space`.

### 4. Pesos del modelo final

Hugging Face no acepta archivos de más de 10 MB dentro del Space y GitHub no acepta más de 100 MB, así que los pesos van en un repo de modelos aparte. Debe ser público, para que el jurado los pueda bajar.

1. Créalo en https://huggingface.co/new con el nombre `ventana-segura-pesos`. Luego, en **Files → Add file → Upload files**, sube los `.pt` y `mezcla.json`.
2. En el Space crea la **variable** (no secret) `VS_PESOS_HF` con el valor `USUARIO/ventana-segura-pesos` y reinicia el Space desde **Settings → Restart**.
3. Pon el link de ese repo en `models/README.md` y en el README principal.
4. Abre `https://USUARIO-ventana-segura.hf.space/api/salud`. Tiene que decir `"modelo": "modelo"`.

Para correr el producto en local con esos pesos:

```bash
pip install huggingface_hub
hf download USUARIO/ventana-segura-pesos --local-dir models
```

### Actualizar

```powershell
git push
```

```powershell
git push hf main
```

### A tener en cuenta

- **Se duerme tras 48 h sin visitas.** Despierta solo cuando alguien entra, en más o menos un minuto.
- **El Space comparte IP con otros.** Si Open-Meteo responde con su límite (error 429), la app reintenta y el primer cálculo puede tardar. El pronóstico queda en caché 1 hora.
