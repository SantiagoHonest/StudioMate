# Matriz profesional de capacidades

Fecha de investigación: 2026-12-28. Archivo generado por
`scripts/professional/build-matrix.mjs` a partir de `scripts/professional/*.mjs`: no se edita a
mano. La misma información, completa y estructurada, está en
[capability-matrix.json](capability-matrix.json).

## Leyenda

| Clase | Significado |
| --- | --- |
| A | Implementada y verificada |
| B | Accesible mediante interfaces disponibles |
| C | Requiere desarrollo complementario |
| D | Requiere determinados productos o ediciones |
| E | Sin solución fiable identificada |

| Estado | Significado |
| --- | --- |
| `verified-live` | Verificada en Live real |
| `implemented` | Implementada; script real probado contra Live falso |
| `simulator-only` | Implementada; probada solo en el simulador |
| `partial` | Parcial |
| `not-implemented` | No implementada |
| `excluded` | Excluida por decisión de seguridad |

Evidencia: experimental (medido en este proyecto), oficial (Ableton, Cycling ’74, Apple,
Steinberg), no oficial (terceros) o hipótesis (pendiente de prueba). Las funciones del LOM están
documentadas para Max for Live; usarlas desde un Remote Script Python exige probarlas en Live.

## Resumen

153 capacidades.

| Clase | Capacidades |
| --- | --- |
| A | 16 |
| B | 68 |
| C | 43 |
| D | 6 |
| E | 20 |

| Estado | Capacidades |
| --- | --- |
| `verified-live` | 16 |
| `implemented` | 13 |
| `simulator-only` | 21 |
| `partial` | 12 |
| `not-implemented` | 85 |
| `excluded` | 6 |

## 3.1 Sesión

| Capacidad | Estado | Clase | Ediciones | Acceso | Prioridad | Confianza |
| --- | --- | --- | --- | --- | --- | --- |
| Leer el estado de la sesión | `verified-live` | A | lite+ | Lectura | P0 | Alta |
| Crear un proyecto nuevo | `not-implemented` | E | lite+ | Escritura | P3 | Media |
| Abrir un set | `not-implemented` | C | lite+ | Escritura | P3 | Baja |
| Guardar el set | `excluded` | E | lite+ | Escritura | P3 | Media |
| Duplicar un proyecto de forma segura | `not-implemented` | C | lite+ | Escritura | P2 | Baja |
| Tempo | `verified-live` | A | lite+ | Escritura | P0 | Alta |
| Compás | `simulator-only` | B | lite+ | Escritura | P1 | Media |
| Transporte (reproducir y parar) | `implemented` | B | lite+ | Escritura | P1 | Media |
| Posición y bucle de Arrangement (lectura) | `verified-live` | A | lite+ | Lectura | P1 | Alta |
| Cuantización global de lanzamiento | `simulator-only` | B | lite+ | Escritura | P2 | Media |
| Metrónomo | `simulator-only` | B | lite+ | Escritura | P2 | Media |
| Marcadores (locators) | `simulator-only` | B | lite+ | Escritura | P1 | Media |
| Escenas: crear, duplicar y lanzar | `implemented` | B | lite+ | Escritura | P1 | Media |
| Nombre, color y tempo de escena | `partial` | B | lite+ | Escritura | P2 | Media |
| Plantillas de sesión | `partial` | C | lite+ | Escritura | P1 | Media |
| Deshacer y rehacer desde StudioMate | `excluded` | B | lite+ | Escritura | P3 | Media |
| Historial y recuperación | `implemented` | C | lite+ | Lectura y escritura | P0 | Media |

### Leer el estado de la sesión (`session.read_state`)

Tempo, compás, pistas, escenas, retornos, selección y edición de Live. Caso profesional: Situar a la IA antes de proponer cualquier cambio.

- Método principal: Remote Script (reader.py: hello, overview)
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Sin ruta ni nombre de archivo del set.
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados; [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)
- Operaciones: `get_studio_state`, `get_live_set`, `get_capabilities`

### Crear un proyecto nuevo (`session.create_project`)

Abrir un set vacío o una plantilla. Caso profesional: Empezar una sesión desde StudioMate.

- Método principal: Sin función en el LOM; gesto humano (⌘N)
- Alternativas: Abrir una plantilla .als con el sistema, tras confirmación
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: medium. Complejidad: M.
- Dependencias: —
- Limitaciones: Live pregunta si guardar el set actual; no debe automatizarse.
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)

### Abrir un set (`session.open_set`)

Cambiar de proyecto sin buscarlo a mano. Caso profesional: Saltar entre versiones de un tema.

- Método principal: Abrir el .als con el sistema (Launch Services) tras confirmación
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: medium. Complejidad: M.
- Dependencias: —
- Limitaciones: Live recarga el script y se pierde el emparejamiento (0.3.1 lo mitigaría).
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): packages/desktop-host/src/session.ts

### Guardar el set (`session.save`)

Guardar el proyecto. Caso profesional: Conservar el trabajo tras aplicar un plan.

- Método principal: Sin función de guardado en el LOM; ⌘S humano por decisión del proyecto
- Alternativas: —
- Reversibilidad: No reversible. Riesgo: high. Complejidad: M.
- Dependencias: —
- Limitaciones: Prohibido automatizarlo: es un gesto humano.
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)

### Duplicar un proyecto de forma segura (`session.duplicate_safe`)

Copia de seguridad antes de cambios grandes. Caso profesional: Probar un arreglo sin arriesgar el original.

- Método principal: Tras «Guardar como» humano, copiar la carpeta a una ruta aprobada
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: Política de carpetas aprobadas
- Limitaciones: Sin acceso arbitrario a archivos: solo carpetas que la persona autorice.
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): packages/desktop-host/src/session.ts

### Tempo (`session.tempo`)

Leer y cambiar el BPM. Caso profesional: Preparar la sesión a 85 BPM (E1).

- Método principal: Song.tempo (changes.py: set_tempo)
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Solo con el transporte parado (decisión de seguridad).
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados; [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)
- Operaciones: `set_tempo`, `get_transport_state`

### Compás (`session.time_signature`)

Cambiar el compás del set. Caso profesional: Sesiones en 6/8 o 7/8.

- Método principal: Song.signature_numerator / signature_denominator
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Probado en el simulador y contra Live falso con el Remote Script 0.4 (sin instalar): pendiente de verificar en Live. Requiere el transporte parado.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit); [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)
- Operaciones: `set_time_signature`

### Transporte (reproducir y parar) (`session.transport`)

Arrancar y parar Live. Caso profesional: Escuchar un cambio recién aplicado.

- Método principal: Song.start_playing / stop_playing
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Probado con el script real contra Live falso; falta Live real.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)
- Operaciones: `start_playback`, `stop_playback`

### Posición y bucle de Arrangement (lectura) (`session.position`)

Dónde está la reproducción. Caso profesional: Ubicar una sección.

- Método principal: Song.current_song_time, loop_start, loop_length
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados
- Operaciones: `get_song_position`

### Cuantización global de lanzamiento (`session.global_quantization`)

Rejilla a la que entran clips y escenas. Caso profesional: Lanzamientos a compás en directo.

- Método principal: Song.clip_trigger_quantization
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Probado en el simulador y contra Live falso con el Remote Script 0.4 (sin instalar): pendiente de verificar en Live.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit); [Live Object Model: índice (Cycling ’74)](https://docs.cycling74.com/apiref/lom/)
- Operaciones: `set_launch_quantization`, `get_session_settings`

### Metrónomo (`session.metronome`)

Activar o desactivar el clic. Caso profesional: Grabar una toma con referencia.

- Método principal: Song.metronome
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Probado en el simulador y contra Live falso con el Remote Script 0.4 (sin instalar): pendiente de verificar en Live.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit); [Live Object Model: índice (Cycling ’74)](https://docs.cycling74.com/apiref/lom/)
- Operaciones: `set_metronome`

### Marcadores (locators) (`session.locators`)

Marcar y saltar entre secciones. Caso profesional: Señalar intro, estribillo y puente.

- Método principal: Song.cue_points, set_or_delete_cue, jump_to_next_cue
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: Probado en el simulador y contra Live falso con el Remote Script 0.4 (sin instalar): pendiente de verificar en Live. set_or_delete_cue borraría un marcador existente: solo se llama si no hay ninguno en ese compás, y la posición se restaura.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit); [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)
- Operaciones: `add_locator`

### Escenas: crear, duplicar y lanzar (`session.scenes`)

Organizar ideas por escenas. Caso profesional: Pasar un loop a varias escenas.

- Método principal: Song.create_scene, duplicate_scene, Scene.fire
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: create_scene probado contra Live falso; duplicate_scene y fire_scene solo en el simulador.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit); [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)
- Operaciones: `create_scene`, `duplicate_scene`, `fire_scene`

### Nombre, color y tempo de escena (`session.scene_props`)

Etiquetar escenas. Caso profesional: Escenas legibles en directo.

