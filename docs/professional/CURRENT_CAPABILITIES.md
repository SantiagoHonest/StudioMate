# Capacidades actuales: auditoría

Fecha: 2026-12-28. Live 12.4.17 Lite, Remote Script StudioMateProbe 0.3.0 instalado.

## Método y evidencias

La fuente de verdad es el código, no la documentación previa. Revisado:

- Contratos: `packages/contracts/src/operations.ts` (38 operaciones), `live.ts` (límites por edición).
- Núcleo: `core/src/policy.ts` (`LIVE_AUTO_ELIGIBLE`), `write-specs.ts` (`NEEDS_STOPPED`, comprobaciones previas),
  `plans.ts`, `workflows.ts`, `music.ts`.
- Remote Script: `reader.py` (lecturas), `changes.py` (mutadores permitidos), `writer.py` (emparejamiento y
  firma), `bridge.py`.
- Clientes: `mcp-server/src/start.ts` y `server.ts`, `cli/src/*`, `desktop-host/src/assistant.ts` y
  `plan-tool.ts`, interfaz en `apps/desktop`.
- Tests: `tests/live-bridge` (script real contra Live falso), `tests/unit` (simulador), pruebas manuales.
- Uso real: historial local de StudioMate Desktop del 27 y 28 de diciembre (solo operación y resultado,
  sin contenido musical) y las capturas de E1 y E2 del propietario.

El inventario completo, con evidencia por capacidad, está en [CAPABILITY_MATRIX.md](CAPABILITY_MATRIX.md) y
[capability-matrix.json](capability-matrix.json). Un test (`tests/unit/capability-matrix.test.ts`)
comprueba que la matriz cubre exactamente las operaciones del código y que nada se ejecuta solo en Live
sin estar verificado en Live.

## Qué puede leer

Las 11 lecturas están verificadas en Live real: `get_studio_state`, `get_capabilities`, `get_live_set`,
`list_tracks`, `get_track_details` (dispositivos, racks, mezcla y clips de Session), `get_device_parameters`,
`get_clip_notes`, `browse_library`, `search_library`, `get_transport_state`, `get_song_position`.

No lee: el Arrangement (clips del timeline, marcadores), el routing, la monitorización, los medidores, la
carga de CPU, los plugins instalados ni ningún audio.

## Qué puede modificar

27 operaciones de escritura, todas sin borrar ni sobrescribir material.

| Nivel de prueba | Operaciones |
| --- | --- |
| **Verificadas en Live real** (7) | `set_tempo`, `create_midi_track`, `create_empty_midi_clip`, `set_track_arm`, `load_instrument`, `add_notes_to_clip`, `fire_clip` |
| Script real contra Live falso (11) | `start_playback`, `stop_playback`, `set_track_color`, `create_scene`, `transform_clip_copy`, `duplicate_clip`, `set_clip_loop`, `set_device_parameter`, `set_track_volume`, `set_track_pan`, `set_track_mute` |
| Solo simulador (9) | `fire_scene`, `set_song_loop`, `create_audio_track`, `rename_track`, `select_track`, `duplicate_scene`, `insert_effect`, `set_track_solo`, `set_send_level` |

Excluidas por decisión, aunque la API las permitiría: borrar, editar notas existentes, deshacer y rehacer,
guardar, plugins externos.

## Qué puede proponer y qué puede ejecutar

| Cliente | Lee Live real | Cambia Live real |
| --- | --- | --- |
| StudioMate Desktop (manual o chat) | Sí | Sí, tras emparejar y aprobar (o con autorización temporal para `set_tempo`, `create_midi_track`, `create_empty_midi_clip`) |
| MCP `--adapter desktop` | Sí, a través de Desktop | Solo propone: cada cambio o `propose_plan` espera aprobación en Desktop |
| MCP o CLI `--adapter ableton` | Sí | No: el ejecutor bloquea con «This client can only read real Live» |
| MCP o CLI con simulador | — | Todo, sobre el simulador (marcado como simulado) |

Cambios que esperan a que Live esté parado (`NEEDS_STOPPED`): tempo, crear pistas, crear o duplicar
escenas, cargar instrumentos o efectos.

## Qué pueden hacer los modelos locales

