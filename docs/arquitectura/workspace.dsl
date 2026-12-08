// ============================================================================
// Ventana Segura · Modelo C4 (Structurizr DSL)
// Hackathon IA PUCP 2026 · Equipo Novatech
//
// Cómo verlo: ver docs/arquitectura/README.md
// Niveles: 1 Contexto · 2 Contenedores · 3 Componentes · Flujo dinámico · Despliegue
// ============================================================================

workspace "Ventana Segura" "Modelo C4 del producto: la mejor hora de salida para una ruta de montaña en la Cordillera Blanca, con pronóstico a 3 km hecho con IA." {

    model {

        // ------------------------------------------------------------------
        // Personas
        // ------------------------------------------------------------------
        andinista = person "Andinista o guía de montaña" "Planifica una salida a un nevado y quiere saber a qué hora salir para pasar por cada punto con el menor frío, viento y nubosidad." "Usuario"
        equipo = person "Equipo Novatech" "Entrena el modelo de downscaling, mantiene la web y el backend, y prepara la entrega de la hackathon." "Equipo"

        // ------------------------------------------------------------------
        // Sistemas externos
        // ------------------------------------------------------------------
        openMeteo = softwareSystem "Open-Meteo" "API gratuita que entrega el pronóstico GFS global (~27 km). Límite: 10 000 llamadas por día." "Externo"
        openTopoMap = softwareSystem "OpenTopoMap" "Teselas del mapa base topográfico (curvas de nivel, glaciares)." "Externo"
        whatsapp = softwareSystem "WhatsApp" "Se usa para compartir el resumen de la ruta con un enlace wa.me." "Externo"
        kaggle = softwareSystem "Kaggle" "Competencia de la hackathon: data oficial (train, test, static .npz) y leaderboard." "Externo"

        // ------------------------------------------------------------------
        // Nuestro sistema
        // ------------------------------------------------------------------
        ventanaSegura = softwareSystem "Ventana Segura" "Baja el pronóstico GFS de 27 km a 3 km con IA, lo evalúa en cada punto de la ruta a la hora en que llegarás y recomienda la mejor hora de salida." {

            web = container "Web" "Single Page App: marcar la ruta en el mapa, ajustar tiempos y ver la recomendación, gráficos y matriz de riesgo. El código está en frontend/ y npm run build lo compila en app/web/, que sirve la API: el usuario no necesita Node." "React 19 + Vite + TypeScript" "Navegador" {
                appTsx = component "App" "Guarda el estado de la ruta, del horario y del resultado. Detecta si la ruta cambió después de calcular." "React · App.tsx"
                clienteApi = component "Cliente de la API" "Llamadas fetch y tipos TypeScript del contrato (docs/ejemplo_peticion.json y docs/ejemplo_respuesta.json)." "TypeScript · api.ts"
                mapaRuta = component "Mapa de la ruta" "Agregar, mover y borrar puntos. Muestra la zona del modelo y colorea cada marcador según su riesgo." "React Leaflet · MapaRuta.tsx"
                editorRuta = component "Editor de ruta" "Nombre de los puntos, horas de llegada, altitud real y rango de horas de salida (puede cruzar la medianoche)." "React · EditorRuta.tsx"
                recomendacion = component "Recomendación" "Mejor hora de salida, línea de tiempo por punto, contraste con el GFS de 27 km y botón de compartir." "React · Recomendacion.tsx"
                graficoSeries = component "Gráfico por punto" "Sensación térmica, temperatura, viento y humedad en cada punto, con la franja de tu paso por la ruta." "Chart.js · GraficoSeries.tsx"
                matrizRiesgo = component "Matriz de riesgo" "Riesgo hora por hora en cada punto y las casillas por donde pasas con la mejor salida." "React · MatrizRiesgo.tsx"
                alternativas = component "Alternativas" "Otras horas de salida, de mejor a peor, y la hora que conviene evitar." "React · Alternativas.tsx"
            }

            api = container "API" "Backend: recibe la ruta, obtiene el pronóstico, corre el modelo, calcula el riesgo y devuelve la recomendación. También sirve la web compilada." "Python 3.10+ · FastAPI · Uvicorn" {
                servidorWeb = component "Servidor de la web" "Entrega index.html, JS y CSS de app/web/ en la raíz (/). Se monta al final para que /api y /docs tengan prioridad." "Starlette StaticFiles · api.py"
                endpoints = component "Endpoints REST" "GET /api/salud, GET /api/dominio y POST /api/ventana. Valida la ruta con Pydantic (2 a 12 puntos, horas 0 a 23)." "FastAPI · api.py"
                pronostico3km = component "Pronóstico 3 km" "Obtiene el GFS, arma las ventanas t-2, t-1 y t, llama al modelo y guarda el resultado 1 hora en memoria." "Python · api.py (pronostico)"
                descargaGfs = component "Descarga GFS" "Pide la grilla de 17 x 13 puntos a Open-Meteo en bloques, con reintentos ante el límite de la API y caché en disco." "requests · gfs_forecast.py"
                predictor = component "Predictor" "Único punto donde se conecta el modelo. Usa la U-Net si hay pesos en models/; si no, el modelo de relleno." "Python · predictor.py"
                unet = component "U-Net de downscaling" "Convierte el GFS (3 x 17 x 13 x 4) en mapas de 3 km (70 x 35) de humedad, temperatura y viento U, V. Es el mismo modelo de la submission de Kaggle." "PyTorch · modelo.py"
                relleno = component "Modelo de relleno" "Interpolación más corrección por altura. Solo para desarrollar mientras no hay pesos: la web lo avisa." "NumPy · ejemplo_producto.py"
                motorRiesgo = component "Motor de riesgo" "Toma el valor del modelo en cada punto, lo corrige por la altitud real, calcula sensación térmica y nivel de riesgo, prueba cada hora de salida y arma el ranking y el informe." "NumPy · ruta_segura.py"
            }

            cli = container "CLI de consola" "La misma lógica que la web, por terminal: python app/ruta_segura.py --demo genera un informe .txt y un gráfico .png." "Python · ruta_segura.py" "Consola"

            notebook = container "Notebook de entrenamiento" "Entrena la U-Net con la data oficial, valida con corte temporal, genera submission.csv y guarda los pesos." "Jupyter · PyTorch · train/submission_notebook.ipynb" "Notebook"

            datos = container "Datos de la competencia" "static.npz (relieve 70 x 35 y grillas), test.npz (GFS de julio 2024, para el modo demo), train.npz y sample_submission.csv. Se bajan de Kaggle y no se suben a GitHub." "NumPy .npz · data/" "Archivo"
            pesos = container "Pesos del modelo" "Pesos del ensamble final (modelo_s*.pt). Incluyen normalización y relieve dentro del state_dict." "PyTorch .pt · models/" "Archivo"
            cacheGfs = container "Caché del GFS" "Última descarga del GFS. Se reusa durante 1 hora para no gastar el límite de Open-Meteo." "NumPy .npz · app/gfs_cache.npz" "Archivo"
        }

        // ------------------------------------------------------------------
        // Relaciones · Nivel 1 (se definen primero para que los niveles de abajo no dupliquen flechas)
        // ------------------------------------------------------------------
        andinista -> ventanaSegura "Marca su ruta y consulta la mejor hora de salida"
        equipo -> ventanaSegura "Entrena el modelo, prueba rutas y mantiene el producto"
        equipo -> kaggle "Sube la submission y compara en el leaderboard"
        ventanaSegura -> openMeteo "Descarga el pronóstico GFS" "HTTPS / JSON"
        ventanaSegura -> openTopoMap "Carga el mapa base" "HTTPS"
        ventanaSegura -> whatsapp "Comparte el resumen de la ruta" "Enlace wa.me"
        ventanaSegura -> kaggle "Usa la data oficial y envía la submission"

        // ------------------------------------------------------------------
        // Relaciones · Nivel 2 (contenedores)
        // ------------------------------------------------------------------
        andinista -> web "Marca la ruta y ve la recomendación" "Navegador"
        equipo -> cli "Prueba rutas por consola" "Terminal"
        equipo -> notebook "Entrena el modelo y genera la submission" "Kaggle / Colab"

        web -> api "Pide la zona del modelo y la mejor hora de salida" "JSON / HTTP"
        web -> openTopoMap "Carga las teselas del mapa" "HTTPS"
        web -> whatsapp "Abre el mensaje para compartir" "wa.me"

        api -> openMeteo "Descarga el GFS actual" "HTTPS / JSON"
        api -> datos "Lee el relieve y, en modo demo, el GFS de test.npz" "NumPy"
        api -> pesos "Carga los pesos al iniciar" "PyTorch"
        api -> cacheGfs "Lee y escribe la última descarga" "NumPy"

        cli -> openMeteo "Descarga el GFS actual" "HTTPS / JSON"
        cli -> datos "Lee el relieve" "NumPy"
        cli -> pesos "Carga los pesos" "PyTorch"
        cli -> cacheGfs "Lee y escribe la última descarga" "NumPy"

        notebook -> datos "Lee train, test y static .npz y sample_submission.csv" "NumPy / pandas"
        notebook -> pesos "Guarda modelo_s*.pt" "PyTorch"
        notebook -> kaggle "Genera submission.csv; el equipo la sube al leaderboard" "CSV"

        // ------------------------------------------------------------------
        // Relaciones · Nivel 3 (componentes de la API)
        // ------------------------------------------------------------------
        web -> servidorWeb "Se descarga: index.html, JS y CSS" "HTTP"
        web -> endpoints "GET /api/dominio, GET /api/salud, POST /api/ventana" "JSON / HTTP"
        endpoints -> datos "Lee static.npz (relieve y grilla de 3 km)" "NumPy"
        endpoints -> pronostico3km "Pide el pronóstico a 3 km de las próximas 48 h"
        endpoints -> motorRiesgo "Evalúa la ruta y arma la respuesta"
        pronostico3km -> descargaGfs "Pide el GFS actual o de una fecha pasada"
        pronostico3km -> datos "Lee test.npz (solo con VS_DEMO_GFS=1)" "NumPy"
        pronostico3km -> predictor "Baja el pronóstico de 27 km a 3 km"
        descargaGfs -> openMeteo "GET /v1/forecast (modelo gfs_global)" "HTTPS / JSON"
        descargaGfs -> cacheGfs "Reusa la descarga si tiene menos de 1 h" "NumPy"
        predictor -> unet "Si hay pesos en models/"
        predictor -> relleno "Si todavía no hay pesos"
        unet -> pesos "Carga modelo_s*.pt" "PyTorch"

        // ------------------------------------------------------------------
        // Relaciones · Nivel 3 (componentes de la web)
        // ------------------------------------------------------------------
        andinista -> mapaRuta "Hace clic para marcar los puntos"
        andinista -> editorRuta "Ajusta tiempos, altitudes y horario"
        appTsx -> mapaRuta "Pasa los puntos y su nivel de riesgo"
        appTsx -> editorRuta "Pasa la ruta y el rango de horas"
        appTsx -> clienteApi "Pide la mejor hora de salida"
        appTsx -> recomendacion "Muestra el resultado"
        appTsx -> graficoSeries "Muestra las series por punto"
        appTsx -> matrizRiesgo "Muestra el riesgo hora por hora"
        appTsx -> alternativas "Muestra otras horas de salida"
        clienteApi -> endpoints "POST /api/ventana" "JSON / HTTP"
        mapaRuta -> openTopoMap "Carga las teselas del mapa" "HTTPS"
        recomendacion -> whatsapp "Abre wa.me con el resumen" "wa.me"

        // ------------------------------------------------------------------
        // Despliegue
        // ------------------------------------------------------------------
        deploymentEnvironment "Local" {
            deploymentNode "Computadora" "Laptop del usuario, del equipo o del jurado. Solo necesita Python." "Windows / macOS / Linux" {
                deploymentNode "Navegador web" "Abre http://localhost:8000" "Chrome / Edge / Firefox" {
                    containerInstance web
                }
                deploymentNode "Python 3.10+" "Entorno virtual .venv con requirements.txt" "CPython" {
                    deploymentNode "Uvicorn" "python -m uvicorn api:app --app-dir app (puerto 8000)" "Servidor ASGI" {
                        containerInstance api
                    }
                }
                deploymentNode "Carpeta del proyecto" "hackathon-equipo/" "Sistema de archivos" {
                    containerInstance datos
                    containerInstance pesos
                    containerInstance cacheGfs
                }
            }
        }

        deploymentEnvironment "Entrenamiento" {
            deploymentNode "Kaggle Notebooks o Google Colab" "Corre el notebook de principio a fin con semillas fijas." "GPU T4" {
                containerInstance notebook
                deploymentNode "Almacenamiento del notebook" "Data oficial y salidas" "Sistema de archivos" {
                    containerInstance datos
                    containerInstance pesos
                }
            }
        }
    }

    views {

        systemContext ventanaSegura "N1-Contexto" "Nivel 1 · Contexto: quién usa Ventana Segura y con qué sistemas externos habla." {
            include *
            autoLayout lr
        }

        container ventanaSegura "N2-Contenedores" "Nivel 2 · Contenedores: las piezas que se ejecutan o guardan datos." {
            include *
            autoLayout lr
        }

        component api "N3a-Componentes-API" "Nivel 3 · Componentes del backend (carpeta app/)." {
            include *
            autoLayout lr
        }

        component web "N3b-Componentes-Web" "Nivel 3 · Componentes de la web (carpeta frontend/src/)." {
            include *
            autoLayout lr
        }

        dynamic api "Flujo-Calcular" "Qué pasa al pulsar «Calcular mejor hora de salida»." {
            web -> endpoints "1. Envía la ruta (puntos, horas de llegada) y el rango de horas de salida"
            endpoints -> pronostico3km "2. Pide el pronóstico a 3 km de las próximas 48 h"
            pronostico3km -> descargaGfs "3. Si no está en memoria, pide el GFS"
            descargaGfs -> openMeteo "4. Lo descarga solo si la caché en disco tiene más de 1 h"
            pronostico3km -> predictor "5. Pasa las ventanas t-2, t-1 y t"
            predictor -> unet "6. Predice los mapas de 3 km (o usa el relleno si no hay pesos)"
            endpoints -> motorRiesgo "7. Evalúa cada punto a su hora de llegada, ordena las horas de salida y arma el informe que vuelve a la web"
            autoLayout lr
        }

        deployment ventanaSegura "Local" "Despliegue-Local" "Cómo corre en una computadora: todo en un solo comando, en el puerto 8000." {
            include *
            autoLayout lr
        }

        deployment ventanaSegura "Entrenamiento" "Despliegue-Entrenamiento" "Dónde se entrena el modelo y se generan los pesos." {
            include *
            autoLayout lr
        }

        // Colores: paleta del producto (Beige, Buff, Tan, Ecru, Greige, Taupe)
        styles {
            element "Element" {
                color #483C32
                stroke #483C32
                fontSize 22
            }
            element "Person" {
                shape Person
                background #483C32
                color #F5F5DC
            }
            element "Equipo" {
                background #6E6258
            }
            element "Software System" {
                background #DAA06D
            }
            element "Externo" {
                background #B0A999
            }
            element "Container" {
                background #D2B48C
            }
            element "Component" {
                background #C2B280
            }
            element "Navegador" {
                shape WebBrowser
            }
            element "Archivo" {
                shape Folder
                background #F5F5DC
            }
            element "Consola" {
                shape Terminal
            }
            element "Notebook" {
                shape Window
            }
            element "Deployment Node" {
                background #F5F5DC
                color #483C32
                stroke #483C32
            }
            relationship "Relationship" {
                color #483C32
                thickness 2
                fontSize 20
            }
        }
    }
}