- Método principal: Scene.name, Scene.color, Scene.tempo
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Probado en el simulador y contra Live falso con el Remote Script 0.4 (sin instalar): pendiente de verificar en Live. Solo el nombre; color y tempo de escena no.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit); [Live Object Model: índice (Cycling ’74)](https://docs.cycling74.com/apiref/lom/)
- Operaciones: `rename_scene`

### Plantillas de sesión (`session.templates`)

Preparar una sesión tipo con una frase. Caso profesional: E1: 85 BPM, cuatro pistas, clips de 8 compases.

- Método principal: Workflows deterministas (prepare_session) en lugar de archivos .als
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: E1 verificado en Live; prepare_template (4 plantillas, 8 perfiles) solo en el simulador. Plantillas declarativas: guardarlas como .als es un paso en Live.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados; packages/core/src/workflows.ts y music.ts
- Operaciones: `create_midi_track`, `create_audio_track`, `load_instrument`, `create_empty_midi_clip`, `set_track_arm`, `set_tempo`, `rename_scene`

### Deshacer y rehacer desde StudioMate (`session.undo`)

Volver atrás. Caso profesional: Descartar un cambio.

- Método principal: Song.undo / redo
- Alternativas: —
- Reversibilidad: No reversible. Riesgo: high. Complejidad: M.
- Dependencias: —
- Limitaciones: Excluido: también deshace gestos humanos. ⌘Z queda en manos de la persona.
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)

### Historial y recuperación (`session.history`)

Qué se hizo, qué falló y qué falta. Caso profesional: Retomar un plan tras cambiar de set.

- Método principal: Historial local, verificación del efecto y reanudación de planes
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: No restaura estados anteriores: describe, verifica y continúa.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): packages/desktop-host/src/session.ts; Script real contra Live falso (tests/live-bridge); Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados

## 3.2 Pistas y routing

| Capacidad | Estado | Clase | Ediciones | Acceso | Prioridad | Confianza |
| --- | --- | --- | --- | --- | --- | --- |
| Leer pistas, dispositivos y mezcla | `verified-live` | A | lite+ | Lectura | P0 | Alta |
| Crear pistas MIDI | `verified-live` | A | lite+ | Escritura | P0 | Alta |
| Crear pistas de audio | `simulator-only` | B | lite+ | Escritura | P1 | Media |
| Duplicar pistas | `not-implemented` | B | lite+ | Escritura | P2 | Media |
| Agrupar y desagrupar | `not-implemented` | E | lite+ | Escritura | P3 | Media |
| Reordenar pistas | `not-implemented` | E | lite+ | Escritura | P3 | Media |
| Renombrar pistas | `simulator-only` | B | lite+ | Escritura | P1 | Media |
| Colores de pista | `implemented` | B | lite+ | Escritura | P2 | Media |
| Routing MIDI y de audio | `partial` | B | lite+ | Escritura | P1 | Media |
| Monitorización (In / Auto / Off) | `simulator-only` | B | lite+ | Escritura | P2 | Baja |
| Armar pistas | `verified-live` | A | lite+ | Escritura | P0 | Alta |
| Seleccionar pista | `simulator-only` | B | lite+ | Escritura | P1 | Media |
| Solo y mute | `implemented` | B | lite+ | Escritura | P1 | Media |
| Volumen y panorama | `implemented` | B | lite+ | Escritura | P1 | Media |
| Envíos | `simulator-only` | B | lite+ | Escritura | P1 | Media |
| Crear retornos | `not-implemented` | B | lite+ | Escritura | P2 | Media |
| Congelar | `not-implemented` | E | lite+ | Escritura | P3 | Media |
| Consolidar y bounce | `not-implemented` | E | lite+ | Escritura | P3 | Media |
| Buses y sidechain | `not-implemented` | B | lite+ | Escritura | P2 | Baja |
| Borrar pistas | `excluded` | B | lite+ | Escritura | P3 | Media |

### Leer pistas, dispositivos y mezcla (`tracks.read`)

Nombres, tipos, dispositivos, clips y mezcla de cada pista. Caso profesional: Entender un proyecto antes de tocarlo.

- Método principal: reader.py: tracks, track
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados
- Operaciones: `list_tracks`, `get_track_details`

### Crear pistas MIDI (`tracks.create_midi`)

Pista MIDI nueva con nombre. Caso profesional: Piano, Bajo, Pulso y Atmósfera (E1).

- Método principal: Song.create_midi_track
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Respeta las 8 pistas de Lite (CONFLICT registrado en Live real).
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados
- Operaciones: `create_midi_track`

### Crear pistas de audio (`tracks.create_audio`)

Pista de audio nueva. Caso profesional: Grabar voz o remuestrear.

- Método principal: Song.create_audio_track
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Simulador y tests unitarios (tests/unit); [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)
- Operaciones: `create_audio_track`

### Duplicar pistas (`tracks.duplicate`)

Copia completa de una pista. Caso profesional: Probar otro procesado sin perder el original.

- Método principal: Song.duplicate_track
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)

### Agrupar y desagrupar (`tracks.group`)

Crear Group Tracks. Caso profesional: Bus de batería.

- Método principal: El LOM solo expone is_grouped, group_track y fold_state
- Alternativas: Gesto humano ⌘G guiado; Bus con retorno y envíos
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)

### Reordenar pistas (`tracks.reorder`)

Cambiar el orden. Caso profesional: Ordenar un proyecto grande.

- Método principal: Sin función para mover pistas en el LOM
- Alternativas: Crear en el orden correcto desde el plan
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)

### Renombrar pistas (`tracks.rename`)

Nombre nuevo. Caso profesional: Ordenar un proyecto heredado.

- Método principal: Track.name
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Nombrar al crear sí está verificado en Live (E1); renombrar después, solo en el simulador.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Simulador y tests unitarios (tests/unit); Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados
- Operaciones: `rename_track`

### Colores de pista (`tracks.color`)

Color de la paleta de Live. Caso profesional: Código de colores por familia.

- Método principal: Track.color
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge)
- Operaciones: `set_track_color`

### Routing MIDI y de audio (`tracks.routing`)

Entradas y salidas de cada pista. Caso profesional: Resolver «no suena» o «no graba».

- Método principal: Track.input/output_routing_type y _channel, available_*
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: medium. Complejidad: M.
- Dependencias: —
- Limitaciones: Probado en el simulador y contra Live falso con el Remote Script 0.4 (sin instalar): pendiente de verificar en Live. Solo lectura; cambiar el routing no está implementado.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit); [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)
- Operaciones: `get_track_routing`

### Monitorización (In / Auto / Off) (`tracks.monitoring`)

Modo de escucha de la entrada. Caso profesional: Evitar ecos al grabar.

- Método principal: Track.current_monitoring_state
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Probado en el simulador y contra Live falso con el Remote Script 0.4 (sin instalar): pendiente de verificar en Live.
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit); [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)
- Operaciones: `set_track_monitoring`

### Armar pistas (`tracks.arm`)

Preparar una pista para tocar o grabar. Caso profesional: Piano listo para tocar (E1).

- Método principal: Track.arm
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados
- Operaciones: `set_track_arm`

### Seleccionar pista (`tracks.select`)

Pista activa en Live. Caso profesional: Que el teclado toque esa pista.

- Método principal: Song.View.selected_track
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Simulador y tests unitarios (tests/unit)
- Operaciones: `select_track`

### Solo y mute (`tracks.mute_solo`)

Silenciar o aislar. Caso profesional: Comparar elementos.

- Método principal: Track.mute, Track.solo
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Mute probado contra Live falso; solo, únicamente en el simulador.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit)
- Operaciones: `set_track_mute`, `set_track_solo`

### Volumen y panorama (`tracks.volume_pan`)

Fader en dB y panorama. Caso profesional: Equilibrio inicial.

- Método principal: MixerDevice.volume, panning
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge)
- Operaciones: `set_track_volume`, `set_track_pan`

### Envíos (`tracks.sends`)

Nivel de envío a retornos. Caso profesional: Reverb compartida.

- Método principal: MixerDevice.sends
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Simulador y tests unitarios (tests/unit)
- Operaciones: `set_send_level`

### Crear retornos (`tracks.returns`)

Pista de retorno nueva. Caso profesional: Delay o compresión paralela.

- Método principal: Song.create_return_track
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Lite e Intro: máximo 2 retornos.
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/); [Ableton Live Lite: características](https://www.ableton.com/en/products/live-lite/features/)

### Congelar (`tracks.freeze`)

Congelar para ahorrar CPU. Caso profesional: Liberar CPU en sets grandes.

- Método principal: Solo lectura: is_frozen y can_be_frozen
- Alternativas: Gesto humano guiado
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)

### Consolidar y bounce (`tracks.bounce`)

Pasar a audio una pista. Caso profesional: Fijar un sonido antes de mezclar.

- Método principal: Bounce Track in Place / to New Track (12.2+) solo por menú
- Alternativas: Remuestreo en tiempo real a una pista de audio (B)
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/); [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)

### Buses y sidechain (`tracks.buses_sidechain`)

Preparar buses y bombeo. Caso profesional: Bombo que comprime el bajo.

- Método principal: Retornos y envíos; entrada sidechain del Compressor por su routing
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: medium. Complejidad: M.
- Dependencias: —
- Limitaciones: El sidechain por API no está verificado; agrupar no es posible por API.
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): [Live Object Model: índice (Cycling ’74)](https://docs.cycling74.com/apiref/lom/)

### Borrar pistas (`tracks.delete`)

Eliminar una pista. Caso profesional: Limpiar un proyecto.

- Método principal: Song.delete_track
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: high. Complejidad: M.
- Dependencias: —
- Limitaciones: Excluido por diseño: StudioMate nunca borra.
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)

