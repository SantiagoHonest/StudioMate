# Contrato `.smx` tal como lo lee StudioMate

StudioMate **lee el formato existente de SynthMate** (`synthmate-exchange` v1 y v2) sin
ampliarlo ni crear uno propio. Implementación: `packages/synthmate` (sin dependencias salvo zod,
sin red, sin ejecutar nada del paquete).

## Seguridad del lector

| Comprobación | Regla |
| --- | --- |
| Archivo | Ruta absoluta elegida por la persona, extensión `.smx`, `realpath`, ≤ 4 GiB |
| ZIP | Solo *stored*; se rechazan entradas cifradas, comprimidas, duplicadas o fuera de límites; ≤ 4096 entradas |
| Rutas | Raíces y extensiones conocidas (`json`, `synthmate`, `md`, `mid`, `wav`, `flac`, `fxp`, `sfz`, `txt`); sin `..`, segmentos con punto, `/` inicial ni caracteres de control; ≤ 240 caracteres |
| Integridad | Bytes y CRC32 del manifiesto; cada archivo se marca `ok`, `missing`, `changed`, `unlisted` o `refused` |
| Contenido | Nada se ejecuta ni se interpreta salvo JSON (esquemas zod), cabeceras WAV/FLAC y SMF (máx. 100 000 notas) |
| Versión | Versión > 2 → rechazado con mensaje («actualiza StudioMate») |

## Campos usados

| Campo | Uso |
| --- | --- |
| `manifest.project.name` | Nombre y carpeta de importación |
| `manifest.tempo.bpm`, `beatsPerBar` | `set_tempo`, `set_time_signature` (denominador 4) |
| `manifest.mode` | Modo sugerido por defecto |
| `manifest.sources[]` | Capas: `id`, `label`, `engine`, `midi`, `stem`, `sound`, `surge`, `frozen`, `stemSound`, `sfz` |
| `manifest.files[]` | Integridad |
| `manifest.dependencies`, `caveats` | Se muestran tal cual (texto, nunca instrucciones) |
| `scenes/scenes.json` | Secciones → localizadores (y, opcional, escenas de Session) |
| `mix/mix.json` | Silenciado inicial; volúmenes solo como referencia (no hay dB) |
| `project.synthmate` | Solo para detectar arpegiador / Fantasma activos |
| `audio/stems/*.wav` sin fuente | Capa «no declarada» (solo audio) |

## Límites

- Importación: ≤ 160 pasos por plan, ≤ 8192 notas por clip, ≤ 1024 compases.
- Petición al Remote Script ≤ 1 MiB (0.5.0).
- Los archivos se copian a `~/Music/StudioMate/Imports/<proyecto>-<fecha>/` con nombres planos;
  el paquete completo, a `paquete/`. Nunca se sobrescribe una carpeta existente.

## Compatibilidad

- v1: sin `sounds/*.json` ni `stemSound`; se lee igual (fidelidad sin identidad de sonido).
- v2: completo.
- Un cambio de formato en SynthMate debe subir `version`; StudioMate rechaza lo que no conoce
  en lugar de adivinar.

## Contrato 2.1 (campos nuevos, opcionales, con `version: 2`)

Implementado en StudioMate el 2026-12-29 y probado con paquetes sintéticos
(`tests/unit/synthmate-contract.test.ts`). **SynthMate aún no los escribe** (revisado en modo
lectura el mismo día): se validan con un paquete auténtico en la sesión conjunta.

| Campo | Forma | Significado | Qué hace StudioMate |
| --- | --- | --- | --- |
| `sources[].performedMidi` | ruta, p. ej. `midi/performed/<id>.mid` | El MIDI **tal como suena**: arpegiador y Fantasma aplicados (como `midi/take-performed.mid` para la toma) | Ofrece elegir entre interpretado (por defecto) y escrito (`sources[].midi`) |
| `sources[]` con `engine: "drums"` y `midi` | fuente normal | La capa de ritmo declarada, con su MIDI General MIDI (36 bombo, 38 caja, 42 charles…) | Capa MIDI con un kit de Live; ya no es «no declarada» |
| `tempo.beatUnit` | 1, 2, 4, 8 o 16 | Denominador del compás. `beatsPerBar` es el numerador | `set_time_signature` exacto; 6/8, 9/8, 12/8 se marcan como compuestos |
| `mix/mix.json` › `layers.<id>.gainDb` | número (dB) o `null` | Fader de la capa en dB; `null` = −∞ (JSON no tiene infinito) | En pistas MIDI: `set_track_volume` (límite de Live −70…+6 dB) |
| `mix/mix.json` › `layers.<id>.pan` | −1…1 | Panorama del fader | En pistas MIDI: `set_track_pan` (−50…50) |
| `mix/mix.json` › `layers.<id>.color` | `#rrggbb` | Color de la capa | `set_track_color` en todas las pistas de la capa |
| `mix/mix.json` › `stemsIncludeMix` | booleano, por defecto `true` | Si los stems ya llevan esa ganancia y ese panorama | Si `true`, las pistas de audio quedan a 0 dB y centradas |

### Reglas de interpretación

- **Tiempo.** `bpm` cuenta negras (como MIDI y Live), también en compases compuestos. Los ticks de
  `scenes/scenes.json` son 480 por negra. Un compás mide `beatsPerBar × 4 / beatUnit` negras
  (6/8 = 3). Si el tempo o el compás de los `.mid` no coinciden con el manifiesto, la inspección
  lo avisa.
- **Sin dobles transformaciones.** El MIDI interpretado ya contiene el arpegiador y Fantasma: StudioMate
  nunca añade un arpegiador ni efectos, y lo advierte en la capa. El MIDI escrito se marca como
  aproximado si la capa los usa.
- **Sin dobles ganancias.** SynthMate renderiza cada stem desde su fader y con sus curvas de volumen
  (`songRender.ts`, verificado en el código): esas ganancias no se aplican otra vez al audio. En
  «ambos», la pista MIDI (silenciada) sí lleva el fader, para que al cambiar suene igual de alto.
- **Alineación.** Todo entra desde el compás 1; el audio sin Warp; se avisa si un MIDI acaba más de
  4 negras después de su stem.
- **Conservado / aproximado / no transferible.** Cada capa lo enumera en la inspección («Qué llega a
  Live»).
- **Compatibilidad.** Sin estos campos el paquete se lee como antes (x/4, MIDI escrito, sin
  faders, ritmo huérfano como audio). Los volúmenes 0–1 de v2 nunca se aplican.

### Hipótesis a confirmar con un paquete auténtico

1. La ruta de `performedMidi` y que sea determinista (misma semilla que el stem).
2. Que `gainDb` sea el fader **inicial** (las curvas siguen sin transferirse).
3. Que `stemsIncludeMix` quede en `true` (hoy es así en `songRender.ts`).
4. Que `beatUnit` acompañe a un `TimeSig` con denominador distinto de 4 en SynthMate (hoy
   `den: 4` fijo).
5. Que la capa de ritmo use `id: "ritmo"` y notas General MIDI.

Si el paquete real difiere, se adapta el lector (`packages/synthmate`) y se documenta aquí antes
de cerrar la integración.
