# Estado actual (2026-12-27)

## Hecho y verificado

- `verify`: compilación, tipos, lint, formato y 83 pruebas en verde.
- Puente de solo lectura probado de extremo a extremo (MCP y CLI → socket Unix → script real)
  **contra un Live falso**, con el Python 3.9 del sistema.
- `ableton inspect` e `install` en dry run contra la instalación real.
- Modo `assisted` y diario persistente, contra el simulador.
- Preguntas reales respondidas por `qwen3.5:9b` y `gemma4:12b` sobre el simulador.

- Instalación real verificada: 3 archivos idénticos al origen más el manifiesto; token `0600`.
- Sonda ampliada (notas MIDI, retornos, máster, racks, navegador), probada con el Live falso.

## No verificado

- Nada dentro de Ableton real: el script está **instalado** (2026-12-27) pero **aún sin activar**.
- Claude Code, Claude Desktop, Codex, ollmcp y Goose.
- Python 3.11 (el de Live), Windows, Node 22.

## Siguiente paso (necesita al propietario)

Activar el script en Live: [prueba de Ableton](../testing/ABLETON_PROBE.md).

## Notas

- `verify` necesita crear sockets Unix; en el sandbox de Claude Code fallan con
  `Operation not permitted` y hay que ejecutarlo fuera.
- Git lo gestiona el propietario (ver `AGENTS.md`). No hay commits todavía.
- `.mcp.json` no se creó: ejemplo en `examples/claude-code.mcp.json`.

## Decisiones pendientes

1. Licencia y modelo de publicación.
2. ¿Asumir 99 USD/año de Apple al distribuir?
3. ¿Seguir en Live 12 o contemplar Live 13 (sin Lite anunciada)?