## 3.3 MIDI avanzado

| Capacidad | Estado | Clase | Ediciones | Acceso | Prioridad | Confianza |
| --- | --- | --- | --- | --- | --- | --- |
| Crear clips MIDI | `verified-live` | A | lite+ | Escritura | P0 | Alta |
| Leer notas | `verified-live` | A | lite+ | Lectura | P0 | Alta |
| Escribir notas en un clip vacío | `verified-live` | A | lite+ | Escritura | P0 | Alta |
| Progresión de acordes en un clip nuevo | `verified-live` | A | lite+ | Escritura | P0 | Alta |
| Editar notas existentes | `excluded` | B | lite+ | Escritura | P2 | Media |
| Velocidad y duración | `partial` | B | lite+ | Escritura | P1 | Media |
| Probabilidad y expresividad por nota | `not-implemented` | B | lite+ | Escritura | P1 | Media |
| Variaciones de un clip | `partial` | C | lite+ | Escritura | P1 | Media |
| Cuantización | `implemented` | B | lite+ | Escritura | P1 | Media |
| Groove | `not-implemented` | B | lite+ | Escritura | P2 | Media |
| Swing | `not-implemented` | C | lite+ | Escritura | P1 | Media |
| Humanización | `implemented` | B | lite+ | Escritura | P1 | Media |
| Transposición | `implemented` | B | lite+ | Escritura | P1 | Media |
| Inversiones y voicings | `partial` | C | lite+ | Escritura | P1 | Media |
| Conducción de voces | `not-implemented` | C | lite+ | Escritura | P1 | Baja |
| MPE | `not-implemented` | E | lite+ | Escritura | P3 | Baja |
| Transformaciones MIDI (estilo MIDI Tools) | `not-implemented` | C | lite+ | Escritura | P2 | Media |
| Bucle de clip | `implemented` | B | lite+ | Escritura | P1 | Media |
| Duplicar clips | `implemented` | B | lite+ | Escritura | P1 | Media |
| Duplicar el bucle de un clip | `excluded` | B | lite+ | Escritura | P2 | Media |
| Overdub y grabación en Session | `not-implemented` | B | lite+ | Escritura | P2 | Media |
| Capture MIDI (grabación retrospectiva) | `simulator-only` | B | lite+ | Escritura | P1 | Media |
| Grabación de longitud fija | `not-implemented` | B | lite+ | Escritura | P2 | Media |

### Crear clips MIDI (`midi.create_clip`)

Clip vacío en un hueco libre. Caso profesional: Clips de 8 compases (E1).

- Método principal: ClipSlot.create_clip
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados
- Operaciones: `create_empty_midi_clip`

### Leer notas (`midi.read_notes`)

Notas con nombre, tiempo y velocidad. Caso profesional: Analizar una melodía.

- Método principal: Clip.get_notes_extended
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados; [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)
- Operaciones: `get_clip_notes`

### Escribir notas en un clip vacío (`midi.write_new_notes`)

Notas nuevas sin tocar material existente. Caso profesional: Progresión de acordes (E2).

- Método principal: Clip.add_new_notes
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados; [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)
- Operaciones: `add_notes_to_clip`

### Progresión de acordes en un clip nuevo (`midi.chord_progression`)

De «C Am F G» a un clip que suena. Caso profesional: E2 en Live real.

- Método principal: Workflow prepare_clip: acordes → notas en el núcleo
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: Voicings en posición fundamental.
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados; packages/core/src/workflows.ts y music.ts
- Operaciones: `load_instrument`, `create_empty_midi_clip`, `add_notes_to_clip`, `fire_clip`

### Editar notas existentes (`midi.edit_existing`)

Mover, borrar o cambiar notas ya escritas. Caso profesional: Corregir una nota.

- Método principal: Clip.apply_note_modifications / remove_notes_extended (Live 11+)
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: medium. Complejidad: M.
- Dependencias: —
- Limitaciones: Excluido: nunca se edita material existente; se trabaja sobre copias.
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)

### Velocidad y duración (`midi.velocity_duration`)

Dinámica y articulación. Caso profesional: Suavizar un patrón.

- Método principal: transform_clip_copy (velocidad); duración sin implementar
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge)
- Operaciones: `transform_clip_copy`

### Probabilidad y expresividad por nota (`midi.probability`)

Notas que a veces suenan, velocidad variable. Caso profesional: Hi-hats vivos.

- Método principal: Campos probability, velocity_deviation y release_velocity de add_new_notes
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Las notas de versión dicen que Chance no está en todas las ediciones; el esquema de notas de StudioMate no tiene estos campos.
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/); [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/)

### Variaciones de un clip (`midi.variations`)

Versiones A/B/C de un patrón. Caso profesional: Variación rítmica para el puente.

- Método principal: Transformaciones deterministas en el núcleo, escritas en copias
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge)
- Operaciones: `transform_clip_copy`, `duplicate_clip`

### Cuantización (`midi.quantize`)

Ajustar a rejilla. Caso profesional: Limpiar una toma.

- Método principal: En el núcleo sobre una copia; alternativa Clip.quantize in situ
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)
- Operaciones: `transform_clip_copy`

### Groove (`midi.groove`)

Aplicar grooves del Groove Pool. Caso profesional: Swing MPC en la batería.

- Método principal: Song.groove_pool, Clip.groove (Live 11+)
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/); [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)

### Swing (`midi.swing`)

Retrasar contratiempos. Caso profesional: Groove de hip-hop.

- Método principal: Swing determinista en copias; Song.swing_amount afecta a Clip.quantize
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)

### Humanización (`midi.humanize`)

Pequeñas variaciones de tiempo y velocidad. Caso profesional: Quitar rigidez.

- Método principal: transform_clip_copy (semilla fija)
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge)
- Operaciones: `transform_clip_copy`

### Transposición (`midi.transpose`)

Subir o bajar semitonos. Caso profesional: Cambiar de tonalidad.

- Método principal: transform_clip_copy
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge)
- Operaciones: `transform_clip_copy`

### Inversiones y voicings (`midi.inversions`)

Elegir inversiones y registro. Caso profesional: Acordes que no saltan.

- Método principal: music.ts: acordes en posición fundamental
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): packages/core/src/workflows.ts y music.ts

### Conducción de voces (`midi.voice_leading`)

Mínimo movimiento entre acordes. Caso profesional: Progresión con voice leading.

- Método principal: Motor de voicing en el núcleo o contrato con ChordLeading
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: L.
- Dependencias: ChordLeading (sin contrato todavía)
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): packages/core/src/workflows.ts y music.ts

### MPE (`midi.mpe`)

Pitch bend, slide y presión por nota. Caso profesional: Pads expresivos.

- Método principal: add_new_notes no incluye expresiones MPE por nota
- Alternativas: Transformaciones MPE de MIDI Tools (interfaz, 12.1+)
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/); [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/)

### Transformaciones MIDI (estilo MIDI Tools) (`midi.tools`)

Arpegiar, strum, ornamentar, recombinar. Caso profesional: Generar ideas sobre una copia.

- Método principal: Transformaciones propias en el núcleo; los MIDI Tools de Live no tienen API conocida
- Alternativas: MIDI Tools de Max for Live propios (Suite)
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/)

### Bucle de clip (`midi.loop`)

Inicio y fin del bucle. Caso profesional: Loop de 2 compases dentro de un clip de 8.

- Método principal: Clip.loop_start / loop_end
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge)
- Operaciones: `set_clip_loop`

### Duplicar clips (`midi.duplicate_clip`)

Copia a un hueco libre. Caso profesional: Base para una variación.

- Método principal: ClipSlot.duplicate_clip_to
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge)
- Operaciones: `duplicate_clip`

### Duplicar el bucle de un clip (`midi.duplicate_loop`)

Doblar la longitud del clip con su contenido. Caso profesional: Pasar de 4 a 8 compases.

- Método principal: Clip.duplicate_loop
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: Modifica el clip: hoy solo sería aceptable sobre una copia.
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)

### Overdub y grabación en Session (`midi.overdub`)

Grabar encima o en un clip nuevo. Caso profesional: Capas de percusión en vivo.

- Método principal: Song.overdub, session_record, trigger_session_record
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: medium. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)

### Capture MIDI (grabación retrospectiva) (`midi.capture`)

Recuperar lo que se tocó sin grabar. Caso profesional: No perder una idea improvisada.

- Método principal: Song.capture_midi(destino), can_capture_midi
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Probado en el simulador y contra Live falso con el Remote Script 0.4 (sin instalar): pendiente de verificar en Live. Solo a clips nuevos de Session; se rechaza si una pista armada reproduce un clip (Live añadiría las notas a ese clip).
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit); [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)
- Operaciones: `capture_midi`

### Grabación de longitud fija (`midi.fixed_length`)

Grabar exactamente N compases. Caso profesional: Loops de 4 compases.

- Método principal: Song.trigger_session_record(record_length)
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: medium. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)

## 3.4 Edición de audio

