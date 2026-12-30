# Cambios propuestos en SynthMate (para su equipo / agente)

> **Estado 2026-12-29:** hecho en SynthMate (M13) y leído por StudioMate, `postFx` incluido.
> **No queda ningún cambio imprescindible en SynthMate para la 1.0.** Opcional, sin prioridad:
> panorama por capa, compases con denominador distinto de 4 y Ableton Link. El documento queda como
> historial del acuerdo; ver [SYNTHMATE_CONTRACT](SYNTHMATE_CONTRACT.md), «Contrato 2.1».

Documento de coordinación. **StudioMate no ha modificado SynthMate.** Cada cambio es compatible
hacia atrás si se respeta el punto 0. Prioridad: P1 (pérdida real hoy), P2 (mejor fidelidad),
P3 (comodidad).

## 0. Versionado (obligatorio para cualquier cambio)

- Campos nuevos y opcionales: mantener `version: 2`. StudioMate ignora lo que no conoce.
- Cambio de significado o de estructura: `version: 3`. StudioMate rechaza versiones que no conoce
  en lugar de adivinar; avisad y se añade soporte.
- Seguir sin compresión (ZIP *stored*) y con `manifest.files[]` (bytes + CRC32).

## P1 — Declarar la fuente del ritmo y exportar su MIDI

**Hoy:** `audio/stems/ritmo.wav` se escribe, pero `manifest.sources` no la declara (el filtro
`used` solo incluye pistas con elementos de línea) y no hay `midi/tracks/ritmo.mid`.

**Cambio:** en `apps/web/src/stores/exchange.ts`, incluir el patrón de batería como fuente
`{ id: 'ritmo', label, engine: 'drums', midi: 'midi/tracks/ritmo.mid', stem: 'audio/stems/ritmo.wav' }`
y escribir su MIDI (notas GM: 36 bombo, 38 caja, 42 charles…).

**Criterio de aceptación:** cada `audio/stems/*.wav` tiene su entrada en `sources`.

## P1 — MIDI interpretado (arpegiador y Fantasma)

**Hoy:** el `.mid` es el material escrito; `NoteProcessor` genera arpegios y notas fantasma solo
en directo.

**Cambio:** exportar además `midi/performed/<id>.mid` con la salida de `NoteProcessor` (offline,
determinista con la semilla del proyecto, la misma que el stem) y declararlo en la fuente:
`"performedMidi": "midi/performed/<id>.mid"`. Es el mismo criterio que ya usa la toma
(`midi/take-performed.mid` frente a `midi/take-source.mid`). `midi` sigue siendo lo escrito.

**Criterio:** la capa con `arpOn` tiene un MIDI cuyas notas coinciden con el stem.

## P2 — Mezcla en unidades de Live

`mix/mix.json`: añadir `layers` (por id de fuente) con `gainDb` (dB del fader inicial; `null` si
está en −∞), `pan` (−1…1) y `color` (`#rrggbb`), además del `volumes` 0–1 actual; y
`stemsIncludeMix: true` (los stems ya llevan esa ganancia: así se evita aplicarla dos veces).

```json
{ "volumes": { "base": 0.7 }, "muted": {}, "solo": [],
  "layers": { "base": { "gainDb": -6, "pan": -0.5, "color": "#3a7bd5" } },
  "stemsIncludeMix": true }
```

## P2 — Compás completo

`manifest.tempo`: añadir `beatUnit` (1, 2, 4, 8 o 16) como denominador; `bpm` sigue contando negras
y los ticks de `scenes.json` siguen siendo 480 por negra, también en 6/8.

## P2 — Efectos de SynthMate sobre capas Surge XT

Declarar en `sounds/<id>.json` la cadena de efectos propia aplicada tras Surge
(`postFx: [{ type, params }]`) o marcar `equivalence: 'approximate'` cuando exista, para que la
fidelidad mostrada sea exacta.

## P3 — Clips por sección

Opcional `midi/sections/<sectionId>/<id>.mid` para crear escenas de Session sin cortar el MIDI
largo (hoy StudioMate lo corta por compases).

## P3 — Localizadores

`scenes/scenes.json` ya tiene regiones en ticks: mantenerlas siempre, también sin `order`.

## P3 — Link

Si SynthMate Desktop aún no lo tiene, Ableton Link (SDK con licencia GPL o comercial) para
compartir tempo con Live sin reloj MIDI.

## Cómo probar desde StudioMate

```sh
corepack pnpm run build
node -e "import('./packages/synthmate/dist/index.js').then(async m => { /* inspectPackage */ })"
```

O en StudioMate Desktop: «Importar» → arrastra el `.smx` → la inspección marca cada archivo como
`ok`, `missing`, `changed`, `unlisted` o `refused`, y cada capa con su fidelidad.
