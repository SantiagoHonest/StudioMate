# Interoperabilidad Sensorium Lab

Fecha: 2026-12-28. No se ha leído ni modificado ningún otro repositorio. Las capacidades de SynthMate son las
que enumera el encargo. Este documento propone contratos y no da por hecho que ninguna integración exista.

## Papeles

| Aplicación | Papel | Lo que aporta a StudioMate | Lo que recibe de StudioMate |
| --- | --- | --- | --- |
| SynthMate | Instrumento creativo | Ideas (capas, MIDI, audio congelado), sonidos (estados, macros, SFZ), Surge XT | Contexto de la sesión: tempo, tonalidad, acordes, sección |
| MusicLens | Análisis y mentoría | Observaciones con evidencia: armonía, ritmo, secciones, mezcla | Instantánea de la sesión y extractos de audio locales |
| ChordLeading | Conocimiento armónico | Voicings y conducción de voces | Progresiones y registro deseado |
| StudioMate | Asistente de producción en Live | Ejecución segura en Ableton (planes, permisos y verificación) | — |

Observación sin verificar: el cliente de IA de esta sesión tiene configurados servidores MCP de MusicLens y
SynthMate Cloud. Los nombres de sus herramientas sugieren que MusicLens ya conversa con SynthMate (por
ejemplo, renderizar audio de SynthMate o pasarle técnicas). No se han inspeccionado ni usado.

## Principios

1. **Local primero.** El intercambio va por archivos en una carpeta que la persona aprueba, o por un socket
   local con el mismo modelo de confianza que el MCP de Desktop. Nada pasa por la nube.
2. **Datos, nunca órdenes.** Lo que llega de otra aplicación son datos: se convierten en planes de
   StudioMate y la persona los aprueba. MusicLens no puede ejecutar nada en Live.
3. **Contratos versionados.** Cada formato lleva `kind`, `version` y procedencia. Si StudioMate no entiende
   la versión, lo dice y no adivina.
4. **Degradación.** Si una aplicación no está instalada, la integración desaparece de la interfaz y nada se
   rompe.

## Contratos propuestos (borrador)

### `sensorium.package` v1 (SynthMate → StudioMate)

```json
{
  "kind": "sensorium.package",
  "version": 1,
  "createdBy": { "app": "SynthMate", "version": "x.y" },
  "tempo": 85,
  "timeSignature": [4, 4],
  "key": { "root": "C", "scale": "major" },
  "layers": [
    {
      "name": "Pad",
      "role": "pad",
      "audio": { "file": "pad.flac", "startBeats": 0, "loopBeats": 16 },
      "midi": { "file": "pad.mid" },
      "sound": { "engine": "surge-xt", "state": "pad.fxp", "sfz": null, "macros": { "Brillo": 0.4 } }
    }
  ]
}
```

Lo que StudioMate puede hacer con él hoy: tempo (verificado), pistas MIDI y notas en clips nuevos
(verificado). Lo que falta:

- Pistas de audio verificadas en Live.
- Importar audio (`audio.import`, clase B).
- SFZ en un sampler (sin soporte nativo en Live: habría que convertirlo a Simpler o Sampler).
- Restaurar estados de Surge XT, que exige permitir ese plugin externo.

### `studiomate.session-snapshot` v1 (StudioMate → MusicLens)

Tempo, compás, escala, pistas con su papel, clips y notas, secciones (marcadores) y, si la persona lo
autoriza, rutas a extractos de audio capturados localmente. Respeta el nivel de compartición: «mínimo» no
incluye nombres ni notas.

### `musiclens.findings` v1 (MusicLens → StudioMate)

Observaciones con `evidence` (pista, región y medida), certeza (medida, estimada o posible) y una acción
sugerida en forma de workflow de StudioMate (`vary_clip`, `mix_check`…). StudioMate la vuelve a validar
contra el set actual antes de mostrar el plan.

### `chordleading.voicing` v1 (StudioMate ↔ ChordLeading)

Petición: acordes, número de voces, registro, voicing anterior. Respuesta: voicings como listas de tonos
MIDI, con la distancia de conducción calculada. Si la licencia y el formato lo permiten, mejor como
biblioteca determinista dentro del núcleo (`music/`) que como servicio.

## Estado y dependencias

| Integración | Estado | Bloqueos |
| --- | --- | --- |
| Paquete de SynthMate → Live | No implementada | Contrato acordado con SynthMate; `audio.import`; pistas de audio verificadas |
| Sesión → MusicLens | No implementada | Contrato; lectura de Arrangement; captura de audio |
| Hallazgos de MusicLens → plan | No implementada | Workflows por dominio |
| Voicings de ChordLeading | No implementada | Licencia y formato de ChordLeading |
| Surge XT dentro de Live | No implementada | Decidir la excepción a «sin plugins externos»; OSC de Surge XT |

## Próximo paso

Acordar el contrato `sensorium.package` con SynthMate, que ya exporta paquetes para Ableton. Es el que más
valor da con menos dependencias: casi todo lo que necesita en Live ya existe o es clase B.
