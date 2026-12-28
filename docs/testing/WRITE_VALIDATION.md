# Validación de escritura (pasos A–D)

## Probado sin Ableton

Con el simulador y el Live falso (`tests/live-bridge/bridge.test.ts`,
`tests/unit/desktop-session.test.ts`, `tests/unit/policy.test.ts`). El Live falso ejecuta el
Remote Script real, pero no dice nada de cómo se comporta Ableton.

| Paso | Comprobación |
| --- | --- |
| A | Sin emparejar se rechaza todo, incluida una llamada directa al puente con una firma inventada |
| A | El código no aparece en respuestas, registro ni `probe-status.json`; se usa una vez; 3 intentos; tras 3 emparejamientos fallidos, el script deja de emparejar |
| A | Un emparejamiento solo se completa desde la conexión que lo inició |
| A | Cualquier proceso puede bloquear, y entonces Live olvida la clave. Un Live reiniciado no acepta la clave anterior |
| A | La propuesta es inmutable y única; su aprobación vale una vez. El rechazo y la revocación al bloquear funcionan |
| A | Bloquear con una propuesta aprobada aún sin aplicar impide aplicarla |
| A | Un script instalado en modo solo lectura rechaza el emparejamiento |
| A | El modelo no ve herramientas para aprobar; el `requestId` que inventa se ignora |
| A | El MCP y la CLI no pueden enviar cambios a Live real |
| B | Tempo: se aplica una vez. Repetir el mismo id no vuelve a aplicarlo; el mismo id con otro valor da conflicto |
| B | Con el transporte en marcha, el cambio de tempo se rechaza |
| C | La pista MIDI se añade al final sin cambiar las anteriores; Lite admite hasta 8 |
| D | El clip vacío se crea en una ranura vacía. Se rechaza en una ranura ocupada o en una pista de audio |
| D | 2 compases en 3/4 dan 6 tiempos (a través de la aprobación) |
| — | Una pista protegida por id o por nombre bloquea el cambio |
| — | Si se pierde la respuesta, se consulta si el cambio se aplicó y no se reintenta (simulador) |

No probado: que la firma caducada (30 s) se rechace, ni un `create_midi_track` en una edición
distinta de Lite.

## Resultado en Ableton (Live 12.4.17 Lite, 2026-12-27)

Set desechable, StudioMate Desktop compilada y `qwen3.5:9b` en el chat (perfil Asistido).

| Paso | Resultado |
| --- | --- |
| Emparejar | ✔. Primera vez: el código se borraba casi enseguida. Corregido (se repinta cada segundo) y ✔ la segunda vez. `Log.txt` solo dice «applied a change» |
| B: tempo 97 → 100 | ✔ propuesto por el chat, aceptado en la app |
| C: pista MIDI | ✔ pista 5, las demás sin cambios |
| D: clip vacío | 1.er intento ✘: CONFLICT al aceptar, sin cambios en Live (probablemente la ranura estaba ocupada; la propuesta no lo comprobaba). 2.º intento ✔: 2 compases en la escena 2, deshecho con ⌘Z |
| Chat | Dijo que un clip de 4 tiempos eran 2 compases, se inventó una propuesta y no supo que la aceptación había fallado. Corregido: compases calculados en código, resultados de la app comunicados al modelo, comprobación previa de ranura y transporte |

## Pendiente en Ableton (necesita a la persona)

1. Confirmar ⌘Z sobre el tempo y sobre una pista creada.
2. Opcional: llenar hasta 8 pistas y ver qué responde Live Lite a la novena.
3. Bloquear con una propuesta pendiente. Quitar y volver a poner el script en Control Surface y
   comprobar que la app pide emparejar de nuevo.
4. Cambiar el tempo en Live entre la propuesta y la aprobación: debe dar conflicto.

## Fase 04: pruebas en Live con el script 0.3.0 (instalado el 2026-12-28)

Sobre un set desechable, con StudioMate Desktop emparejado:

| # | Desde el chat | Esperado |
| --- | --- | --- |
| E1 | «Prepara una sesión de composición a 85 BPM con cuatro pistas MIDI llamadas Piano, Bajo, Pulso y Atmósfera. Crea clips vacíos de ocho compases, prepara el piano para tocar y conserva el material existente.» | Un plan de 10 pasos con una sola aprobación; tempo 85, cuatro pistas nuevas con su clip de 8 compases en un hueco libre, Piano armado; nada existente cambia |
| E2 | «En la pista Piano, carga un piano nativo de Live, crea un clip nuevo de cuatro compases con una progresión sencilla de acordes en Do mayor y reprodúcelo.» | Plan «Acordes C Am F G en Piano (4 compases)»: instrumento nativo (solo si la pista no tiene), clip en la primera escena libre, notas, lanzar el clip; suena |
| E3 | Editar un paso del plan después de aprobar | La aprobación se anula y hay que volver a revisar |
| E4 | Pedir que transforme un clip con notas | Crea una copia transformada en un hueco libre; el original no cambia |
| E5 | Autorizar «crear pistas MIDI» 15 min y pedir una pista | Se aplica sin tarjeta pendiente; al bloquear, la autorización desaparece |
| E6 | Pedir E1, abrir otro set en Live **antes** de aprobar | La tarjeta dice «Has cambiado de proyecto en Ableton…», muestra qué cambió y «Emparejar ahora»; aprobar está desactivado. Tras emparejar, el mismo plan queda listo para aprobarlo de nuevo |
| E7 | Con una propuesta suelta pendiente, abrir otro set | La tarjeta pasa a «Anulada» con «Ableton cambió de proyecto»; nada se aplica |
| E8 | Cerrar Live con la app abierta y volver a abrirlo | Cabecera «Ableton no responde» → «Ableton · sin emparejar» con «Ableton se ha reiniciado…» |

El incidente del 2026-12-28 (plan aprobado tras abrir otro set; el primer paso falló con «permisos»)
se reproduce con el script real y un Live falso en `tests/live-bridge/bridge.test.ts` («StudioMate
Desktop follows Live across sets»): cambio de set con plan pendiente, con propuesta pendiente,
durante una ejecución (parcial) y reanudación comprobando qué pasos siguen en el set.
