# Validación conjunta StudioMate 1.0 RC1 + SynthMate

Una sola lista para comprobar en Ableton real lo que hoy solo está probado en el simulador o
contra Live falso. **Nada de los scripts 0.4 y 0.5 está verificado en Live todavía.** Marca cada
fila con ✔ / ✘ + nota. Lo que falle no se da por bueno.

| Bloque | Quién | Tu tiempo |
| --- | --- | --- |
| **A** Automático, sin Live | El agente (ya hecho; repetir antes de instalar) | 0 min |
| **B** Live + set desechable, aprobaciones agrupadas | Tú apruebas; StudioMate hace y comprueba | ~20 min |
| **C** Humano: escuchar, tocar, decidir | Tú | ~15–20 min |

Se hace **una sola vez**. SynthMate ya exporta el contrato 2.1 (M13). Después solo habrá
correcciones, estabilidad y configuración de tu estudio.

Material: Live 12.4.17 Lite, un **set nuevo desechable** por paquete (con las menos pistas
posibles), el DMG de [CURRENT_STATUS](../roadmap/CURRENT_STATUS.md), Surge XT (ya instalado), el
NP-32 conectado, Claude Desktop o Claude Code y estos paquetes, todos en
`~/Documents/REPOS SRM/SynthMate/audition/interop-studiomate/` salvo el último:

- `A.smx`: piano íntimo, 72 BPM 4/4, Fantasma.
- `B.smx` (y `B-segunda-exportacion.smx`): Surge XT con arpegiador, batería, efectos tras Surge.
- `C.smx`: 100 BPM 3/4, nueve fuentes (una en mute), audio grabado, Surge XT.
- `~/Downloads/synthmate-ableton-mi-primer-proyecto-2026-12-28.smx`: paquete anterior a 2.1.

## A. Automático (sin Live)

| # | Comprobación | Cómo | Resultado |
| --- | --- | --- | --- |
| A1 | Tipos, lint, formato, 267 + 14 pruebas (simulador, Live falso, seguridad, MCP, interfaz, contrato `.smx` 2.1) | `corepack pnpm run verify` | ✔ 2026-12-29 |
| A2 | A, B, C y los paquetes anteriores: inspección, plan de los tres modos e importación completa | `node scripts/eval/smx-packages.mjs <paquetes>` | ✔ 2026-12-29, simulador Lite vacío |
| A3 | Asistente local (Ollama) elige el flujo correcto | `node scripts/eval/assistant-eval.mjs --model …` | ✔ 4b 11/11, 9b 9/11 ([detalle](../research/AI_COMPATIBILITY.md)) |
| A4 | El bundle incluye todos los archivos del script 0.5 | Prueba del instalador | ✔ |

## B. Live con set desechable (aprobaciones agrupadas)

### B0. Instalación (requiere tu autorización en ese momento) — 3 min

| # | Paso | Esperado | Resultado |
| --- | --- | --- | --- |
| B0.1 | Salir de StudioMate Desktop e instalar `StudioMate_0.9.0_aarch64.dmg` (SHA-256 `007e20b048d96c1ffed384e18a3b3394bd395eb6a2255b9303d8c4a166ab2b45`; compruébalo con `shasum -a 256`); antes, expulsa en Finder los 8 volúmenes «StudioMate…» antiguos | La app abre; Ajustes › Diagnóstico muestra la versión | |
| B0.2 | Ajustes › Ableton Live › «Actualizar» a **0.5.0 con escritura** | Copia de seguridad del script anterior; pide reiniciar Live | |
| B0.3 | Reiniciar Live (tú), abrir el set desechable y emparejar | Cabecera «Ableton · emparejado»; Diagnóstico: script 0.5.0 | |

Volver atrás: Ajustes › Ableton Live › «Restaurar» y reiniciar Live.

### B1. Importar desde SynthMate — ~10 min

Los números son los de un set **sin pistas previas**, calculados en el simulador. Si Live te obliga
a dejar una pista, A, B y el anterior caben igual; C pedirá omitir una capa más.
Activa «Secciones como escenas» donde se indique.

| # | Paquete y modo | Esperado | Resultado |
| --- | --- | --- | --- |
| B1.1 | **A, Híbrida** | 72 BPM 4/4; 5 pistas de audio con los colores de SynthMate, desde el compás 1 y sin warp; localizadores Intro@1, Tema@5, Respiro@13; ningún fader movido | |
| B1.2 | Repetir B1.1 en el mismo set | Bloqueado: tramo ocupado o sin pistas libres; nada se sobrescribe | |
| B1.3 | **A, Edición**, con escenas | 5 pistas MIDI, 10 clips de escena; Melodía con 36 notas (ya trae el Fantasma); Teclas a +1,3 dB; las filas avisan de que sin instrumento no suenan | |
| B1.4 | **B, Híbrida**, con escenas | 118 BPM; 7 pistas: Base, Destellos y Melodía en audio, Pulso y Ritmo en audio + MIDI silenciado; 4 clips de escena; Entrada@1, Groove@5, Salida@13 | |
| B1.5 | B, clips MIDI de Pulso y Ritmo | Pulso: 129 notas arpegiadas. Ritmo: notas 36, 37, 38, 42, 45, 47, sin golpes en Salida | |
| B1.6 | **B segunda exportación**, Edición | Clips MIDI idénticos a los de B | |
| B1.7 | **C, Híbrida** | 100 BPM y **3/4**; 8 pistas de audio, Destellos fuera (silenciada y sin sitio); A@1, B@5, Puente@13, Final@15; avisos de mezcla con mute y de limitador | |
| B1.8 | **C, Edición**, con escenas (set nuevo) | 7 MIDI + 1 audio (Instrumento); Base a −4,7 dB, Teclas +1,3 dB; 24 clips de escena; se aplica entero, sin «demasiados cambios» | |
| B1.9 | C: elegir además Destellos | «9 de 8»: no deja preparar el plan y propone estrategias | |
| B1.10 | **Paquete anterior**, Híbrida | 50 BPM, 6 localizadores; Base en audio + MIDI silenciado, Colchón y Ritmo en audio; sin faders | |

El diálogo puede mostrar algún compás más que la canción (A 14, B 17, C 19): son las colas del
audio y de las últimas notas.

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
| C1 | B: arrastrar *Surge XT* a la pista MIDI *Pulso*, «Open Patch…» › `02 Pulso (Surge XT).fxp`; activar esa pista y silenciar «Pulso · audio» | ¿Mismo ritmo y carácter? Sin Cinta ni Espacio; el parche suena una quinta arriba en ambos. No tiene que ser idéntico muestra a muestra | |
| C2 | A, B y C en híbrido contra su `audio/mix.wav` (en `…/paquete/audio/`) | A y B deben sonar igual. C: sin Destellos y con picos algo más fuertes (el limitador de SynthMate no está) | |
| C2b | A en Edición: asignar un piano a Melodía y Teclas; mover notas | ¿Se edita con normalidad? ¿El Fantasma suena una sola vez? | |
| C2c | B: el kit de Live de la pista MIDI *Ritmo* (quitar mute, silenciar su audio) | ¿Bombo, caja y charles caen en su pad? (StudioMate no puede comprobarlo) | |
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
