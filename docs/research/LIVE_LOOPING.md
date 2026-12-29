# Live looping: qué es nativo en Live y qué necesitaría SynthMate

Decisión de Prompt 06 §4. **Investigación de documentación y API; nada probado en Live.**

## Principio

La IA nunca lleva el tiempo real. Grabar, cerrar un loop y lanzar a compás lo hace Live (su reloj y
su cuantización) con un gesto de la persona: botón, Launchkey o pedal. StudioMate solo **prepara**
el set antes y **ayuda** entre tomas.

## Qué ofrece Live por la API de Remote Scripts

| Necesidad | Vía nativa | En StudioMate |
| --- | --- | --- |
| Lanzar a compás | `Song.clip_trigger_quantization` | `set_launch_quantization` (0.4) |
| Grabar en clips de Session | Botón Session Record / clip vacío armado | Lo hace la persona; StudioMate deja pistas y huecos listos |
| Longitud fija de grabación | Menú «Fixed Length» de Session Record | **No accesible** por Remote Scripts: a mano |
| Cuantizar al grabar MIDI | `Song.midi_recording_quantization` | `set_record_quantization` (0.4) |
| Recuperar lo tocado sin grabar | `Song.capture_midi()` | `capture_midi` (0.4), solo a clips nuevos de Session |
| Escuchar la entrada | `Track.current_monitoring_state` | `set_track_monitoring` (0.4) |
| Armar | `Track.arm` | `set_track_arm`; el flujo arma solo una pista |
| Clic | `Song.metronome` | `set_metronome` (0.4) |
| Parar en un apuro | `Song.stop_all_clips`, `stop_playing` | Botón «Parar todo» (0.4) |
| Dispositivo Looper | Existe en ediciones superiores; API desde 12.0.5 | No se usa: no está en Lite (sin confirmar) y añade riesgo |

## Flujo `prepare_looping_session`

Crea pistas de audio y/o MIDI para loops, deja la monitorización en «auto», arma solo la
primera, pone cuantización de lanzamiento (1 compás por defecto) y el metrónomo, y opcionalmente el
tempo. La tarjeta recuerda lo que hay que hacer a mano (Fixed Length) y que la grabación es de la
persona. Probado en el simulador (E8); pendiente en Live.

## Qué quedaría para SynthMate

Un looper con lógica propia (overdub por capas con deshacer por capa, sincronía de sintetizadores
externos, efectos por capa en tiempo real) no tiene sentido construirlo sobre el LOM desde un Remote
Script: el hilo principal de Live no es tiempo real. Si se necesita, debe vivir en SynthMate (su
motor de audio) y StudioMate solo lo coordinaría como herramienta externa, con contratos propios y
sin modificar SynthMate desde aquí.

## Pendiente de verificar en Live

Capture MIDI con Session visible, cuantizaciones, monitorización y el flujo completo E8 (ver
[sesión de validación](../testing/VALIDATION_SESSION.md) §5–§6).
