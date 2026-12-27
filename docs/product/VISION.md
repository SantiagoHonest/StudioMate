# Visión

StudioMate es un asistente local de producción musical para Ableton Live: ayuda a configurar,
entender, controlar y usar Ableton con lenguaje natural y con operaciones deterministas
reutilizables.

## Principios

Local-first · independiente del proveedor de IA y del cliente MCP · razonamiento separado de
ejecución · mínimo privilegio · sin conexión para lo local · coste obligatorio 0 € · sin Max for
Live · sin editar archivos ALS · sin bloquear el audio.

## Clientes previstos

Claude Desktop, Claude Code, Codex, Ollama (con cliente compatible), otros clientes MCP y uso sin IA.

## Usuarios

Productores con distintas ediciones de Ableton, instrumentos, controladores y preferencias. Las
preferencias personales pertenecen a perfiles externos (aún no implementados: ninguna operación
los necesita todavía). El núcleo no codifica gustos ni hardware concretos.

## Entorno de referencia inicial

macOS Apple Silicon, 16 GB, Live 12 Lite, Yamaha NP-32, Launchkey Mini MK3, IXO22. Objetivo
futuro: Windows y las ediciones Intro, Standard y Suite.

## Relación con SynthMate y MusicLens

StudioMate funciona sin ellos. Las integraciones serán adaptadores opcionales sobre
[contratos preliminares](../architecture/INTEGRATION_CONTRACTS.md).
