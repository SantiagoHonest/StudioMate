# Privacidad

- Sin cuentas, registro, correo, identificador de dispositivo, telemetría ni sincronización.
- StudioMate solo abre conexiones de red para el chat: a Ollama local por defecto, y a OpenAI,
  Anthropic o un servicio compatible únicamente si los activas (aceptando su coste). Un único punto
  del código hace esas llamadas (hay test).
- Las claves de API van al llavero de macOS; `providers.json` no contiene secretos.
- Las conversaciones del chat viven solo en memoria mientras la app está abierta.
- En `~/Library/Application Support/StudioMate` pueden quedar: token, `probe-status.json`
  (versión de Python, Live y errores), copias del script y, en `assisted`, el diario (ids y
  hashes) y propuestas pendientes (**contienen los nombres propuestos**; caducan).
- El simulador vive en memoria.
- `.gitignore` excluye perfiles, datos, bases, logs, `.env` y `*.local.json`. Los ejemplos del
  repositorio son genéricos.

## Qué puede recibir tu proveedor de IA

Lo que las herramientas devuelven y lo que escribas en el chat: edición, modo, tempo, compás,
nombres de pistas, escenas, clips, instrumentos, efectos y parámetros. Además, **solo cuando se
piden**: notas MIDI de un clip (`get_clip_notes`, es contenido musical tuyo) y nombres de la
biblioteca de Live (`browse_library`; `user_library` y `packs` pueden incluir nombres personales
de archivos). No se envían audio ni rutas. Con un modelo remoto, todo eso llega a su proveedor:
usa Ollama local si no quieres que salga del equipo. Para proveedores remotos eliges el nivel:
**mínimo** (transporte y capacidades), **nombres** (además pistas, escenas, dispositivos) o
**completo** (además notas MIDI).

El SDK de MCP depende de `@opentelemetry/api`, que es solo la interfaz: sin un SDK de telemetría
instalado y configurado (no lo hay) no exporta nada.
