# Sesión única de validación en Live (Prompt 06)

Una sola sesión organizada para comprobar en Ableton real lo que hoy solo está probado en el
simulador o contra Live falso. **Nada de esta lista está verificado en Live todavía.** Anota cada
resultado en la columna «Resultado» (✔ / ✘ + nota). Lo que falle no se da por bueno.

Duración estimada: 90–120 min. Material: un set **desechable** (copia de `prueba-studiomate.als`),
Live 12.4.17 Lite, StudioMate Desktop recién instalado y, para la parte G, Claude Desktop o
Claude Code.

## 0. Preparación (sin tocar nada aún)

| # | Paso | Resultado |
| --- | --- | --- |
| 0.1 | Cerrar otras apps pesadas; anotar si hay otro trabajo en paralelo (afecta a la CPU) | |
| 0.2 | Abrir el set desechable y guardarlo con otro nombre | |
| 0.3 | Fase A del [protocolo de rendimiento](PERFORMANCE_PROTOCOL.md): Live solo, 60 s sonando | |

## 1. Instalación (requiere tu autorización en ese momento)

| # | Paso | Esperado | Resultado |
| --- | --- | --- | --- |
| 1.0 | Expulsar en Finder los volúmenes «StudioMate…» montados de compilaciones anteriores (hay 7) y salir de StudioMate Desktop; Claude Desktop y Claude Code mantienen procesos `studiomate-host --mcp` abiertos: reinícialos después de instalar | Ningún volumen StudioMate montado | |
| 1.1 | Instalar `apps/desktop/src-tauri/target/release/bundle/StudioMate_0.1.0_aarch64.dmg` (2026-12-28 19:14, 45 MB, sha256 `bd10dd59f5bc74b2…`, firma ad hoc) | La app abre; la cabecera muestra Live | |
| 1.2 | Ajustes › Ableton Live › «Actualizar» el script a **0.4.0 con escritura** | Se crea una copia del 0.3.0 en `backups`; pide reiniciar Live | |
| 1.3 | Reiniciar Live (tú) y emparejar con el código de la barra de estado | Cabecera «Ableton · emparejado» | |
| 1.4 | Ajustes › Diagnóstico: versión del script | 0.4.0 | |

Volver atrás en cualquier momento: Ajustes › Ableton Live › «Restaurar» la copia 0.3.0 y reiniciar Live.

## 2. Emparejamiento persistente (script 0.3.1+)

| # | Paso | Esperado | Resultado |
| --- | --- | --- | --- |
| 2.1 | Con un plan pendiente, abrir **otro set** en el mismo Live | Barra de estado: «escritura conectada para este proyecto»; la app no pide código; el plan antiguo queda anulado y pide revisión | |
| 2.2 | Aprobar el plan revisado en el set nuevo | Se aplica | |
| 2.3 | Bloquear escritura en la app y abrir otro set | Pide código de nuevo | |
| 2.4 | Reiniciar Live | Pide código («Live se ha reiniciado») | |

## 3. M0: cargas largas sin falsos «no responde»

| # | Paso | Esperado | Resultado |
| --- | --- | --- | --- |
| 3.1 | Plan E2 (piano + acordes) con Live parado | Cabecera «Live está cargando un instrumento…»; ningún aviso de desconexión; el plan termina | |
| 3.2 | Añadir un efecto (Reverb) | «Live está añadiendo un dispositivo…» y vuelve a emparejado | |
| 3.3 | Cortar la conexión a mitad de un plan (cerrar Live) y volver | El paso dudoso aparece como «Live no lo confirmó, pero está en el set» o «no sabemos»; nunca se repite solo | |

## 4. Escrituras anteriores a 0.4 sin verificar en Live (16)

Hacer cada una con aprobación desde el chat o un plan. Comprobar en Live y con ⌘Z (deshacer es tuyo).

| Operación | Prueba | Resultado |
| --- | --- | --- |
| `start_playback` / `stop_playback` | Reproducir y parar | |
| `set_song_loop` | Loop del Arrangement compás 1, 4 compases | |
| `create_audio_track` | Pista de audio nueva con nombre | |
| `rename_track`, `set_track_color` | Renombrar y colorear | |
| `select_track` | Seleccionar otra pista | |
| `create_scene`, `duplicate_scene` | Escena nueva; duplicar escena con clips | |
| `duplicate_clip` | Copiar un clip a un hueco vacío | |
| `transform_clip_copy` | Copia transpuesta; el original intacto | |
| `set_clip_loop` | Loop del clip a 2 compases | |
| `set_device_parameter` | Filtro de Drift | |
| `insert_effect` | Reverb nativa | |
| `set_track_volume`, `set_track_pan`, `set_send_level` | −6 dB, 25L, envío A −12 dB | |
| `set_track_mute`, `set_track_solo` | Mute y solo | |

## 5. Script 0.4: directo (13 operaciones nuevas + «Parar todo»)

