# Techo técnico de Ableton Live

Fecha de investigación: 2026-12-28. Fuentes oficiales salvo que se indique otra cosa. Las afirmaciones
sobre el LOM vienen de la referencia de Max for Live: su uso desde Python (Remote Scripts) es práctica
común pero no está documentado oficialmente, y cada función se prueba en Live antes de darla por buena.

## Resumen

| Tecnología | Ediciones | Qué abre | Qué no abre | Encaje en StudioMate |
| --- | --- | --- | --- | --- |
| MIDI Remote Script (Python 3.11.6 embebido) | Todas, incluida Lite (verificado) | Casi todo el LOM: pistas, clips, notas, dispositivos, mezcla, escenas, routing, Arrangement | Guardar, exportar, agrupar, reordenar, congelar, mapeos, fades, automatización de pista en Arrangement | **Base actual**. Hilo principal de Live; cada cambio del script necesita autorización |
| Live Object Model desde Max for Live | Solo Suite | Lo mismo que Python y además `live.remote~`/`live.modulate~` (modulación en tiempo real), A/B de dispositivo, take lanes | Igual que arriba | Opcional para Suite |
| Extensions SDK (JavaScript) | Solo Suite; beta 12.4.5 (junio 2026) | Herramientas en menús contextuales sobre pistas, clips, MIDI, dispositivos y tempo | Audio y MIDI en tiempo real (siguen en Max for Live) | Experimental; SDK no redistribuible durante la beta |
| MIDI y CC desde un puerto virtual (IAC de macOS, ya incluido) | Todas | Tocar notas y mover parámetros mapeados por la persona | Crear mapeos o leer estado | Complementario para directo |
| SysEx | Todas | Controladores con protocolo propio | Control de Live | No aplica a Live |
| Ableton Link y Link Audio (12.4) | Todas (Link Audio: sin dato por edición) | Tempo y fase compartidos; audio entre pares Link desde 12.4 | Estado del set | Link Audio es una vía de escucha sin verificar |
| Plugins VST3/AU propios | Todas cargan plugins de terceros (dato de producto, sin cita en esta investigación) | Análisis de audio dentro de Live, en cualquier pista | Control del set | Vía para la escucha por pista (VST 3 SDK con licencia MIT desde 3.8) |
| Archivos (`.als`, `.adg`, `.adv`, `.alc`) | Todas | Lectura del proyecto sin Live (XML comprimido, formato no documentado) | Escritura segura (Live puede tenerlo abierto) | Solo lectura: dependencias, inventario |
| Audio del sistema (Core Audio process taps, macOS 14.2+) | Independiente de Live | Captura de la salida de Live sin driver | Pistas individuales | Vía principal para escuchar el máster |

## Lo que el LOM permite y StudioMate aún no usa

- Track: `insert_device(nombre, índice)` desde 12.3, solo dispositivos nativos (no Max for Live ni
  plugins). También routing de entrada y salida con sus listas `available_*`, medidores
  `output_meter_left/right/level`, `stop_all_clips`, `duplicate_clip_to_arrangement`,
  `create_midi_clip(inicio, duración)` para Arrangement (12.1.10) y take lanes.
- Song: `capture_midi`, `trigger_session_record(longitud)`, `overdub`, `record_mode`,
  `midi_recording_quantization`, `cue_points` y `set_or_delete_cue`, `tap_tempo`, compás, `groove_pool` y
  `swing_amount`, escala (`root_note`, `scale_name`, `scale_mode`, `scale_intervals`), `create_return_track`,
  `duplicate_track`.
- Clip: `add_new_notes` con `probability`, `velocity_deviation` y `release_velocity`;
  `apply_note_modifications`, `quantize`, `quantize_pitch`, `duplicate_loop`, `duplicate_region`; en audio,
  `warping`, `warp_mode`, warp markers, `gain`, `pitch_coarse` y `pitch_fine`. Desde 12.4.15, también las
  propiedades de escala por clip.
- Dispositivos: `RackDevice.insert_chain`, `DrumChain.in_note` (12.3), `SimplerDevice.replace_sample` (12.4),
  `display_value` de parámetros (12.2, M4L) y el Looper (12.0.5).

## Techo real: lo que Live no expone

Ninguna de estas funciones aparece en la referencia del LOM revisada. La interfaz de Live sí las tiene.

| Función | Consecuencia | Alternativa |
| --- | --- | --- |
| Exportar o renderizar audio, exportar stems | StudioMate no puede entregar archivos solo | Gesto humano guiado, verificación posterior de los archivos y captura en tiempo real |
| Guardar, abrir y crear sets | Se queda en manos de la persona (y así lo exige la seguridad) | Guías y recuperación del contexto al cambiar de set |
| Agrupar, reordenar, congelar, consolidar, bounce | Organizar proyectos grandes es parcialmente manual | Crear en orden desde el plan; buses con retornos |
| Fades, reverse, normalizar | Edición de audio limitada | Proceso local del archivo y reimportación |
| Crear mapeos MIDI o de teclado | El directo sin ratón requiere otra vía | Atajos de StudioMate y puertos MIDI virtuales |
| Automatización de pista en Arrangement y curvas | Solo envolventes de clip con escalones (por verificar) | Envolventes de clip y Capture Automation (Live 13, humano) |
| Guardar presets | Sin biblioteca de sonidos propia en Live | Snapshots de parámetros en StudioMate |
| Separación de stems, audio a MIDI, slicing | Solo por menú, y según edición | Guiar a la persona |

