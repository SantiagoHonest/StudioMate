# Privacidad

- Sin cuentas, registro, correo, identificador de dispositivo, telemetría ni sincronización.
- StudioMate no abre conexiones de red.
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
usa Ollama local si no quieres que salga del equipo.

El SDK de MCP depende de `@opentelemetry/api`, que es solo la interfaz: sin un SDK de telemetría
instalado y configurado (no lo hay) no exporta nada.
