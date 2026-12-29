# Auditoría de SynthMate (lectura) — Prompt 07

Fecha: 2026-12-28. Auditoría hecha **solo en modo lectura** sobre el repositorio local de SynthMate
(`../SynthMate`) y sobre paquetes `.smx` reales. Sin modificar archivos, sin Git, sin secretos.
Lo que figura como «verificado» se ha comprobado leyendo el código y paquetes reales, no solo la
documentación.

## Qué es SynthMate (en lo que afecta a StudioMate)

Monorepo web/Electron con motor propio, un host nativo de plugins (`native/smhost`, VST3) y un
renderizador (`native/smrender`). Exporta un proyecto para Ableton Live como **paquete `.smx`**
(«SynthMate Exchange»).

## Formato de exportación `.smx` (verificado)

Fuentes: `docs/smx-formato.md`, `packages/core/src/smx.ts`, `packages/core/src/live-plan.ts`,
escritor en `apps/web/src/stores/exchange.ts`.

| Aspecto | Realidad |
| --- | --- |
| Contenedor | ZIP *stored* (sin compresión), sin zip64, `manifest.json` primero |
| Integridad | `manifest.files[]` con bytes y CRC32 de cada archivo |
| Versión | `format: "synthmate-exchange"`, `version` 1 o 2 |
| Modo | `hybrid`, `keep-sound`, `keep-editing` |
| Tempo / compás | `tempo.bpm`, `tempo.beatsPerBar` (denominador implícito /4) |
| MIDI | `midi/arrangement.mid` (todo) y `midi/tracks/<id>.mid` (por capa); tomas en `midi/take-*.mid` |
| Audio | `audio/mix.wav` y `audio/stems/<id>.wav`: 48 kHz / 24 bit, pre-limitador, mismo inicio y duración |
| Sonido | `sounds/<id>.json` (v2: identidad, implementación elegida, equivalencia `exact`/`approximate`) |
| Surge XT | `sounds/surge/<id>.fxp`: estado exacto del parche de Surge XT |
| Congelado | `audio/frozen/<id>.flac`: render del sonido propio de SynthMate |
| Instrumentos | `instruments/<id>/<id>.sfz` + WAV + LICENSE (muestras propias) |
| Mezcla | `mix/mix.json`: `volumes` (0–1 lineal), `pianoVolume`, `muted`, `solo` |
| Escenas | `scenes/scenes.json`: secciones (nombre, compases, repeticiones), orden y regiones en ticks (480/negra) |
| Otros | `generative/config.json`, `automation/lanes.json`, `LEEME-LIVE.md` |
| Plan para Live | `manifest.live`: pistas sugeridas; en Lite (8) las dos capas más ligeras comparten pista |

## Paquetes reales inspeccionados (solo manifiesto y listado)

| Paquete | Tamaño | Contenido |
| --- | --- | --- |
| `~/Downloads/synthmate-ableton-mi-primer-proyecto-2026-12-28.smx` | 145 MB | v2, híbrido, 50 BPM 4/4, 6 secciones × 4 compases = 24 compases, stems de 118,2 s; capas `base` (Surge XT «Pads/Still», con `.fxp` y FLAC congelado) y `colchon` (SynthMate «Shimmer» con SFZ de chelo) |
| `SynthMate/audition/ableton-kit.smx` | — | 4 fuentes |
| `SynthMate/audition/prueba-integral.smx` | 496 MB | 7 fuentes |

El lector de StudioMate inspecciona el paquete de 145 MB en ~10 ms (solo índice, cabeceras y
JSON pequeños; el audio no se lee hasta importar).

## Hallazgos (lo que no está, aunque lo parezca)

1. **Stem de ritmo huérfano.** `audio/stems/ritmo.wav` existe (audio real, pico 0,67) pero su
   fuente **no está declarada** en `manifest.sources` ni tiene MIDI: el exportador solo declara
   capas con elementos de línea. StudioMate lo muestra como capa «no declarada» (solo audio).
2. **MIDI escrito, no tocado.** El MIDI exportado es el material escrito. El arpegiador y
   «Fantasma» los genera SynthMate en directo (`NoteProcessor`); el `.mid` no los contiene. Se
   detectan en `project.synthmate` (`layerSounds[id].values.arpOn/ghostOn`) y StudioMate avisa.
3. **Efectos de SynthMate sobre capas Surge.** El `.fxp` guarda el estado de Surge XT, no los
   efectos propios de SynthMate encadenados detrás: el MIDI + `.fxp` en Live no suena idéntico
   al stem. Por eso la fidelidad es «aproximada» salvo con el audio.
4. **Mezcla parcial.** Volúmenes lineales 0–1 (no dB), sin panorama, sin colores.
5. **Compás.** Solo `beatsPerBar`; el denominador se asume /4.
6. **Sin API de estado de plugin en Live.** Ableton no permite cargar un `.fxp` en Surge XT por
   su API (LOM): abrir el parche es un paso manual («Open Patch…» en Surge XT).
7. **Documentación vs. código.** El borrador `sensorium.package` mencionado en documentos de
   ecosistema no está implementado; el formato real es `.smx`. StudioMate lee `.smx` tal cual y
   no crea un formato propio.

## Surge XT (verificado en esta máquina)

- Surge XT 1.3.4 instalado (VST3 y AU en `/Library/Audio/Plug-Ins`, más la app).
- SynthMate lo controla con `smhost` (VST3) y OSC; el `.fxp` exportado es el estado exacto.
- En Live: Plug-ins › VST3 › Surge XT, luego «Open Patch…» con el `.fxp` copiado por StudioMate.
- Licencia GPL-3.0; descarga oficial en surge-synthesizer.github.io. StudioMate no lo instala.

## Licencias de material

Los SFZ incluyen su `LICENSE` dentro del paquete; StudioMate los copia junto a las muestras y
no los redistribuye. El audio y el MIDI son del autor del proyecto.

## Conclusión

El `.smx` v2 es suficiente para una importación de **fidelidad sonora** completa (stems
alineados) y de **edición** (MIDI por capa), con dos pérdidas reales: el arpegiador/Fantasma
no quedan en el MIDI y el ritmo no tiene MIDI. Los cambios propuestos a SynthMate están en
[SYNTHMATE_REQUIRED_CHANGES.md](SYNTHMATE_REQUIRED_CHANGES.md).