## Ediciones de Live 12

| | Lite | Intro | Standard | Suite |
| --- | --- | --- | --- | --- |
| Pistas de audio y MIDI | 8 | 16 | Ilimitadas | Ilimitadas |
| Escenas | 16 | 16 | Ilimitadas | Ilimitadas |
| Envíos y retornos | 2 | 2 | 12 | 12 |
| Entradas y salidas mono | 8 | 16 | 256 | 256 |
| Max for Live | No | No | No | Sí |
| Extensions SDK | No | No | No | Sí (beta) |
| Separación de stems (12.3+) | No | No | No | Sí |
| Audio a MIDI, slicing, REX | Sin dato | No | Sí | Sí |
| Remote Scripts Python | Sí (verificado) | Sí | Sí | Sí |

Fuentes: la página de Live Lite (8 pistas, 16 escenas, 2 retornos y 8 entradas y salidas mono) y la tabla de
ediciones, que hoy muestra Live 13 (Intro 16/16/2/16; Standard y Suite ilimitadas, 12 retornos, 256 E/S; Max
for Live solo en Suite). Los límites de Intro en Live 12 se suponen iguales; está por confirmar. Las notas de
versión de Live 12 dicen que la separación de stems es de Suite y que comping y take lanes llegaron a todas
las ediciones, incluida Lite (12.0). StudioMate ya aplica estos límites en `contracts/src/live.ts` y en
`changes.py`.

## Live 13 (solo información verificable)

Anunciado el 10 de noviembre de 2026, con beta pública y lanzamiento previsto a principios de 2027 (sin
fecha). Novedades anunciadas: secuenciador por pasos, soporte ARA 2 (Melodyne y similares), Drum Synth,
racks con hasta 32 macros, racks multibanda y mid/side, y Capture Automation. Suite añade Transient Shaper,
Clipper y un pack de Softube. Ediciones: Intro, Standard y Suite; las fuentes consultadas no mencionan Lite.
Los sets guardados en 13 no se abren en 12. No hay información pública sobre cambios en la API Python.

Implicaciones: más macros (StudioMate no debe dar por hecho que son 8 o 16) y Capture Automation como vía
humana para la automatización. Antes de declarar compatibilidad con Live 13 hay que repetir las pruebas del
Remote Script en la beta.

## Limitaciones de esta investigación

- No se ha probado en Live real ninguna función nueva del LOM: hacerlo exige actualizar el script, y eso
  necesita autorización.
- La tabla de ediciones solo se leyó al pie de la letra en parte: las filas de MIDI Tools y efectos quedan
  sin confirmar.
- No se encontró la referencia OSC de Surge XT, solo el changelog (OSC desde 1.3).
- Las noticias sobre Live 13 son de prensa especializada que cita el anuncio. La página oficial del
  anuncio no se leyó.

## Fuentes

- LOM: [Track](https://docs.cycling74.com/apiref/lom/track/), [Song](https://docs.cycling74.com/apiref/lom/song/),
  [Clip](https://docs.cycling74.com/apiref/lom/clip/), [índice](https://docs.cycling74.com/apiref/lom/)
- [Notas de versión de Live 12](https://www.ableton.com/en/release-notes/live-12/) (12.0 a 12.4.17)
- [Comparar ediciones](https://www.ableton.com/en/live/compare-editions/) y
  [Live Lite](https://www.ableton.com/en/products/live-lite/features/)
- [Extensions SDK](https://www.ableton.com/en/live/extensions)
- Live 13: [Synthtopia](https://www.synthtopia.com/content/2026/11/11/ableton-announces-live-13-adding-step-sequencing-ara-2-support-new-sound-design-tools/),
  [The Fader](https://www.thefader.com/2026/11/10/ableton-announces-live-13-with-ara-2-support-and-a-new-step-sequencer)
- [Core Audio taps](https://developer.apple.com/documentation/coreaudio/audiohardwaretap),
  [licencia VST 3 (MIT)](https://steinbergmedia.github.io/vst3_dev_portal/pages/VST+3+Licensing/VST3+License),
  [Ableton Link](https://github.com/Ableton/link), [Surge XT changelog](https://surge-synthesizer.github.io/changelog)
- Experimental: `docs/research/ABLETON_CAPABILITIES.md`, `docs/testing/READ_PHASE_REPORT.md` e historial del
  28-12