| Capacidad | Estado | Clase | Ediciones | Acceso | Prioridad | Confianza |
| --- | --- | --- | --- | --- | --- | --- |
| Importar audio | `simulator-only` | B | lite+ | Escritura | P1 | Media |
| Recorte (marcadores de clip) | `partial` | B | lite+ | Escritura | P2 | Media |
| Fades | `not-implemented` | E | lite+ | Escritura | P3 | Baja |
| Warp y modo de warp | `not-implemented` | B | lite+ | Escritura | P2 | Media |
| Warp markers | `not-implemented` | B | lite+ | Escritura | P2 | Media |
| Transposición y pitch shifting | `not-implemented` | B | lite+ | Escritura | P2 | Media |
| Time stretching | `not-implemented` | B | lite+ | Escritura | P2 | Media |
| Invertir (reverse) | `not-implemented` | E | lite+ | Escritura | P3 | Baja |
| Consolidar | `not-implemented` | E | lite+ | Escritura | P3 | Media |
| Normalización y ganancia de clip | `not-implemented` | C | lite+ | Escritura | P2 | Media |
| Remuestreo | `not-implemented` | B | lite+ | Escritura | P2 | Media |
| Detección de transitorios | `not-implemented` | C | lite+ | Escritura | P3 | Baja |
| Slicing | `not-implemented` | D | standard+ | Escritura | P3 | Media |
| Convertir en instrumento sampleado | `not-implemented` | B | lite+ | Escritura | P2 | Media |
| Procesamiento externo local | `not-implemented` | C | lite+ | Escritura | P3 | Baja |
| Separación de stems | `not-implemented` | D | suite | Escritura | P3 | Media |
| Audio a MIDI | `not-implemented` | D | standard+ | Escritura | P3 | Media |

### Importar audio (`audio.import`)

Traer un archivo a un clip. Caso profesional: Importar stems de SynthMate.

- Método principal: Track.create_audio_clip(ruta, posición) en el Arrangement, sin Warp
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: medium. Complejidad: M.
- Dependencias: Carpeta de importaciones de StudioMate
- Limitaciones: Probado en el simulador y contra Live falso con el Remote Script 0.5 (sin instalar): pendiente de verificar en Live. Solo archivos de ~/Music/StudioMate/Imports/<importación>/ (el script construye la ruta y la comprueba); solo lo propone el importador de Desktop.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit); [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)
- Operaciones: `import_audio_clip`

### Recorte (marcadores de clip) (`audio.trim`)

Elegir el fragmento útil. Caso profesional: Quitar el silencio inicial.

- Método principal: Clip.start_marker, end_marker, loop_start, loop_end
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: Solo el bucle está implementado; modifica el clip.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)
- Operaciones: `set_clip_loop`

### Fades (`audio.fades`)

Fundidos de entrada y salida. Caso profesional: Evitar clics.

- Método principal: Sin API conocida para fades de clip
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)

### Warp y modo de warp (`audio.warp`)

Ajustar audio al tempo. Caso profesional: Loop a 85 BPM.

- Método principal: Clip.warping, warp_mode (0–6)
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)

### Warp markers (`audio.warp_markers`)

Anclar tiempos. Caso profesional: Corregir una toma desfasada.

- Método principal: Clip.add_warp_marker, move_warp_marker, remove_warp_marker
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)

### Transposición y pitch shifting (`audio.transpose`)

Cambiar la altura del audio. Caso profesional: Ajustar un sample a la tonalidad.

- Método principal: Clip.pitch_coarse (-48..48), pitch_fine
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)

### Time stretching (`audio.time_stretch`)

Cambiar la duración sin cambiar el tono. Caso profesional: Encajar un loop.

- Método principal: Warp: el audio sigue el tempo del set
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)

### Invertir (reverse) (`audio.reverse`)

Audio al revés. Caso profesional: Efectos de transición.

- Método principal: Sin API conocida
- Alternativas: Proceso local del archivo y reimportación (C)
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)

### Consolidar (`audio.consolidate`)

Unir clips en uno. Caso profesional: Fijar una edición.

- Método principal: Solo por menú
- Alternativas: Bounce (gesto humano)
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/)

### Normalización y ganancia de clip (`audio.normalize`)

Nivel de pico o sonoridad objetivo. Caso profesional: Igualar samples.

- Método principal: Medir el archivo localmente y ajustar Clip.gain
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Documentación oficial): [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/); [libebur128 (MIT): EBU R128 y true peak](https://github.com/jiixyj/libebur128)

### Remuestreo (`audio.resampling`)

Grabar la salida de Live en una pista. Caso profesional: Congelar una idea sonora.

- Método principal: Entrada «Resampling» de una pista de audio y grabación
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: medium. Complejidad: M.
- Dependencias: —
- Limitaciones: En tiempo real; ocupa una pista (límite de Lite).
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)

### Detección de transitorios (`audio.transients`)

Encontrar golpes. Caso profesional: Trocear un loop.

- Método principal: Análisis propio sobre el archivo
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Hipótesis): [libebur128 (MIT): EBU R128 y true peak](https://github.com/jiixyj/libebur128)

### Slicing (`audio.slicing`)

Trocear audio en pads. Caso profesional: Rehacer un break.

- Método principal: «Slice to New MIDI Track» (menú) o modo Slice de Simpler
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: Audio-slicing no está en Intro (tabla de Live 13); sin dato para Lite.
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Ableton: comparar ediciones (tabla de Live 13)](https://www.ableton.com/en/live/compare-editions/)

### Convertir en instrumento sampleado (`audio.to_sampler`)

Un sample tocable con el teclado. Caso profesional: Pad a partir de una grabación.

- Método principal: Track.insert_device("Simpler") (12.3+) y SimplerDevice.replace_sample (12.4)
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/); [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)

### Procesamiento externo local (`audio.external_processing`)

Efectos que Live no tiene. Caso profesional: Reverse o limpieza.

- Método principal: Proceso local sin red sobre archivos aprobados y reimportación
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Hipótesis): packages/desktop-host/src/session.ts

### Separación de stems (`audio.stem_separation`)

Voz, batería, bajo y resto. Caso profesional: Estudiar una referencia.

- Método principal: Separación integrada (12.3+), por menú
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: Sin API conocida; solo Suite.
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/)

### Audio a MIDI (`audio.to_midi`)

Melodía o armonía de un audio. Caso profesional: Transcribir una idea cantada.

- Método principal: Comando de menú
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Ableton: comparar ediciones (tabla de Live 13)](https://www.ableton.com/en/live/compare-editions/)

## 3.5 Arrangement

| Capacidad | Estado | Clase | Ediciones | Acceso | Prioridad | Confianza |
| --- | --- | --- | --- | --- | --- | --- |
| Leer el timeline | `not-implemented` | B | lite+ | Lectura | P1 | Media |
| Leer notas de clips de Arrangement | `not-implemented` | B | lite+ | Lectura | P1 | Media |
| Crear clips en Arrangement | `simulator-only` | B | lite+ | Escritura | P1 | Media |
| Session → Arrangement | `not-implemented` | B | lite+ | Escritura | P1 | Media |
| Duplicar secciones | `not-implemented` | C | lite+ | Escritura | P2 | Media |
| Loop de Arrangement | `simulator-only` | B | lite+ | Escritura | P1 | Media |
| Transiciones | `not-implemented` | C | lite+ | Escritura | P3 | Baja |
| Arrangement → Session | `not-implemented` | E | lite+ | Escritura | P3 | Baja |
| Arreglo completo desde escenas | `not-implemented` | C | lite+ | Escritura | P2 | Media |
| Grabar la sesión en Arrangement | `not-implemented` | B | lite+ | Escritura | P3 | Media |

### Leer el timeline (`arr.read_timeline`)

Qué suena y dónde. Caso profesional: Mapa del tema.

- Método principal: Track.arrangement_clips (11+), Song.cue_points, song_length
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/); [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)

### Leer notas de clips de Arrangement (`arr.read_notes`)

Contenido MIDI del timeline. Caso profesional: Analizar un arreglo.

- Método principal: Clip.get_notes_extended sobre arrangement_clips
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)

### Crear clips en Arrangement (`arr.create_clips`)

Escribir directamente en el timeline. Caso profesional: Bajo en la sección B.

- Método principal: Track.create_midi_clip(inicio, duración) (12.1.10+), create_audio_clip; Track.arrangement_clips
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: Probado en el simulador y contra Live falso con el Remote Script 0.5 (sin instalar): pendiente de verificar en Live. Solo donde la pista no tiene clip; el clip nace con sus notas (hasta 8192).
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit); [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/); [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)
- Operaciones: `import_midi_clip`, `get_arrangement_clips`

### Session → Arrangement (`arr.session_to_arrangement`)

Pasar ideas al timeline. Caso profesional: Montar un borrador de arreglo.

- Método principal: Track.duplicate_clip_to_arrangement(clip, tiempo)
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: Fallos corregidos en 12.3 y 12.4: exigir Live 12.4 o superior.
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/); [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/)

### Duplicar secciones (`arr.duplicate_section`)

Repetir 8 compases. Caso profesional: Doblar un estribillo.

- Método principal: duplicate_clip_to_arrangement por pista y rango
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)

### Loop de Arrangement (`arr.loop`)

Repetir una región. Caso profesional: Trabajar el estribillo en bucle.

- Método principal: Song.loop, loop_start, loop_length
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Simulador y tests unitarios (tests/unit)
- Operaciones: `set_song_loop`

### Transiciones (`arr.transitions`)

Subidas, cortes y rellenos. Caso profesional: Paso al estribillo.

