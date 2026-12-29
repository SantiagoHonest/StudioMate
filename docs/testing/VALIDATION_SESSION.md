# Validación conjunta StudioMate 1.0 RC1 + SynthMate

Una sola lista para comprobar en Ableton real lo que hoy solo está probado en el simulador o
contra Live falso. **Nada de los scripts 0.4 y 0.5 está verificado en Live todavía.** Marca cada
fila con ✔ / ✘ + nota. Lo que falle no se da por bueno.

| Bloque | Quién | Tu tiempo |
| --- | --- | --- |
| **A** Automático, sin Live | El agente (ya hecho; repetir antes de instalar) | 0 min |
| **B** Live + set desechable, aprobaciones agrupadas | Tú apruebas; StudioMate hace y comprueba | ~20 min |
| **C** Humano: escuchar, tocar, decidir | Tú | ~15–20 min |

Se hará **una sola vez**, cuando esté lista la actualización de SynthMate (MIDI de percusión,
arpegiador y Fantasma interpretados, metadatos musicales). Después solo habrá correcciones,
estabilidad y configuración de tu estudio.

Material: Live 12.4.17 Lite, una **copia desechable** de `prueba-studiomate.als`, el DMG de
[CURRENT_STATUS](../roadmap/CURRENT_STATUS.md), el `.smx` de prueba ya inspeccionado
(`~/Downloads/synthmate-ableton-mi-primer-proyecto-2026-12-28.smx`), **un `.smx` nuevo** exportado
con la versión actualizada de SynthMate, Surge XT (ya instalado), el NP-32 conectado y Claude
Desktop o Claude Code.

## A. Automático (sin Live)

| # | Comprobación | Cómo | Resultado |
| --- | --- | --- | --- |
| A1 | Tipos, lint, formato, 260 + 14 pruebas (simulador, Live falso, seguridad, MCP, interfaz, contrato `.smx` 2.1) | `corepack pnpm run verify` | ✔ 2026-12-29 |
| A2 | El `.smx` real se inspecciona sin errores (capas, secciones, ritmo huérfano) | Prueba `synthmate-import` + inspección en la app | ✔ simulador |
| A3 | Asistente local (Ollama) elige el flujo correcto | `node scripts/eval/assistant-eval.mjs --model …` | ✔ 4b 11/11, 9b 9/11 ([detalle](../research/AI_COMPATIBILITY.md)) |
| A4 | El bundle incluye todos los archivos del script 0.5 | Prueba del instalador | ✔ |

## B. Live con set desechable (aprobaciones agrupadas)

### B0. Instalación (requiere tu autorización en ese momento) — 3 min

| # | Paso | Esperado | Resultado |
| --- | --- | --- | --- |
| B0.1 | Salir de StudioMate Desktop e instalar `StudioMate_0.9.0_aarch64.dmg` (SHA-256 `8b542cd203e98b4b79f16a371107705e9cbd103af3c9d696185c498c47249d23`; compruébalo con `shasum -a 256`); antes, expulsa en Finder los 8 volúmenes «StudioMate…» antiguos | La app abre; Ajustes › Diagnóstico muestra la versión | |
| B0.2 | Ajustes › Ableton Live › «Actualizar» a **0.5.0 con escritura** | Copia de seguridad del script anterior; pide reiniciar Live | |
| B0.3 | Reiniciar Live (tú), abrir el set desechable y emparejar | Cabecera «Ableton · emparejado»; Diagnóstico: script 0.5.0 | |

Volver atrás: Ajustes › Ableton Live › «Restaurar» y reiniciar Live.

### B1. Importar desde SynthMate — 4 min

| # | Paso | Esperado | Resultado |
| --- | --- | --- | --- |
| B1.1 | «Importar» › arrastrar el `.smx` | Inspección: 50 BPM 4/4, 24 compases, 6 secciones, capas *base* (Surge XT), *colchon* (SynthMate), *ritmo* (no declarada); nada cambia en Live | |
| B1.2 | Modo **Híbrida**, opciones por defecto, «Preparar plan» | Un plan; carpeta nueva en `~/Music/StudioMate/Imports/` | |
| B1.3 | Aprobar el plan (Live parado) | Pistas con nombre y color; clips en el Arrangement desde el compás 1; audio **sin warp**; un localizador por sección | |
| B1.4 | Repetir B1.2 sobre el mismo tramo | Bloqueado: «tramo ocupado»; nada se sobrescribe | |
| B1.5 | **Paquete nuevo de SynthMate**: «Importar» › inspección | Ritmo **declarado** con MIDI; capas con arpegiador / Fantasma ofrecen «Tal como suena» y «Tal como se escribió»; compás y colores de SynthMate; sin avisos de tempo o compás | |
| B1.6 | Paquete nuevo en modo **Edición musical**, MIDI «Tal como suena» → aprobar | Clips MIDI por capa (batería con kit nativo); volumen, panorama y color en las pistas MIDI; las notas coinciden con lo que suena en SynthMate | |
| B1.7 | Mismo paquete en **Híbrida** con una capa en «Ambos» | La pista de audio queda a 0 dB y centrada (la ganancia ya está en el stem); la MIDI, silenciada y con el fader de SynthMate | |
| B1.8 | (Si SynthMate exporta en 6/8 u otro compás) | Live en ese compás; localizadores en el inicio de cada sección; MIDI y audio alineados | |

