# Validación única de StudioMate 1.0 RC (Prompt 07)

Una sola lista para comprobar en Ableton real lo que hoy solo está probado en el simulador o
contra Live falso. **Nada de los scripts 0.4 y 0.5 está verificado en Live todavía.** Marca cada
fila con ✔ / ✘ + nota. Lo que falle no se da por bueno.

| Bloque | Quién | Tu tiempo |
| --- | --- | --- |
| **A** Automático, sin Live | El agente (ya hecho; repetir antes de instalar) | 0 min |
| **B** Live + set desechable, aprobaciones agrupadas | Tú apruebas; StudioMate hace y comprueba | ~15 min |
| **C** Humano: escuchar, tocar, decidir | Tú | ~10–15 min |

Material: Live 12.4.17 Lite, una **copia desechable** de `prueba-studiomate.als`, el DMG de la
sección «Después» de [CURRENT_STATUS](../roadmap/CURRENT_STATUS.md), el paquete
`~/Downloads/synthmate-ableton-mi-primer-proyecto-2026-12-28.smx`, el NP-32 conectado.

## A. Automático (sin Live)

| # | Comprobación | Cómo | Resultado |
| --- | --- | --- | --- |
| A1 | Tipos, lint, formato, 251 + 14 pruebas (simulador, Live falso, seguridad, MCP, interfaz) | `corepack pnpm run verify` | ✔ 2026-12-29 |
| A2 | El `.smx` real se inspecciona sin errores (capas, secciones, ritmo huérfano) | Prueba `synthmate-import` + inspección en la app | ✔ simulador |
| A3 | Asistente local (Ollama) elige el flujo correcto | `node scripts/eval/assistant-eval.mjs --model …` | ✔ 4b 11/11, 9b 9/11 ([detalle](../research/AI_COMPATIBILITY.md)) |
| A4 | El bundle incluye todos los archivos del script 0.5 | Prueba del instalador | ✔ |

## B. Live con set desechable (aprobaciones agrupadas)

### B0. Instalación (requiere tu autorización en ese momento) — 3 min

| # | Paso | Esperado | Resultado |
| --- | --- | --- | --- |
| B0.1 | Salir de StudioMate Desktop e instalar `StudioMate_0.9.0_aarch64.dmg` (SHA-256 `5283ba510b7d1dadb7315d4b70e06f5479c39d6d7e002cd8ef1ba1036daf8bad`; compruébalo con `shasum -a 256`); antes, expulsa en Finder los 8 volúmenes «StudioMate…» antiguos | La app abre; Ajustes › Diagnóstico muestra la versión | |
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

## C. Humano — 10–15 min

| # | Paso | Qué decides | Resultado |
| --- | --- | --- | --- |
| C1 | Surge XT: arrastrar *Surge XT* a la pista *base* y «Open Patch…» con `01 … (Surge XT).fxp` de la carpeta de importación | ¿Suena parecido al stem? (los efectos de SynthMate no viajan) | |
| C2 | Escuchar los stems importados contra la mezcla de referencia | ¿Alineados, sin desfase? | |
| C3 | Escuchar la plantilla con el NP-32 | ¿Una nota suena una sola vez? ¿Latencia cómoda? | |
| C4 | Asistente local con Live sonando, **modo directo encendido** y «Responder igualmente» con `qwen3.5:4b` | ¿Cortes audibles? CPU de Live | |
| C5 | Modo compañero (360–480 px) junto a Live | ¿Legible, sin elementos de desarrollo? | |
| C6 | (Opcional) [SynthMate y Live juntos](../integrations/SYNTHMATE_LIVE_SYNC.md): Link + IAC | ¿Tempo compartido, sin notas duplicadas? | |
| C7 | «Archivo › Reunir todo y guardar» en Live (tú) | El set abre de nuevo con todo | |

## Después

- Si algo falla: Ajustes › Ableton Live › «Restaurar» y reiniciar Live. La carpeta de importación
  se puede borrar a mano; StudioMate nunca la reutiliza.
- Pasar los ✔ a la matriz (`scripts/professional/capabilities.mjs`, estado `verified-live`) y
  regenerar con `node scripts/professional/build-matrix.mjs`.
- Pendientes de la validación anterior (Prompt 06: emparejamiento al cambiar de set, M0 con cargas
  largas, escrituras previas a 0.4, clientes MCP externos) quedan cubiertos en B2–B4; el resto
  está en [WRITE_VALIDATION](WRITE_VALIDATION.md) y el [protocolo de rendimiento](PERFORMANCE_PROTOCOL.md).