Medido con Ollama y `qwen3.5:9b` (contexto de 8k, temperatura 0) en el chat interno:

| Tarea | Resultado |
| --- | --- |
| Lecturas y preguntas sobre el set | Correctas tras ajustar instrucciones; 20–50 s con carga |
| Plan de un paso (tempo) | Correcto; aprobado y aplicado en Live real |
| `prepare_session` (E1) | 3/3 en simulador; **completado en Live real** el 28-12 |
| `prepare_clip` (E2) | 3/3 en simulador; **completado en Live real** el 28-12 (instrumento, clip, notas, lanzar) |
| `propose_plan` genérico de varios pasos | 0/3 y 0/2: referencias inválidas, pasos omitidos, planes repetidos |

Conclusión: con un modelo de 9B, la fiabilidad viene de workflows deterministas de alto nivel. El modelo
solo rellena valores. Cualquier capacidad nueva destinada a modelos pequeños necesita su workflow.

## Capacidades internas que la persona todavía no tiene

- `prepare_session` y `prepare_clip` solo están en el chat interno: el MCP en modo Desktop no los expone,
  así que Claude Desktop tiene que componer el plan paso a paso.
- Las transformaciones (`transform_clip_copy`: transponer, velocidad, cuantizar, humanizar) existen, pero
  ningún workflow las usa. Desde un modelo local solo llegan a través del `propose_plan` genérico, que no
  es fiable.
- Reanudar un plan parcial y revisar un plan tras cambiar de set solo están probados contra Live falso.
- Ajustes › Controladores es un marcador sin función.

## Incoherencias detectadas

1. `docs/roadmap/CAPABILITY_MATRIX.md` daba E1 y E2 como pendientes en Live: ya están completados
   (historial del 28-12). Corregido en esta entrega.
2. `create_audio_track`, `rename_track`, `select_track`, `duplicate_scene`, `fire_scene`, `set_song_loop`,
   `insert_effect`, `set_track_solo` y `set_send_level` no tienen test con el script real. El simulador no
   prueba el código Python que los ejecuta.
3. `load_instrument` e `insert_effect` usan `browser.load_item`, que **cambia la pista seleccionada**. La
   descripción de la operación no lo dice. Desde Live 12.3 existe `Track.insert_device`, que no tiene ese
   efecto, aunque solo vale para dispositivos nativos y sin presets.
4. El esquema de notas solo admite tono, inicio, duración y velocidad. Live (desde 11.0) admite
   `probability`, `velocity_deviation` y `release_velocity`.
5. El servidor MCP se anuncia como versión `0.2.0` mientras el script es 0.3.0. Es cosmético, pero
   confunde los diagnósticos.
6. La interfaz ofrece un apartado «Controladores» que no hace nada.
7. `search_library` recorre el Browser en el hilo principal de Live. `prepare_clip` puede hacer dos
   búsquedas seguidas, lo que puede bloquear la interfaz de Live unos segundos.

## Incidente de E2 en Live real (28-12, 19:36)

El historial confirma que el plan se completó: aprobado a las 19:36:04, piano cargado a las 19:36:11,
clip, notas y lanzamiento a las 19:36:15. La persona notó:

- **Audio entrecortado.** Hipótesis principal: carga simultánea de Live (piano recién cargado, muestras
  leídas del disco al empezar a sonar) y de Ollama. A las 19:37:50 hubo otra petición al modelo mientras
  el clip sonaba. Un modelo de 9B en el mismo equipo (M5, 16 GB) compite por CPU, GPU y ancho de banda de
  memoria con el motor de audio. Con Claude Desktop la inferencia no es local, así que esa competencia
  desaparece, a cambio de que los datos del set salgan del equipo.
- **«Ableton did not answer in time».** Las lecturas de Desktop esperan 5 s. Cargar el piano ocupó el hilo
  principal de Live unos 7 s, y cualquier lectura en paralelo (estado, chat) caduca. Es un falso error. La
  mejora inmediata M0.1 de la [hoja de ruta](IMPLEMENTATION_ROADMAP.md) lo trata.

Ninguna de las dos hipótesis está medida todavía: StudioMate no lee la carga de CPU de Live
(`res.performance`, clase B).
