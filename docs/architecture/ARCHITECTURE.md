# Arquitectura

## Vista general

```
Cliente MCP (Claude, Codex, …) ──stdio──► mcp-server ─┐
Persona / script ─────────────────────► cli ──────────┤
                                                      ▼
                                              core (Executor)
                                                      │ AbletonAdapter
                                   ┌──────────────────┴───────────────┐
                              simulator          ableton ──socket Unix──► StudioMateProbe (en Live)
```

El razonamiento ocurre en el cliente. StudioMate solo ejecuta operaciones tipadas.

## Módulos

| Paquete | Responsabilidad | Depende de |
| --- | --- | --- |
| `contracts` | Operaciones y esquemas, errores, `AbletonAdapter`, contratos futuros | zod |
| `core` | Permisos, validación, idempotencia, cola, límites, timeouts, registro, opciones | contracts |
| `simulator` | Adaptador en memoria con límites por edición y fallos inyectables | contracts |
| `ableton` | Adaptador real (solo lectura), Remote Script en Python, instalador | contracts, zod |
| `mcp-server` | Traduce operaciones a herramientas MCP por stdio | core, simulator, SDK |
| `cli` | Operaciones y workflows declarativos sin IA | core, simulator |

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
| D12 | Ableton real forzado a `read-only` en opciones, núcleo, adaptador y script | Defensa en profundidad | — |

## Puente con Live (implementado, pendiente de validar en Live real)

- **Sin hilos:** Live llama a `update_display()` en su hilo principal (~100 ms); ahí se atiende el
  socket en modo no bloqueante y se lee el modelo. Trabajo acotado por ciclo.
- **Transporte:** socket Unix en `~/Library/Application Support/StudioMate/run` (directorio
  `0700`, socket `0600`), JSON por líneas, versión de protocolo, token aleatorio de 256 bits, ids
  sin repetición, petición ≤ 4 kB, respuesta ≤ 512 kB, ≤ 4 clientes, cierre por inactividad.
- **Capas:** `bridge.py` (transporte, sin música) y `reader.py` (solo lecturas). Cada respuesta
  lleva el tiempo que ocupó el hilo principal (`elapsedMs`).
- **Cliente:** conexión persistente, reconecta en la siguiente petición, valida toda respuesta.
- **Sin TCP.** En Windows no hay alternativa implementada (el Python de Live no ofrece allí
  `AF_UNIX`; sin verificar): habrá que diseñar named pipe o loopback autenticado.
- **Latencia esperada:** hasta un ciclo (~100 ms) por lectura; sin medir en Live.

## Modo assisted

La escritura crea una propuesta (10 min) y no aplica nada. Una persona la aprueba en otro
terminal (`studiomate approvals approve <id>`) y el modelo repite la misma llamada. Se rechaza si
cambiaron los argumentos o el set; cada aprobación sirve una vez. Los `requestId` aplicados e
inciertos se guardan en un diario (solo ids y hashes).

## Reversibilidad (diseño, sin escrituras en Live todavía)

Antes de habilitarlas: una operación = un paso de deshacer de Live (por verificar), resultado
incierto → leer estado y decidir con el usuario, nunca reintento automático.

## Compactación de contexto

`get_studio_state` como punto de entrada, `list_tracks` paginado (máx. 50), detalles bajo demanda,
errores cortos. `tools/list` ocupa ~4,4 kB (≈1.100 tokens, estimado).
