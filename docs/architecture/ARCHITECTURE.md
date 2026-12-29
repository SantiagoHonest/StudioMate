# Arquitectura

## Vista general

```
Cliente MCP (Claude, Codex, …) ──stdio──► mcp-server ──socket Unix (desktop.sock)──┐
Persona / script ─────────────────────► cli ──────────┐                            │
StudioMate Desktop (Vue) ─► Tauri (Rust, llavero) ─stdio─► desktop-host ◄─────────────┘
                                                      │   (política y autorizaciones, propuestas,
                                                      │    planes, emparejamiento, chat)
                                                      ▼
                                              core (Executor + policy + plans + write specs)
                                                      │ AbletonAdapter
                                   ┌──────────────────┴───────────────┐
                              simulator          ableton ──socket Unix──► StudioMateProbe (en Live)
```

Con clientes externos, el razonamiento ocurre en el cliente. El chat interno razona con el proveedor
elegido (Ollama local por defecto; OpenAI, Anthropic o compatible solo si se activan). En todos los
casos, StudioMate solo ejecuta operaciones tipadas y la misma política decide.

## Módulos

| Paquete | Responsabilidad | Depende de |
| --- | --- | --- |
| `contracts` | Operaciones y esquemas, errores, `AbletonAdapter`, contratos futuros | zod |
| `music` | Teoría musical determinista (acordes ES/EN, tonalidades, grados, conducción de voces, ritmo, baterías, transformaciones, análisis), sin dependencias ni E/S | — |
| `audio-analysis` | Prototipo M3: LUFS, true peak, bandas y correlación sobre búferes PCM; sin captura | — |
| `synthmate` | Lector seguro de paquetes `.smx` de SynthMate (ZIP sin compresión, CRC, rutas, MIDI, WAV/FLAC, esquemas); no ejecuta nada del paquete | zod |
| `core` | Permisos, validación, idempotencia, cola, límites, timeouts por categoría, registro, planes, flujos musicales (`workflow-*.ts`), diseño sonoro acotado (`sound-design.ts`) | contracts, music |
| `simulator` | Adaptador en memoria con límites por edición y fallos inyectables | contracts |
| `ableton` | Adaptador real (solo lectura), Remote Script en Python, instalador | contracts, zod |
| `mcp-server` | Traduce operaciones a herramientas MCP por stdio | core, simulator, SDK |
| `cli` | Operaciones y workflows declarativos sin IA | core, simulator |
| `desktop-host` | Proceso de confianza: sesión, política y autorizaciones temporales, tarjetas de propuesta, planes, comprobación del resultado, emparejamiento, historial, servicio del script, socket para clientes MCP, proveedores de chat (un único `fetch` en `provider-http.ts`) | core, ableton, simulator, contracts |
| `apps/desktop` | Interfaz Vue 3 + Pinia centrada en el chat; Tauri guarda las claves en el llavero y las inyecta en el proceso de confianza (nunca pasan por la interfaz) y recuerda la ventana | desktop-host (por stdio) |

Flujos musicales (Prompt 06): `contracts/src/workflow-catalog.ts` declara 15 flujos (objetivo,
parámetros, operaciones que produce, precondiciones, verificación, fallo y alternativas) y
`core/src/workflow-registry.ts` los ejecuta: leen Live, calculan las notas con `music` y devuelven
un plan normal. El chat solo ofrece al modelo los flujos relevantes para la petición; los clientes
MCP los ven como herramientas que proponen. El Remote Script 0.4 está dividido en `reader.py`,
`live_state.py` (lecturas de directo), `writer.py`, `changes.py`, `changes_live.py` y `checks.py`,
y su `hello` declara las lecturas y cambios que conoce: las operaciones de 0.4 no se ofrecen con
un script anterior. Permisos y detección de capacidades viven dentro de `core` y del contrato
del adaptador.