- Método principal: Workflow: clips nuevos y envolventes de clip
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)

### Arrangement → Session (`arr.arrangement_to_session`)

Volver a Session desde el timeline. Caso profesional: Rescatar una idea para directo.

- Método principal: Sin función conocida para copiar un clip de Arrangement a un hueco
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)

### Arreglo completo desde escenas (`arr.full_arrangement`)

Intro, versos y estribillos en el timeline. Caso profesional: Pasar de loop a canción.

- Método principal: Workflow determinista sobre duplicate_clip_to_arrangement y marcadores
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: L.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)

### Grabar la sesión en Arrangement (`arr.record_performance`)

Grabar una interpretación de escenas. Caso profesional: Arreglo improvisado.

- Método principal: Song.record_mode y lanzamiento de escenas
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: medium. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)

## 3.6 Instrumentos y plugins

| Capacidad | Estado | Clase | Ediciones | Acceso | Prioridad | Confianza |
| --- | --- | --- | --- | --- | --- | --- |
| Navegar y buscar en el Browser | `verified-live` | A | lite+ | Lectura | P0 | Alta |
| Enumerar dispositivos y parámetros | `verified-live` | A | lite+ | Lectura | P0 | Alta |
| Enumerar plugins | `not-implemented` | B | lite+ | Lectura | P1 | Media |
| Packs | `not-implemented` | B | lite+ | Lectura | P2 | Media |
| Cargar instrumentos y presets nativos | `verified-live` | A | lite+ | Escritura | P0 | Alta |
| Cargar efectos nativos | `simulator-only` | B | lite+ | Escritura | P0 | Media |
| Cargar VST3 y AU | `excluded` | B | lite+ | Escritura | P2 | Media |
| Guardar presets | `not-implemented` | E | lite+ | Escritura | P3 | Baja |
| Leer Racks y cadenas | `verified-live` | A | lite+ | Lectura | P1 | Alta |
| Construir Racks y cadenas | `not-implemented` | B | lite+ | Escritura | P2 | Media |
| Drum Racks | `not-implemented` | B | lite+ | Escritura | P2 | Media |
| Macros | `implemented` | B | lite+ | Escritura | P1 | Media |
| Variaciones de macros | `not-implemented` | B | lite+ | Escritura | P3 | Baja |
| Parámetros internos | `implemented` | B | lite+ | Escritura | P1 | Media |
| Restaurar estados | `not-implemented` | C | lite+ | Escritura | P1 | Media |
| Program Change | `not-implemented` | E | lite+ | Escritura | P3 | Baja |
| Adaptador de Surge XT | `not-implemented` | C | lite+ | Escritura | P2 | Media |

### Navegar y buscar en el Browser (`inst.browse`)

Instrumentos, sonidos, efectos y kits nativos. Caso profesional: Encontrar un piano.

- Método principal: Application.browser (recorrido acotado)
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: La búsqueda recorre el Browser en el hilo principal de Live: puede tardar.
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados
- Operaciones: `browse_library`, `search_library`

### Enumerar dispositivos y parámetros (`inst.devices_read`)

Cadena de cada pista con racks. Caso profesional: Saber qué suena y cómo.

- Método principal: Track.devices, Device.parameters
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados
- Operaciones: `get_device_parameters`

### Enumerar plugins (`inst.plugins_list`)

Qué VST3/AU hay. Caso profesional: Proponer con lo que la persona tiene.

- Método principal: Application.browser.plugins (lectura)
- Alternativas: Nombres de bundles en las carpetas estándar de plugins (C)
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: índice (Cycling ’74)](https://docs.cycling74.com/apiref/lom/); Inspección local de solo lectura (2026-12-28): macOS 27.2, M5, 16 GB, Surge XT

### Packs (`inst.packs`)

Contenido instalado por Pack. Caso profesional: Saber qué sonidos hay.

- Método principal: Application.browser.packs (lectura)
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: índice (Cycling ’74)](https://docs.cycling74.com/apiref/lom/)

### Cargar instrumentos y presets nativos (`inst.load_native`)

Instrumento o preset nativo en una pista sin instrumento. Caso profesional: Piano nativo (E2).

- Método principal: Browser.load_item (changes.py: load_device)
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: Cambia la pista seleccionada; nunca sustituye; carga de 5–8 s con pianos grandes.
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados
- Operaciones: `load_instrument`

### Cargar efectos nativos (`inst.load_effect`)

Efecto al final de la cadena. Caso profesional: Reverb en el piano.

- Método principal: Browser.load_item hoy; Track.insert_device (12.3+) sin cambiar la selección
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Simulador y tests unitarios (tests/unit); [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/)
- Operaciones: `insert_effect`

### Cargar VST3 y AU (`inst.load_plugin`)

Instrumento o efecto de terceros. Caso profesional: Cargar Surge XT.

- Método principal: Browser.load_item sobre plugins
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: high. Complejidad: M.
- Dependencias: —
- Limitaciones: Excluido por decisión; insert_device no admite plugins.
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/)

### Guardar presets (`inst.preset_save`)

Guardar un sonido. Caso profesional: Biblioteca propia.

- Método principal: Sin API conocida
- Alternativas: Snapshot de parámetros en StudioMate (C)
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): [Live Object Model: índice (Cycling ’74)](https://docs.cycling74.com/apiref/lom/)

### Leer Racks y cadenas (`inst.racks_read`)

Contenido de racks. Caso profesional: Entender un sonido complejo.

- Método principal: RackDevice.chains
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados
- Operaciones: `get_track_details`

### Construir Racks y cadenas (`inst.rack_build`)

Instrument y Effect Racks. Caso profesional: Capas de sonido.

- Método principal: RackDevice.insert_chain y Chain.insert_device (12.3+)
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/)

### Drum Racks (`inst.drum_rack`)

Kits pad a pad. Caso profesional: Kit propio.

- Método principal: DrumPad, DrumChain.in_note (12.3)
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/)

### Macros (`inst.macros`)

Mover macros. Caso profesional: Abrir el filtro del rack.

- Método principal: Parámetros del RackDevice
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge)
- Operaciones: `set_device_parameter`

### Variaciones de macros (`inst.macro_variations`)

Estados guardados del rack. Caso profesional: Sonido A y B del mismo rack.

- Método principal: RackDevice.store_variation / recall_selected_variation
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Referencia no oficial): [Live Object Model: índice (Cycling ’74)](https://docs.cycling74.com/apiref/lom/)

### Parámetros internos (`inst.parameters`)

Cualquier parámetro dentro de su rango. Caso profesional: Ajustar el corte del filtro.

- Método principal: DeviceParameter.value
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: En plugins, solo los parámetros configurados en Live.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge)
- Operaciones: `set_device_parameter`, `get_device_parameters`

### Restaurar estados (`inst.state_restore`)

Volver al sonido anterior. Caso profesional: Deshacer un rediseño sin ⌘Z.

- Método principal: Snapshot de valores y escritura de vuelta
- Alternativas: —
- Reversibilidad: StudioMate puede restaurar el estado guardado. Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): packages/desktop-host/src/session.ts

### Program Change (`inst.program_change`)

Cambiar programa de un instrumento. Caso profesional: Sintes externos.

- Método principal: Sin API conocida para enviar MIDI o PC desde el LOM
- Alternativas: Puerto MIDI virtual local hacia Live (C)
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/)

### Adaptador de Surge XT (`inst.surge_adapter`)

Control profundo del sinte abierto. Caso profesional: Rediseñar un sonido de Surge.