| # | Paso | Esperado | Resultado |
| --- | --- | --- | --- |
| 5.1 | «¿Qué cuantización y marcadores tiene el set?» | Lee compás, cuantización, metrónomo y marcadores en compases | |
| 5.2 | Medidor: «¿cuánta CPU usa Live?» (`get_performance_meters`) | Valor parecido al de la barra de Live; anotar si no coincide | |
| 5.3 | Compás 6/8 (parado) | Live muestra 6/8; ⌘Z lo deshace | |
| 5.4 | Cuantización de lanzamiento 1/4 y de grabación 1/16 | Live las muestra | |
| 5.5 | Metrónomo on/off | Cambia | |
| 5.6 | Marcador «Estribillo» en el compás 9 | Aparece; la posición de reproducción vuelve a donde estaba | |
| 5.7 | Marcador en un compás que **ya tiene** uno | Rechazado («ya hay un marcador»); el existente sigue | |
| 5.8 | Renombrar escena 2 | Cambia | |
| 5.9 | Monitorización de una pista de audio a «In» | Cambia | |
| 5.10 | Tocar algo en una pista MIDI armada sin grabar y pedir Capture MIDI | Clip nuevo en Session con lo tocado | |
| 5.11 | Capture MIDI con un clip sonando en la pista armada | Rechazado, sin tocar el clip | |
| 5.12 | Parar los clips de una pista | Para esa pista | |
| 5.13 | Con todo sonando (y otra vez grabando), botón **«Parar todo»** de la cabecera | Para al instante clips y transporte | |

## 6. Flujos musicales en Live (simulados hasta ahora)

| Caso | Petición en el chat | Esperado | Resultado |
| --- | --- | --- | --- |
| E3 | «Crea una pista Keys con una progresión original en Re menor con séptimas y buena conducción de voces» | Tarjeta con acordes y piano roll; suena coherente | |
| E4 | «Haz 3 variaciones rítmicas del clip de la escena 1 de Keys en escenas nuevas» | 3 escenas nuevas; original intacto | |
| E5 | «Humaniza el clip de la escena 1 de Keys» | Copia humanizada; original intacto | |
| E6 | «Beat electrónico de 8 compases en una pista Drums con variación cada 8» | Kit nativo, patrón en la tarjeta | |
| E7 | «Duplica la escena 1 con menos densidad» | Escena nueva más ligera | |
| E8 | «Prepara una sesión de looping con una pista de audio Loop Voz y una MIDI Loop Keys con piano» | Pistas, monitorización auto, solo la primera armada, cuantización 1 compás, metrónomo | |
| E8b | «Prepara el set para tocar en directo: escenas Intro, Verso, Estribillo y marcadores» | Nombres y marcadores | |
| E9 | «Analiza las notas del clip de la escena 1 de Keys» | Tonalidad y acordes estimados, sin cambios | |
| E10 | «Pista Bajo con un bajo de la librería de Live y ármala» | Solo contenido nativo | |
| M2.5 | «Haz el sonido del Lead más brillante, sutil» | Tarjeta con Filter Freq antes → después; cambio pequeño | |

## 7. Clientes externos (E11)

| # | Paso | Esperado | Resultado |
| --- | --- | --- | --- |
| 7.1 | Ajustes › Integraciones MCP: estado de Claude Desktop / Codex | «Configurado y al día» o «ruta antigua» (la app solo lo lee) | |
| 7.2 | Copiar la configuración y ponerla **tú** en el cliente | — | |
| 7.3 | «Probar ahora» | Lectura correcta (Ableton Live) y plan «Prueba de conexión» → rechazarlo | |
| 7.4 | Desde Claude Desktop: «Prepara una progresión en La menor en 1-MIDI con StudioMate» | Tarjeta en Desktop con origen «Claude Desktop»; el cliente no puede aprobar | |
| 7.5 | Aprobar en Desktop | El cliente ve «applied» con `get_request_status` | |

## 8. Rendimiento y modo directo (E12)

Seguir las fases B–G del [protocolo](PERFORMANCE_PROTOCOL.md) con `scripts/perf/measure.mjs`.

| # | Paso | Esperado | Resultado |
| --- | --- | --- | --- |
| 8.1 | Fase E: Ollama generando mientras Live suena, **modo directo apagado** | Anotar cortes audibles y CPU de Live | |
| 8.2 | Activar «Modo directo» y repetir la petición sonando | El chat no responde solo: ofrece «Responder igualmente» | |
| 8.3 | «Responder igualmente» con 4 hilos | Anotar cortes y CPU (comparar con 8.1) | |
| 8.4 | Ajustes › Modo directo › «Descargar el modelo ahora» | `ollama ps` vacío | |

## 9. Interfaz

| # | Paso | Resultado |
| --- | --- | --- |
| 9.1 | Modo compañero (360–480 px) junto a Live con una tarjeta musical | |
| 9.2 | Ajustes › Integraciones y Modo directo legibles | |
| 9.3 | Plurales: «1 pista nueva», «4 pistas nuevas» | |

## Después

- Si algo falla: Ajustes › Ableton Live › «Restaurar» y reiniciar Live.
- Pasar los ✔ a la matriz (`scripts/professional/capabilities.mjs`, estado `verified-live`) y
  regenerar con `node scripts/professional/build-matrix.mjs`.
