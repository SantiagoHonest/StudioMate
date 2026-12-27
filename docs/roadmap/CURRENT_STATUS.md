# Estado actual (2026-12-27)

## Verificado en Ableton real (Live 12.4.17 Lite, arm64, 2026-12-27)

- StudioMateProbe carga y escucha; Python 3.11.6, socket Unix operativo.
- CLI y MCP leen edición, versión, tempo, compás, transporte parado, 4 pistas, 8 escenas,
  retornos A/B y máster.
- Dispositivos y parámetros de Reverb y Delay (en retornos).
- Navegador: todas las categorías; 6 instrumentos, 18 efectos de audio, 12 MIDI, 0 plugins.
- `set_tempo` rechazado en solo lectura.

## Verificado solo con simulador o Live falso

- 83 pruebas; `assisted`, diario, instalador; `qwen3.5:9b` y `gemma4:12b` sobre el simulador.

## Pendiente en Ableton real

Instrumentos en pistas y sus parámetros, racks, clips y notas MIDI, transporte reproduciendo,
cambios manuales, reconexión y reinicio de Live, audio, consumo sin el script, Ollama.
No probados: Claude Code, Claude Desktop, Codex.

## Aviso de configuración

El script debe ir en una fila de Control Surface **libre**, con Entrada y Salida en `None`. En la
primera activación sustituyó al script del Launchkey en la fila 1.

## Notas

- `verify` necesita crear sockets Unix; en el sandbox de Claude Code fallan con
  `Operation not permitted` y hay que ejecutarlo fuera.
- Git lo gestiona el propietario (ver `AGENTS.md`). No hay commits todavía.
- `.mcp.json` no se creó: ejemplo en `examples/claude-code.mcp.json`.

## Decisiones pendientes

1. Licencia y modelo de publicación.
2. ¿Asumir 99 USD/año de Apple al distribuir?
3. ¿Seguir en Live 12 o contemplar Live 13 (sin Lite anunciada)?