- Método principal: OSC de Surge XT (1.3+) y parámetros expuestos al host
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: L.
- Dependencias: Surge XT instalado (detectado); Revisar la exclusión de plugins externos
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Surge XT: changelog (OSC desde 1.3)](https://surge-synthesizer.github.io/changelog); Inspección local de solo lectura (2026-12-28): macOS 27.2, M5, 16 GB, Surge XT

## 3.7 Automatización y modulación

| Capacidad | Estado | Clase | Ediciones | Acceso | Prioridad | Confianza |
| --- | --- | --- | --- | --- | --- | --- |
| Envolventes de clip | `not-implemented` | B | lite+ | Escritura | P2 | Baja |
| Automatización de pista en Arrangement | `not-implemented` | E | lite+ | Escritura | P3 | Media |
| Curvas e interpolación | `not-implemented` | E | lite+ | Escritura | P3 | Baja |
| Modulación de parámetros | `not-implemented` | D | suite | Escritura | P3 | Media |
| Evolución de sonidos | `not-implemented` | C | lite+ | Escritura | P3 | Baja |
| Snapshots y comparación A/B | `simulator-only` | C | lite+ | Escritura | P1 | Media |
| Capture Automation (Live 13) | `not-implemented` | D | live13 | Escritura | P3 | Baja |

### Envolventes de clip (`auto.clip_envelopes`)

Automatización dentro de un clip. Caso profesional: Filtro que se abre en 8 compases.

- Método principal: Clip.automation_envelope / create_automation_envelope y Envelope.insert_step
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: No aparecen en la página del Clip revisada: confirmar en Live.
- Prueba en Live real: necesaria
- Evidencia (Referencia no oficial): [Live Object Model: índice (Cycling ’74)](https://docs.cycling74.com/apiref/lom/)

### Automatización de pista en Arrangement (`auto.arrangement`)

Curvas en el timeline. Caso profesional: Fade del máster.

- Método principal: Sin API de escritura documentada
- Alternativas: Capture Automation de Live 13 (gesto humano); Grabar en tiempo real (arriesgado)
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/); [Synthtopia: Ableton anuncia Live 13 (2026-11-11)](https://www.synthtopia.com/content/2026/11/11/ableton-announces-live-13-adding-step-sequencing-ara-2-support-new-sound-design-tools/)

### Curvas e interpolación (`auto.curves`)

Curvas suaves. Caso profesional: Barridos naturales.

- Método principal: insert_step solo crea escalones
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): [Live Object Model: índice (Cycling ’74)](https://docs.cycling74.com/apiref/lom/)

### Modulación de parámetros (`auto.modulation`)

Movimiento continuo. Caso profesional: Pad que respira.

- Método principal: Modulators y LFO de Max for Live
- Alternativas: Racks con macros y envolventes de clip (B)
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Ableton: comparar ediciones (tabla de Live 13)](https://www.ableton.com/en/live/compare-editions/)

### Evolución de sonidos (`auto.sound_evolution`)

Un sonido que cambia a lo largo de la sección. Caso profesional: Tensión antes del drop.

- Método principal: Workflow sobre envolventes de clip y parámetros
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): [Live Object Model: índice (Cycling ’74)](https://docs.cycling74.com/apiref/lom/)

### Snapshots y comparación A/B (`auto.snapshots_ab`)

Comparar dos estados. Caso profesional: Volver al sonido anterior y alternar A/B tras un cambio de sonido.

- Método principal: Memoria de parámetros por plan en desktop-host; A/B con set_device_parameter
- Alternativas: —
- Reversibilidad: StudioMate puede restaurar el estado guardado. Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: Probado en el simulador: solo parámetros que cambió StudioMate y que siguen en su valor; sin volumen igualado ni mezclas completas.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/); Simulador y tests unitarios (tests/unit)
- Operaciones: `set_device_parameter`

### Capture Automation (Live 13) (`auto.capture_automation`)

Recuperar movimientos de parámetros. Caso profesional: No perder un gesto.

- Método principal: Función anunciada de Live 13
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Synthtopia: Ableton anuncia Live 13 (2026-11-11)](https://www.synthtopia.com/content/2026/11/11/ableton-announces-live-13-adding-step-sequencing-ara-2-support-new-sound-design-tools/)

## 3.8 Mezcla

| Capacidad | Estado | Clase | Ediciones | Acceso | Prioridad | Confianza |
| --- | --- | --- | --- | --- | --- | --- |
| Medición de niveles (picos) | `simulator-only` | B | lite+ | Lectura | P1 | Media |
| Gain staging | `partial` | C | lite+ | Escritura | P1 | Media |
| EQ, compresión, saturación, reverb y delay | `simulator-only` | B | lite+ | Escritura | P1 | Media |
| Compresión paralela | `not-implemented` | B | lite+ | Escritura | P2 | Media |
| Panorama, imagen estéreo y fase (ajustes) | `partial` | B | lite+ | Escritura | P2 | Media |
| Balance frecuencial y enmascaramiento | `not-implemented` | C | lite+ | Escritura | P2 | Media |
| Correlación de fase | `not-implemented` | C | lite+ | Escritura | P2 | Media |
| A/B con volumen igualado | `not-implemented` | C | lite+ | Escritura | P2 | Media |

### Medición de niveles (picos) (`mix.meters`)

Nivel aproximado de cada pista. Caso profesional: Detectar una pista que satura.

- Método principal: Track.output_meter_left/right/level (0–1, pico con retención)
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Probado en el simulador y contra Live falso con el Remote Script 0.4 (sin instalar): pendiente de verificar en Live. No es LUFS ni dBTP; el simulador devuelve silencio, nunca valores inventados.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit); [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)
- Operaciones: `get_performance_meters`

### Gain staging (`mix.gain_staging`)

Niveles sanos en toda la cadena. Caso profesional: Dejar margen antes de mezclar.

- Método principal: Picos (B) y volumen (implementado); medición fiable con análisis
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Verificación experimental): [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/); Script real contra Live falso (tests/live-bridge)
- Operaciones: `set_track_volume`

### EQ, compresión, saturación, reverb y delay (`mix.native_fx`)

Insertar y ajustar procesado nativo. Caso profesional: Cadena de voz básica.

- Método principal: Efectos nativos y sus parámetros
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Simulador y tests unitarios (tests/unit); Script real contra Live falso (tests/live-bridge)
- Operaciones: `insert_effect`, `set_device_parameter`

### Compresión paralela (`mix.parallel`)

Pegada sin perder dinámica. Caso profesional: Batería con cuerpo.

- Método principal: Retorno, envío y Compressor; o Audio Effect Rack con cadenas
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/); [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/)

### Panorama, imagen estéreo y fase (ajustes) (`mix.stereo`)

Anchura y posición. Caso profesional: Bajo en mono.

- Método principal: Panorama (implementado) y Utility: Width, inversión de fase
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge)
- Operaciones: `set_track_pan`

### Balance frecuencial y enmascaramiento (`mix.spectral`)

Qué frecuencias chocan. Caso profesional: Bombo contra bajo.

- Método principal: Análisis local del audio capturado
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: L.
- Dependencias: —
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Documentación oficial): [Apple Core Audio: AudioHardwareTap (macOS 14.2+)](https://developer.apple.com/documentation/coreaudio/audiohardwaretap)

### Correlación de fase (`mix.phase_analysis`)

Problemas de mono. Caso profesional: Comprobar compatibilidad mono.

- Método principal: Análisis local estéreo
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Documentación oficial): [Apple Core Audio: AudioHardwareTap (macOS 14.2+)](https://developer.apple.com/documentation/coreaudio/audiohardwaretap)

### A/B con volumen igualado (`mix.ab_matched`)

Comparar sin engaño por volumen. Caso profesional: ¿El compresor mejora o solo sube?

- Método principal: Medir LUFS de ambas versiones y compensar con Utility o volumen
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Documentación oficial): [libebur128 (MIT): EBU R128 y true peak](https://github.com/jiixyj/libebur128)

## 3.9 Mastering y exportación

| Capacidad | Estado | Clase | Ediciones | Acceso | Prioridad | Confianza |
| --- | --- | --- | --- | --- | --- | --- |
| Loudness, true peak, rango dinámico y clipping | `not-implemented` | C | lite+ | Lectura | P1 | Media |
| Exportar la mezcla | `not-implemented` | E | lite+ | Escritura | P2 | Media |
| Exportar stems | `not-implemented` | E | lite+ | Escritura | P2 | Media |
| Render en tiempo real | `not-implemented` | B | lite+ | Escritura | P3 | Media |
| Verificar archivos exportados | `not-implemented` | C | lite+ | Lectura | P1 | Media |
| Comparar con referencias | `not-implemented` | C | lite+ | Lectura | P2 | Media |

### Loudness, true peak, rango dinámico y clipping (`master.loudness`)

Medidas de entrega. Caso profesional: -14 LUFS para streaming.

- Método principal: libebur128 (MIT) sobre audio capturado o exportado
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Documentación oficial): [libebur128 (MIT): EBU R128 y true peak](https://github.com/jiixyj/libebur128)

### Exportar la mezcla (`master.export`)

Archivo final. Caso profesional: Entregar un máster.

- Método principal: Sin API de exportación ni render
- Alternativas: Gesto humano guiado y verificación del archivo (C)
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)

### Exportar stems (`master.stems`)

Una pista por archivo. Caso profesional: Mandar a mezcla.

- Método principal: Sin API; exportación de pistas individuales por menú
- Alternativas: Checklist guiada y verificación de archivos (C)
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/); [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/)

### Render en tiempo real (`master.realtime_render`)

Grabar la salida mientras suena. Caso profesional: Captura rápida para análisis.

- Método principal: Remuestreo a una pista de audio
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: medium. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)

### Verificar archivos exportados (`master.verify_files`)

Formato, duración, picos y silencio. Caso profesional: Evitar entregar un stem vacío.

- Método principal: Cabeceras y análisis local en una carpeta aprobada
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Documentación oficial): [libebur128 (MIT): EBU R128 y true peak](https://github.com/jiixyj/libebur128)

### Comparar con referencias (`master.reference`)

Sonoridad y balance frente a un tema elegido. Caso profesional: ¿Mi mezcla tiene tanto grave como la referencia?

- Método principal: Análisis local o MusicLens sobre archivos de la persona
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: M.
- Dependencias: MusicLens
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Documentación oficial): [libebur128 (MIT): EBU R128 y true peak](https://github.com/jiixyj/libebur128)

## 3.10 Directo

| Capacidad | Estado | Clase | Ediciones | Acceso | Prioridad | Confianza |
| --- | --- | --- | --- | --- | --- | --- |
| Lanzamiento sincronizado | `verified-live` | A | lite+ | Escritura | P0 | Alta |
| Cuantización de grabación | `simulator-only` | B | lite+ | Escritura | P2 | Media |
| Captura y cierre de loops | `not-implemented` | D | standard+ | Escritura | P3 | Baja |
| Cambios de instrumento | `partial` | B | lite+ | Escritura | P2 | Media |
| Parada de clips (pánico) | `simulator-only` | B | lite+ | Escritura | P1 | Media |
| Controladores MIDI | `not-implemented` | C | lite+ | Lectura | P3 | Media |
| Mapeos MIDI y de teclado | `not-implemented` | E | lite+ | Escritura | P3 | Media |
| Recuperación ante errores | `partial` | C | lite+ | Lectura y escritura | P1 | Media |
| Actuar sin ratón | `not-implemented` | C | lite+ | Escritura | P3 | Baja |

### Lanzamiento sincronizado (`perf.launch`)

Lanzar clips y escenas a compás. Caso profesional: Reproducir el clip de E2.

- Método principal: Clip.fire, Scene.fire
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: fire_scene solo en el simulador.
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados; Simulador y tests unitarios (tests/unit)
- Operaciones: `fire_clip`, `fire_scene`

### Cuantización de grabación (`perf.record_quantization`)

Rejilla al grabar. Caso profesional: Tomas en tiempo.

- Método principal: Song.midi_recording_quantization
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Probado en el simulador y contra Live falso con el Remote Script 0.4 (sin instalar): pendiente de verificar en Live.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit); [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)
- Operaciones: `set_record_quantization`

