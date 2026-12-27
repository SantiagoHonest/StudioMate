# Arquitectura

## Vista general

```
Cliente MCP (Claude, Codex, …) ──stdio──► mcp-server ─┐      (solo lectura en Live real)
Persona / script ─────────────────────► cli ──────────┤
StudioMate Desktop (Vue) ─► Tauri (Rust) ─stdio─► desktop-host ─┤  (política, propuestas,
                                                      │         emparejamiento, chat Ollama)
                                                      ▼
                                              core (Executor + policy)
                                                      │ AbletonAdapter
                                   ┌──────────────────┴───────────────┐
                              simulator          ableton ──socket Unix──► StudioMateProbe (en Live)
```

Con clientes externos, el razonamiento ocurre en el cliente. El chat interno razona con un modelo
local de Ollama. En ambos casos, StudioMate solo ejecuta operaciones tipadas.

## Módulos

| Paquete | Responsabilidad | Depende de |
| --- | --- | --- |
| `contracts` | Operaciones y esquemas, errores, `AbletonAdapter`, contratos futuros | zod |
| `core` | Permisos, validación, idempotencia, cola, límites, timeouts, registro, opciones | contracts |
| `simulator` | Adaptador en memoria con límites por edición y fallos inyectables | contracts |
| `ableton` | Adaptador real (solo lectura), Remote Script en Python, instalador | contracts, zod |
| `mcp-server` | Traduce operaciones a herramientas MCP por stdio | core, simulator, SDK |
| `cli` | Operaciones y workflows declarativos sin IA | core, simulator |
| `desktop-host` | Proceso de confianza de la app: sesión, política, propuestas en memoria, emparejamiento, historial, chat con Ollama, ejemplos MCP | core, ableton, simulator, mcp-server |
| `apps/desktop` | Interfaz Vue 3 + Pinia y envoltorio Tauri. Solo muestra y pregunta | desktop-host (por stdio) |

Aplazados hasta que haya una necesidad real: perfiles, catálogo de sonidos, workflows musicales
propios (hoy basta el JSON de la CLI), integraciones y diagnóstico (lo cubren `get_studio_state` y
los errores de arranque). Permisos y detección de capacidades viven dentro de `core` y del contrato
del adaptador.

## Flujo de una escritura

operación conocida → permiso → esquema → `requestId` duplicado → límite por minuto → cola serie →
(confirmación si es destructiva) → adaptador con timeout/cancelación → registro.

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
| D15 | Real Live como máximo «preguntar» en esta fase | El permiso de un archivo editable no puede habilitar cambios solos | Sin autonomía real todavía |

## Puente con Live (lectura validada en Live 12.4.17 Lite)

- **Sin hilos:** Live llama a `update_display()` en su hilo principal (~100 ms); ahí se atiende el
  socket en modo no bloqueante y se lee el modelo. Trabajo acotado por ciclo.
- **Transporte:** socket Unix en `~/Library/Application Support/StudioMate/run` (directorio
  `0700`, socket `0600`), JSON por líneas, versión de protocolo, token aleatorio de 256 bits, ids
  sin repetición, petición ≤ 4 kB, respuesta ≤ 512 kB, ≤ 4 clientes, cierre por inactividad.
- **Capas:** `bridge.py` (transporte, sin música), `reader.py` (solo lecturas) y `writer.py`
  (opcional: emparejamiento y tres cambios firmados). Cada respuesta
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
