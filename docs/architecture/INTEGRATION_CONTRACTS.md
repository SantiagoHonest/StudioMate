# Contratos de integración (borrador 0.1)

Fuente: `packages/contracts/src/integrations.ts`. **Ningún código los implementa** y no asumen
nada sobre la arquitectura de SynthMate o MusicLens. Cambiarán al integrar.

| Necesidad | Tipo |
| --- | --- |
| Estado de sesión | `SessionState`, `SessionSource` |
| Capas musicales | `MusicalLayer` |
| MIDI original / generado | `MidiEventSequence.origin` |
| Transporte, tempo, posición | `TransportSnapshot`, `MusicalPosition` (beats) |
| Estado serializado de instrumentos | `SerializedInstrumentState` (opaco) |
| Automatizaciones | `AutomationLane` |
| Audio renderizado | `RenderedAudioRef` (referencia, sin rutas ni audio embebido) |
| Exportación por capas | `LayerExporter` |
| Transferencia de escenas | `Scene`, `SceneTarget` |
| Análisis con MusicLens | `AudioAnalyzer` |

Reglas: los adaptadores son opcionales; todo lo que llegue de fuera es dato no confiable y debe
validarse con esquema antes de usarse (los esquemas en ejecución se escribirán con el primer
adaptador); las escrituras pasan por el `Executor` y sus permisos.

Pendiente de definir: unidades de automatización, canales y CC MIDI, versionado y negociación,
tamaño máximo de estado de instrumento.