### Captura y cierre de loops (`perf.looper`)

Loop en directo. Caso profesional: Actuación con looper.

- Método principal: Dispositivo Looper (API de LooperDevice desde 12.0.5)
- Alternativas: prepare_looping_session: looping con clips de Session, nativo y válido en Lite (simulador)
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: Disponibilidad del Looper por edición sin confirmar. StudioMate no controla el dispositivo Looper: el flujo de looping usa clips de Session y deja la grabación a la persona.
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/)

### Cambios de instrumento (`perf.instrument_change`)

Pasar de un sonido a otro. Caso profesional: Siguiente tema del set.

- Método principal: Seleccionar y armar pista; cargar preset solo parado
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados; Simulador y tests unitarios (tests/unit)
- Operaciones: `select_track`, `set_track_arm`

### Parada de clips (pánico) (`perf.stop_all`)

Parar todo de golpe. Caso profesional: Recuperarse de un error en directo.

- Método principal: Song.stop_all_clips, Track.stop_all_clips
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Probado en el simulador y contra Live falso con el Remote Script 0.4 (sin instalar): pendiente de verificar en Live. Botón «Parar todo» en Desktop; funciona también grabando.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit); [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)
- Operaciones: `stop_all_clips`, `stop_track_clips`

### Controladores MIDI (`perf.controllers`)

Saber qué controlador hay. Caso profesional: Guiar al usuario del Launchkey.

- Método principal: Solo lectura de las superficies configuradas; nunca tocar scripts ajenos
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: Ajustes › Controladores es hoy un marcador sin función.
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): packages/desktop-host/src/session.ts

### Mapeos MIDI y de teclado (`perf.mappings`)

Asignar controles. Caso profesional: Macro en un knob.

- Método principal: Sin API para crear mapeos
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): [Live Object Model: índice (Cycling ’74)](https://docs.cycling74.com/apiref/lom/)

### Recuperación ante errores (`perf.recovery`)

Seguir tras un corte. Caso profesional: Live se reinicia en mitad del ensayo.

- Método principal: Ciclo de vida de la conexión, re-emparejado y estado verificado
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); packages/desktop-host/src/session.ts

### Actuar sin ratón (`perf.hands_free`)

Control sin mirar la pantalla. Caso profesional: Directo con las manos en el teclado.

- Método principal: Atajos o controlador dedicado que disparan planes aprobados antes
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: medium. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): packages/desktop-host/src/session.ts

## 3.11 Recursos del estudio

| Capacidad | Estado | Clase | Ediciones | Acceso | Prioridad | Confianza |
| --- | --- | --- | --- | --- | --- | --- |
| Inventario de plugins | `not-implemented` | C | lite+ | Lectura | P2 | Media |
| Catálogo de sonidos | `partial` | C | lite+ | Lectura | P1 | Media |
| Clasificación tímbrica | `not-implemented` | C | lite+ | Lectura | P3 | Baja |
| Gestión de presets | `not-implemented` | C | lite+ | Escritura | P3 | Baja |
| Instalación de recursos autorizados | `not-implemented` | E | lite+ | Escritura | P3 | Media |
| Detección de dependencias | `not-implemented` | C | lite+ | Lectura | P2 | Baja |
| Rendimiento (CPU) | `simulator-only` | B | lite+ | Lectura | P0 | Media |
| Compatibilidad y límites de edición | `verified-live` | A | lite+ | Lectura | P0 | Alta |
| Perfiles musicales | `not-implemented` | C | lite+ | Escritura | P3 | Baja |
| Plantillas adaptativas | `not-implemented` | C | lite+ | Escritura | P2 | Media |

### Inventario de plugins (`res.plugin_inventory`)

Qué hay instalado. Caso profesional: Recomendar con lo disponible.

- Método principal: Nombres de bundles en /Library/Audio/Plug-Ins (VST3, Components, CLAP) y browser.plugins
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Solo nombres; nunca abrir ni ejecutar binarios.
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): Inspección local de solo lectura (2026-12-28): macOS 27.2, M5, 16 GB, Surge XT

### Catálogo de sonidos (`res.sound_catalog`)

Encontrar sonidos rápido. Caso profesional: «Un pad cálido».

- Método principal: Búsqueda acotada en el Browser; falta índice local en caché
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados
- Operaciones: `search_library`

### Clasificación tímbrica (`res.timbre`)

Etiquetas por color sonoro. Caso profesional: Buscar por carácter.

- Método principal: Análisis de previsualizaciones o MusicLens
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: L.
- Dependencias: MusicLens
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Hipótesis): Inspección local de solo lectura (2026-12-28): macOS 27.2, M5, 16 GB, Surge XT

### Gestión de presets (`res.presets`)

Favoritos y sonidos propios. Caso profesional: Reutilizar un sonido.

- Método principal: Catálogo propio de snapshots
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): packages/desktop-host/src/session.ts

### Instalación de recursos autorizados (`res.install`)

Añadir contenido. Caso profesional: Instalar un Pack gratuito.

- Método principal: Los Packs se instalan desde Live; StudioMate no instala software
- Alternativas: Guía y verificación posterior
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): packages/desktop-host/src/session.ts

### Detección de dependencias (`res.dependencies`)

Plugins y samples que faltan. Caso profesional: Abrir un proyecto en otro equipo.

- Método principal: Lectura del .als (XML comprimido, formato no documentado), solo lectura
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): packages/desktop-host/src/session.ts

### Rendimiento (CPU) (`res.performance`)

Carga del motor de audio. Caso profesional: Avisar antes de cargar un piano en plena reproducción.