Fase 07: `prepare_template` (16.º flujo) usa los perfiles y plantillas declarativos de
`contracts/src/studio-profiles.ts`. La importación de SynthMate (`core/src/synthmate-import.ts`,
puro) convierte una inspección y las elecciones de la persona en un plan de hasta 160 pasos;
`desktop-host/src/synthmate-import.ts` es el único sitio que lee el `.smx` elegido y copia sus
archivos a `~/Music/StudioMate/Imports/<id>/` (carpeta nueva siempre). Las operaciones
`import_midi_clip` e `import_audio_clip` son **solo de la app**: ni el MCP ni el asistente pueden
proponerlas. El Remote Script 0.5 añade `changes_import.py`, que reconstruye la ruta a partir de
dos nombres validados y comprueba que queda dentro de la carpeta de importaciones. La memoria de
sonido (`desktop-host/src/sound-memory.ts`) guarda antes/después de cada `set_device_parameter`
aplicado para el A/B; se borra al desconectar.

## Flujo de una escritura

operación conocida → permiso (política + autorización temporal, nunca para origen externo) →
esquema → pistas protegidas → `requestId` duplicado → límite por minuto → comprobación previa del
`WRITE_SPECS` (hueco libre, pista MIDI, sin instrumento…) → vista previa antes/después → propuesta o
aplicación → `adapter.applyChange` con timeout/cancelación → `changes.py` en Live → relectura del
resultado (`verify.ts`) → registro.

Cada operación de cambio se describe una vez en `core/src/write-specs.ts` (comprobación, vista
previa y cambio genérico) y el script la ejecuta en `changes.py`. Un plan (`core/src/plans.ts`) es
una lista de esos pasos con referencias entre ellos, validada y aprobada por huella. Los flujos
deterministas (`core/src/workflows.ts`, p. ej. preparar una sesión) construyen esos pasos a partir
de valores planos, para modelos pequeños.

## Decisiones

