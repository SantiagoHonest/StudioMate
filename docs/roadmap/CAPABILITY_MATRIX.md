# Matriz de capacidades (2026-12-28)

Matriz profesional completa (153 capacidades, fuentes y casos de uso): `docs/professional/`.

Qué hace cada operación y dónde está comprobada. «Live falso» significa el Remote Script real
(Python, `changes.py` 0.3.0) contra un modelo de Live simulado en los tests del puente: prueba el
código del script, pero **no** el comportamiento de Ableton.

| Leyenda | |
| --- | --- |
| ✔ Live | Probado en Live 12.4.17 Lite real |
| ✔ falso | Probado con el script real contra Live falso |
| ✔ sim | Implementado y probado en el simulador |
| Auto | Puede recibir una autorización temporal en Live real |

## Lectura

Todas (`get_studio_state`, `get_capabilities`, `get_live_set`, `list_tracks`,
`get_track_details`, `get_device_parameters`, `get_clip_notes`, `browse_library`,
`search_library`, `get_transport_state`, `get_song_position`): ✔ Live, ✔ falso, ✔ sim.

## Cambios

| Categoría | Operación | Live | Live falso | Sim | Auto | Notas |
| --- | --- | --- | --- | --- | --- | --- |
| Transporte | `set_tempo` | ✔ (0.2.0) | ✔ | ✔ | Sí | 97 → 100 aprobado desde el chat |
| | `start_playback`, `stop_playback` | — | ✔ | ✔ | No | |
| | `fire_clip` | ✔ (0.3.0, E2) | ✔ | ✔ | No | |
| | `fire_scene`, `set_song_loop` | — | — | ✔ | No | |
| Pistas y escenas | `create_midi_track` | ✔ (0.2.0) | ✔ | ✔ | Sí | Respeta el límite de pistas de la edición |
| | `create_audio_track`, `rename_track`, `select_track`, `duplicate_scene` | — | — | ✔ | No | |
| | `set_track_arm` | ✔ (0.3.0, E1) | ✔ | ✔ | No | |
| | `set_track_color`, `create_scene` | — | ✔ | ✔ | No | |
| Clips y MIDI | `create_empty_midi_clip` | ✔ (0.2.0) | ✔ | ✔ | Sí | Solo en hueco libre (si no, CONFLICT) |
| | `add_notes_to_clip` | ✔ (0.3.0, E2) | ✔ | ✔ | No | Solo en clips sin notas; nunca edita ni borra material existente |
| | `transform_clip_copy` | — | ✔ | ✔ | No | Transporta, invierte o cambia velocidad **sobre una copia** en un hueco libre; el original queda igual (test) |
| | `duplicate_clip`, `set_clip_loop` | — | ✔ | ✔ | No | |
| Instrumentos | `load_instrument` | ✔ (0.3.0, E2) | ✔ | ✔ | No | Solo instrumentos nativos del navegador; se niega a sustituir un instrumento existente |
| | `set_device_parameter` | — | ✔ | ✔ | No | Rango del parámetro comprobado |
| Efectos | `insert_effect` | — | — | ✔ | No | Solo efectos nativos; sin plugins externos |
| Mezcla | `set_track_volume`, `set_track_pan`, `set_track_mute` | — | ✔ | ✔ | No | |
| | `set_track_solo`, `set_send_level` | — | — | ✔ | No | |
| Destructivas | — | — | — | — | — | No existe ninguna: ni borrar, ni sobrescribir, ni guardar, ni deshacer |

Toda operación nueva empieza en «Bloquear» en Live real. Pasa a «Auto» solo cuando se verifica en
Live y se añade a `LIVE_AUTO_ELIGIBLE` (`packages/core/src/policy.ts`).

## Planes

| Función | Live | Sim |
| --- | --- | --- |
| Plan del criterio de éxito (85 BPM, 4 pistas, 4 clips de 8 compases, armar Piano) | ✔ 2026-12-28 (chat interno, `qwen3.5:9b`) | ✔ (test; `qwen3.5:9b` 3/3 con `prepare_session`) |
| E2: instrumento nativo, clip nuevo con acordes y lanzarlo | ✔ 2026-12-28; audio entrecortado y aviso falso de «no responde» (ver `docs/professional/CURRENT_CAPABILITIES.md`) | ✔ (test; `qwen3.5:9b` 3/3 con `prepare_clip`) |
| Pasos sobre un clip que crea el mismo plan (notas, lanzar, bucle) | — | ✔ (se comprueban contra el plan, no contra Live) |
| Editar, excluir pasos o volver a validar invalida la aprobación (huella) | — | ✔ |
| Se detiene en el primer fallo y muestra lo hecho; no deshace solo | — | ✔ |

## Fuera de alcance por decisión

Plugins externos (VST/AU), guardar el set, borrar, sobrescribir material, deshacer o rehacer
desde StudioMate, automatización y grabación de audio.
