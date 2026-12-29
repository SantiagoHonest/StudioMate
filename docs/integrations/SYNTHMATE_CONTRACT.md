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