| # | Decisión | Motivo | Coste asumido |
| --- | --- | --- | --- |
| D1 | TypeScript estricto, Node, pnpm workspaces | Preferencia del encargo; SDK MCP oficial | Runtime Node a empaquetar |
| D2 | SDK MCP v2 (`@modelcontextprotocol/server` 2.6.0) | Línea estable; v1 no tendrá la spec 2026-07-28 | API reciente; fijada en versión exacta |
| D3 | TypeScript 6.0.3, no 7.x | `typescript-eslint` exige `<6.1.0` | Actualizar cuando lo soporte |
| D4 | pnpm 11, no 12 | Versión mayor anterior, más rodada; Corepack fija la versión | — |
| D5 | Sin SQLite | No hay datos que persistir | La idempotencia no sobrevive a reinicios |
| D6 | `requestId` obligatorio en escrituras MCP | Protege de reintentos sin adivinar intenciones | Si el modelo inventa otro id, se duplica |
| D7 | Adaptador como única frontera con Live | Simulador y puente real intercambiables | El puente debe garantizar atomicidad |
| D8 | Herramientas de alto nivel, respuestas compactas, lista paginada | Modelos locales pequeños | Menos granularidad |
| D9 | Remote Script propio + socket Unix | Ver [alternativas](../research/MCP_ALTERNATIVES.md) | Más trabajo que un fork |
| D10 | No usar Extensions SDK como base | Solo Suite y en beta | Revisar al estabilizarse |
| D11 | Adaptador explícito, sin respaldo al simulador | Nunca presentar datos inventados como reales | Hay que indicar `--adapter` |
| D12 | CLI y MCP en `read-only` con Live real; cambios solo desde Desktop emparejado | Defensa en profundidad; el token de transporte no autoriza cambios | Un cliente externo no puede proponer cambios todavía |
| D13 | Un proceso de confianza en TypeScript tras Tauri, en vez de reescribir el núcleo en Rust | Una sola política para todos los clientes | Binario de ~114 MB con Node embebido |
| D14 | Emparejamiento por sesión de Live con código en la barra de estado; clave solo en memoria | Sin secretos en disco legibles por un agente | Hay que emparejar al abrir Live ([detalle](../security/AUTHORIZATION.md)) |
| D15 | Real Live como máximo «preguntar» salvo autorización temporal en memoria, solo para operaciones verificadas | El permiso de un archivo editable no puede habilitar cambios solos | La autonomía se pierde al cerrar la app |
| D16 | Clientes MCP → Desktop por socket Unix local en vez de dar la clave al MCP | Un agente con terminal nunca tiene la clave; Desktop aplica la política y pregunta | Desktop debe estar abierto |
| D17 | Proveedores con `fetch` propio, sin SDK de los fabricantes | Un único punto de red auditable con lista de destinos y sin redirecciones | Mantener el formato de cada API |
| D18 | Llavero vía FFI de Security.framework en Rust (`core-foundation`, ya en el lockfile) | Sin dependencias nuevas; las claves no tocan disco ni la interfaz | Solo macOS |
| D19 | Interfaz centrada en el chat con tarjetas de aprobación en línea | La aprobación ocurre donde está el contexto; ver [rediseño](../design/REDESIGN.md) | — |
| D20 | La app sigue la sesión del script (`sessionId` + `setId`) y liga planes y autorizaciones a esa identidad | Un set nuevo invalida lo aprobado para el anterior sin perder la intención; ver [autorización](../security/AUTHORIZATION.md#ciclo-de-vida-de-la-conexión) | Cambiar de set pide emparejar otra vez hasta el script 0.3.1 ([investigación](../security/PAIRING_RESEARCH.md)) |
| D21 | Errores con código estructurado (`NOT_PAIRED`, `WRITES_LOCKED`, `SESSION_CHANGED`) y textos fijos en app y asistente | El modelo no interpreta causas técnicas; la interfaz no depende de leer mensajes | Más códigos que mantener en MCP y UI |

## Puente con Live (lectura validada en Live 12.4.17 Lite)

- **Sin hilos:** Live llama a `update_display()` en su hilo principal (~100 ms); ahí se atiende el
  socket en modo no bloqueante y se lee el modelo. Trabajo acotado por ciclo.
- **Transporte:** socket Unix en `~/Library/Application Support/StudioMate/run` (directorio
  `0700`, socket `0600`), JSON por líneas, versión de protocolo, token aleatorio de 256 bits, ids
  sin repetición, petición ≤ 4 kB, respuesta ≤ 512 kB, ≤ 4 clientes, cierre por inactividad.
- **Capas:** `bridge.py` (transporte, sin música), `reader.py` (solo lecturas), `writer.py`
  (opcional: emparejamiento y verificación de firma) y `changes.py` (opcional: lista cerrada de
  tipos de cambio). Cada respuesta
  lleva el tiempo que ocupó el hilo principal (`elapsedMs`).
- **Cliente:** conexión persistente, reconecta en la siguiente petición, valida toda respuesta.
- **Sin TCP.** En Windows no hay alternativa implementada (el Python de Live no ofrece allí
  `AF_UNIX`; sin verificar): habrá que diseñar named pipe o loopback autenticado.
- **Latencia medida:** unos 100 ms por consulta (un ciclo de `update_display`); ver
  [informe de lectura](../testing/READ_PHASE_REPORT.md).

## Modo assisted

La escritura crea una propuesta (10 min) y no aplica nada. Una persona la aprueba en otro
terminal (`studiomate approvals approve <id>`) y el modelo repite la misma llamada. Se rechaza si
cambiaron los argumentos o el set; cada aprobación sirve una vez. Los `requestId` aplicados e
inciertos se guardan en un diario (solo ids y hashes).

## Reversibilidad

Cada cambio va dentro de `begin_undo_step`/`end_undo_step` (que agrupe en Live: sin comprobar).
Después se vuelve a leer el resultado. Ante un resultado incierto, se pregunta al script
(`was_applied`) y nunca se reintenta automáticamente. No se promete atomicidad.

## Compactación de contexto

`get_studio_state` como punto de entrada, `list_tracks` paginado (máx. 50), detalles bajo demanda,
errores cortos. `tools/list` ocupa ~4,4 kB (≈1.100 tokens, estimado).