Nota: el contrato 2.1 (`performedMidi`, `gainDb`, `pan`, `color`, `beatUnit`, ritmo declarado) está
implementado y probado con paquetes sintéticos
([SYNTHMATE_CONTRACT](../integrations/SYNTHMATE_CONTRACT.md)). Si el paquete auténtico difiere de
las hipótesis allí listadas, anótalo: es la primera corrección prevista.

### B2. Una sesión de una vez — 3 min

| # | Petición en el chat (o plan) | Esperado | Resultado |
| --- | --- | --- | --- |
| B2.1 | «Prepárame una sesión de piano orgánico» (`prepare_template`) | Plan con las pistas que caben (Lite) y lo omitido; sonidos nativos encontrados o «no encontrado» | |
| B2.2 | Aprobar | Pistas nuevas junto a las existentes; ninguna borrada ni renombrada | |
| B2.3 | «En Piano escribe Lam, Fa, Do, Sol en 4 compases» | Clip con acordes | |

### B3. Sonido y vuelta atrás — 2 min

| # | Paso | Esperado | Resultado |
| --- | --- | --- | --- |
| B3.1 | «Haz el sonido de Piano más brillante, sutil» → aprobar | Tarjeta con el parámetro antes → después | |
| B3.2 | Botón **A · antes** | Live vuelve al valor anterior; el resto de parámetros igual | |
| B3.3 | Mover a mano ese parámetro en Live y pulsar **B · después** | No toca tu cambio y lo avisa | |

### B4. Directo (0.4) — 3 min

| # | Paso | Esperado | Resultado |
| --- | --- | --- | --- |
| B4.1 | «Prepara el set para tocar en directo: escenas Intro, Verso, Estribillo» | Nombres de escena y cuantización | |
| B4.2 | Con todo sonando, **«Parar todo»** | Para clips y transporte al instante | |
| B4.3 | Tocar en una pista MIDI armada sin grabar y pedir Capture MIDI | Clip nuevo con lo tocado | |

### B5. Claude por MCP — 3 min

| # | Paso | Esperado | Resultado |
| --- | --- | --- | --- |
| B5.1 | Ajustes › Integraciones: estado de Claude Desktop / Claude Code; «Probar ahora» | Lectura correcta de Live y plan «Prueba de conexión» (rechazarlo) | |
| B5.2 | Desde Claude: «¿Qué pistas y tempo tiene mi set?» | Datos reales (no «simulated») | |
| B5.3 | Desde Claude: «Prepara una sesión Electronic Live con StudioMate» | Tarjeta en StudioMate con origen Claude; Claude no puede aprobarla | |
| B5.4 | Aprobar en StudioMate | Claude ve «applied» con `get_request_status` | |
| B5.5 | Desde Claude, pedir importar un `.smx` | Rechazado: las importaciones solo se preparan en la app | |

## C. Humano — 15–20 min

| # | Paso | Qué decides | Resultado |
| --- | --- | --- | --- |
| C1 | Surge XT: arrastrar *Surge XT* a la pista *base* y «Open Patch…» con `01 … (Surge XT).fxp` de la carpeta de importación | ¿Suena parecido al stem? (los efectos de SynthMate no viajan) | |
| C2 | Escuchar los stems importados contra la mezcla de referencia | ¿Alineados, sin desfase? | |
| C2b | Editar el MIDI importado (paquete nuevo): mover notas, cambiar el sonido nativo; comparar «Tal como suena» con su stem | ¿Se edita con normalidad? ¿El arpegio / Fantasma suena como en SynthMate, sin duplicarse? | |
| C3 | Escuchar la plantilla con el NP-32 | ¿Una nota suena una sola vez? ¿Latencia cómoda? | |
| C4 | Asistente local con Live sonando, **modo directo encendido** y «Responder igualmente» con `qwen3.5:4b` | ¿Cortes audibles? CPU de Live | |
| C5 | Modo compañero (360–480 px) junto a Live | ¿Legible, sin elementos de desarrollo? | |
| C6 | [SynthMate y Live juntos](../integrations/SYNTHMATE_LIVE_SYNC.md): plantilla «SynthMate Studio», Link activado en ambos, IAC para MIDI (la configuración la haces tú) | ¿Tempo y fase compartidos? ¿Sin notas duplicadas ni realimentación? | |
| C6b | Tocar a la vez: NP-32 en Live, SynthMate generando, grabar su salida por la IXO22 | ¿Latencia y CPU aceptables? ¿Qué flujo de interpretación te sirve? | |
| C7 | «Archivo › Reunir todo y guardar» en Live (tú) | El set abre de nuevo con todo | |

## Después

- Si algo falla: Ajustes › Ableton Live › «Restaurar» y reiniciar Live. La carpeta de importación
  se puede borrar a mano; StudioMate nunca la reutiliza.
- Pasar los ✔ a la matriz (`scripts/professional/capabilities.mjs`, estado `verified-live`) y
  regenerar con `node scripts/professional/build-matrix.mjs`.
- Lo que falle se convierte en una lista de correcciones (solo correcciones, estabilidad y tu
  configuración; ninguna función nueva).
- Pendientes de la validación anterior (Prompt 06: emparejamiento al cambiar de set, M0 con cargas
  largas, escrituras previas a 0.4, clientes MCP externos) quedan cubiertos en B2–B4; el resto
  está en [WRITE_VALIDATION](WRITE_VALIDATION.md) y el [protocolo de rendimiento](PERFORMANCE_PROTOCOL.md).