- Método principal: Application.average_process_usage / peak_process_usage; Track.performance_impact
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: S.
- Dependencias: —
- Limitaciones: Probado en el simulador y contra Live falso con el Remote Script 0.4 (sin instalar): pendiente de verificar en Live. Medidor de CPU de Live (average/peak_process_usage); el simulador devuelve null.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Script real contra Live falso (tests/live-bridge); Simulador y tests unitarios (tests/unit); [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/); [Live Object Model: índice (Cycling ’74)](https://docs.cycling74.com/apiref/lom/)
- Operaciones: `get_performance_meters`

### Compatibilidad y límites de edición (`res.edition_limits`)

Lite, Intro, Standard o Suite. Caso profesional: No proponer la novena pista en Lite.

- Método principal: Application.get_variant() y límites en el núcleo y en el script
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: S.
- Dependencias: —
- Prueba en Live real: hecha
- Evidencia (Verificación experimental): Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados; [Ableton Live Lite: características](https://www.ableton.com/en/products/live-lite/features/)
- Operaciones: `get_capabilities`

### Perfiles musicales (`res.profiles`)

Géneros, tempos y sonidos habituales. Caso profesional: Sesiones que se parecen a ti.

- Método principal: Preferencias locales
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): packages/desktop-host/src/session.ts

### Plantillas adaptativas (`res.adaptive_templates`)

La misma plantilla en Lite y en Suite. Caso profesional: Sesión de 8 pistas en Lite, 16 en Standard.

- Método principal: Workflows que consultan la edición y los recursos
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: —
- Prueba en Live real: necesaria
- Evidencia (Documentación oficial): packages/core/src/workflows.ts y music.ts

## 5 Escucha

| Capacidad | Estado | Clase | Ediciones | Acceso | Prioridad | Confianza |
| --- | --- | --- | --- | --- | --- | --- |
| Escuchar el máster (Core Audio process tap) | `not-implemented` | C | lite+ | Lectura | P1 | Media |
| Escuchar pistas, grupos y retornos | `not-implemented` | C | lite+ | Lectura | P2 | Baja |
| Plugin analizador propio (VST3/AU) | `not-implemented` | C | lite+ | Lectura | P2 | Media |
| Driver virtual de audio | `not-implemented` | C | lite+ | Lectura | P3 | Media |
| Link Audio | `not-implemented` | E | lite+ | Lectura | P3 | Baja |
| Análisis con MusicLens | `not-implemented` | C | lite+ | Lectura | P2 | Baja |

### Escuchar el máster (Core Audio process tap) (`listen.process_tap`)

Lo que sale de Live, sin driver virtual. Caso profesional: Medir antes y después de un cambio.

- Método principal: AudioHardwareCreateProcessTap sobre el proceso de Live (macOS 14.2+)
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: L.
- Dependencias: —
- Limitaciones: Pide permiso de captura de audio; capta toda la salida de Live.
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Documentación oficial): [Apple Core Audio: AudioHardwareTap (macOS 14.2+)](https://developer.apple.com/documentation/coreaudio/audiohardwaretap); [AudioCap: ejemplo abierto de process taps](https://github.com/insidegui/AudioCap)

### Escuchar pistas, grupos y retornos (`listen.track_capture`)

Audio de un elemento concreto. Caso profesional: Analizar bombo y bajo.

- Método principal: Solo + tap, salidas dedicadas, o plugin analizador en la pista
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: L.
- Dependencias: —
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Hipótesis): [Apple Core Audio: AudioHardwareTap (macOS 14.2+)](https://developer.apple.com/documentation/coreaudio/audiohardwaretap)

### Plugin analizador propio (VST3/AU) (`listen.analyzer_plugin`)

Medición dentro de Live, en cualquier pista. Caso profesional: Escucha por pista sin solos.

- Método principal: VST 3 SDK (MIT desde 3.8) o AU; métricas por canal local
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: XL.
- Dependencias: —
- Limitaciones: Es un plugin externo: exige revisar la exclusión solo para el propio.
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Documentación oficial): [Steinberg: licencia MIT del VST 3 SDK (3.8, 2025)](https://steinbergmedia.github.io/vst3_dev_portal/pages/VST+3+Licensing/VST3+License)

### Driver virtual de audio (`listen.virtual_driver`)

Enrutar Live a StudioMate. Caso profesional: Captura multicanal.

- Método principal: Loopback tipo BlackHole
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: high. Complejidad: M.
- Dependencias: —
- Limitaciones: GPL-3.0 y requiere instalar un driver: descartado por defecto.
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Documentación oficial): [BlackHole: driver de loopback (GPL-3.0)](https://github.com/ExistentialAudio/BlackHole)

### Link Audio (`listen.link_audio`)

Recibir audio de Live por red local. Caso profesional: Escucha sin permisos de captura.

- Método principal: Live 12.4 transmite audio entre pares Link
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: M.
- Dependencias: —
- Limitaciones: Sin verificar que exista un SDK público de Link Audio.
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Hipótesis): [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/); [Ableton Link (repositorio oficial)](https://github.com/Ableton/link)

### Análisis con MusicLens (`listen.musiclens`)

Armonía, ritmo, secciones y mentoría. Caso profesional: Analizar una sesión.

- Método principal: Contrato local de intercambio con MusicLens
- Alternativas: —
- Reversibilidad: No aplica (no cambia Live). Riesgo: low. Complejidad: L.
- Dependencias: MusicLens
- Prueba en Live real: necesaria; requiere audio
- Evidencia (Hipótesis): packages/desktop-host/src/session.ts

## 7 Sensorium Lab

| Capacidad | Estado | Clase | Ediciones | Acceso | Prioridad | Confianza |
| --- | --- | --- | --- | --- | --- | --- |
| Importar un paquete de SynthMate | `simulator-only` | B | lite+ | Escritura | P1 | Media |
| Conocimiento armónico (ChordLeading) | `not-implemented` | C | lite+ | Escritura | P1 | Baja |
| Control en vivo de SynthMate | `not-implemented` | C | lite+ | Escritura | P3 | Baja |

### Importar un paquete de SynthMate (`int.synthmate_import`)

Traer una idea de SynthMate a Live. Caso profesional: De boceto a producción.

- Método principal: Paquete .smx v1/v2 de SynthMate (zip sin compresión, manifiesto, MIDI, stems WAV, FLAC, .fxp, SFZ) → plan de pistas y clips en el Arrangement
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: L.
- Dependencias: audio.import; arr.create_clips
- Limitaciones: Probado en el simulador y contra Live falso con el Remote Script 0.5 (sin instalar): pendiente de verificar en Live. Probado con paquetes sintéticos y la lectura de un paquete real de SynthMate; la importación real en Live, pendiente. Surge XT: paso manual (cargar el plugin y abrir su .fxp). Contrato 2.1 (MIDI interpretado o escrito, fader en dB, panorama, color, compás compuesto, ritmo declarado) solo con paquetes sintéticos: SynthMate aún no lo exporta.
- Prueba en Live real: necesaria
- Evidencia (Verificación experimental): Simulador y tests unitarios (tests/unit); Script real contra Live falso (tests/live-bridge); packages/desktop-host/src/session.ts
- Operaciones: `import_midi_clip`, `import_audio_clip`

### Conocimiento armónico (ChordLeading) (`int.chordleading`)

Voice leading con criterio. Caso profesional: Progresión con buena conducción.

- Método principal: Contrato de voicings y progresiones
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: M.
- Dependencias: ChordLeading
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): packages/core/src/workflows.ts y music.ts

### Control en vivo de SynthMate (`int.synthmate_live`)

Pedir sonidos a SynthMate desde Live. Caso profesional: Pad de SynthMate en un clip.

- Método principal: Contrato local entre aplicaciones
- Alternativas: —
- Reversibilidad: Deshacer de Live (⌘Z humano). Riesgo: low. Complejidad: L.
- Dependencias: SynthMate
- Prueba en Live real: necesaria
- Evidencia (Hipótesis): packages/desktop-host/src/session.ts

## Fuentes

- `lom-track`: [Live Object Model: Track (Cycling ’74)](https://docs.cycling74.com/apiref/lom/track/)
- `lom-song`: [Live Object Model: Song y Song.View (Cycling ’74)](https://docs.cycling74.com/apiref/lom/song/)
- `lom-clip`: [Live Object Model: Clip (Cycling ’74)](https://docs.cycling74.com/apiref/lom/clip/)
- `lom-index`: [Live Object Model: índice (Cycling ’74)](https://docs.cycling74.com/apiref/lom/)
- `rn-live12`: [Live 12 Release Notes (12.0–12.4.17)](https://www.ableton.com/en/release-notes/live-12/)
- `editions`: [Ableton: comparar ediciones (tabla de Live 13)](https://www.ableton.com/en/live/compare-editions/)
- `lite`: [Ableton Live Lite: características](https://www.ableton.com/en/products/live-lite/features/)
- `ext-sdk`: [Ableton Extensions SDK (Live 12 Suite, beta 12.4.5)](https://www.ableton.com/en/live/extensions)
- `live13`: [Synthtopia: Ableton anuncia Live 13 (2026-11-11)](https://www.synthtopia.com/content/2026/11/11/ableton-announces-live-13-adding-step-sequencing-ara-2-support-new-sound-design-tools/)
- `live13-fader`: [The Fader: Live 13 con ARA 2 y Step Sequencer (2026-11-10)](https://www.thefader.com/2026/11/10/ableton-announces-live-13-with-ara-2-support-and-a-new-step-sequencer)
- `apple-tap`: [Apple Core Audio: AudioHardwareTap (macOS 14.2+)](https://developer.apple.com/documentation/coreaudio/audiohardwaretap)
- `audiocap`: [AudioCap: ejemplo abierto de process taps](https://github.com/insidegui/AudioCap)
- `vst3-mit`: [Steinberg: licencia MIT del VST 3 SDK (3.8, 2025)](https://steinbergmedia.github.io/vst3_dev_portal/pages/VST+3+Licensing/VST3+License)
- `libebur128`: [libebur128 (MIT): EBU R128 y true peak](https://github.com/jiixyj/libebur128)
- `blackhole`: [BlackHole: driver de loopback (GPL-3.0)](https://github.com/ExistentialAudio/BlackHole)
- `surge-changelog`: [Surge XT: changelog (OSC desde 1.3)](https://surge-synthesizer.github.io/changelog)
- `link`: [Ableton Link (repositorio oficial)](https://github.com/Ableton/link)
- `ableton-mcp`: [ahujasid/ableton-mcp](https://github.com/ahujasid/ableton-mcp)
- `ableton-mcp-extended`: [uisato/ableton-mcp-extended](https://github.com/uisato/ableton-mcp-extended)
- `gopher`: [Image-Line: Gopher control (manual de FL Studio)](https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/gopher/gopher_control.htm)
- `logic13`: [Apple: notas de versión de Logic Pro para Mac](https://support.apple.com/en-gb/109503)
- `splice-create`: [MusicTech: Splice Create (2026-11)](https://musictech.com/news/music/splice-create-daw-announced/)
- `ozone12`: [MusicRadar: iZotope Ozone 12](https://www.musicradar.com/music-tech/unlocking-the-impossible-without-compromising-on-creative-control-izotope-ozone-12-adds-new-machine-learning-modules-and-a-more-musician-friendly-ai-assistant)
- `exp-live`: Live 12.4.17 Lite real: historial local de StudioMate (2026-12-27/28), E1 y E2 completados
- `exp-fake`: Script real contra Live falso (tests/live-bridge)
- `exp-sim`: Simulador y tests unitarios (tests/unit)
- `exp-local`: Inspección local de solo lectura (2026-12-28): macOS 27.2, M5, 16 GB, Surge XT
- `repo-ops`: packages/contracts/src/operations.ts
- `repo-script`: packages/ableton/remote-script/StudioMateProbe/changes.py
- `repo-session`: packages/desktop-host/src/session.ts
- `repo-workflows`: packages/core/src/workflows.ts y music.ts
