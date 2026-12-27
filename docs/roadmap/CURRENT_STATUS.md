# Estado actual (2026-12-27)

## Verificado en Ableton real (Live 12.4.17 Lite, arm64, 2026-12-27)

- StudioMateProbe carga y escucha; Python 3.11.6, socket Unix operativo.
- CLI y MCP leen edición, versión, tempo, compás, transporte parado, 4 pistas, 8 escenas,
  retornos A/B y máster.
- Dispositivos y parámetros de Reverb y Delay (en retornos).
- Navegador: todas las categorías; 6 instrumentos, 18 efectos de audio, 12 MIDI, 0 plugins.
- `set_tempo` rechazado en solo lectura.
- Con un set de prueba: cambios manuales detectados (tempo 97, instrumentos), Drift + Auto Filter,
  808 Core Kit (rack de 16 cadenas), parámetros y 4 notas MIDI.
- `qwen3.5:9b` sobre la sesión real: correcto en estado, pistas, tempo y rechazo de escritura;
  inventaba nombres de notas (corregido dando el nombre calculado y repetido con éxito).
- Reconexión tras reiniciar Live, con Launchkey en la fila 1 y StudioMateProbe en la 2.
- Con la canción sonando: transporte `isPlaying` detectado, cambio manual de `Frequency` de Auto
  Filter (0,90 → 0,48), sin cortes audibles; el script no añade CPU medible (`PERFORMANCE.md`).
- Reproducción de 15 min: 767 consultas sin errores (`docs/testing/READ_PHASE_REPORT.md`).
- Al deseleccionar el script, el socket desaparece y la CLI responde `DISCONNECTED`.
- Corregido: al cambiar el script de fila quedaba sin escuchar; ahora reintenta cada 2 s (probado
  con el Live falso; el cambio de fila no se ha repetido en Live).

## Verificado solo con simulador o Live falso

- 84 pruebas; `assisted`, diario, instalador; `qwen3.5:9b` y `gemma4:12b` sobre el simulador.

## Pendiente en Ableton real

Sets grandes, sesiones de horas y texto de los parámetros tal como lo muestra Live (hoy solo el
valor interno).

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
