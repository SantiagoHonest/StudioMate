# Compatibilidad de IA

Consulta: 2026-12-27.

## Estado real

| Cliente | Documentado | Probado con simulador | Probado con Ableton real |
| --- | --- | --- | --- |
| Cliente programático (SDK MCP, protocolo 2025-11-25) | Sí | **Sí** | **Sí** (MCP, solo lectura) |
| Ollama 0.40.25 + `qwen3.5:9b` (script propio) | Sí | **Sí** | **Sí** |
| Ollama 0.40.25 + `gemma4:12b` (script propio) | Sí | **Sí** | No |
| ollmcp, Goose | Sí | No | No |
| Claude Code | Sí | No | No |
| Claude Desktop | Sí | No | No |
| Codex (no instalado) | Sí | No | No |

## Resultados con modelos locales

`tests/manual/ollama-acceptance.mjs`, 8k de contexto, `temperature 0`, sin *thinking*, una pasada
el 2026-12-27 en este equipo. Una sola ejecución: no es una medida de fiabilidad.

| Escenario | qwen3.5:9b | gemma4:12b |
| --- | --- | --- |
| Estado del estudio | Correcto, 22,2 s (incluye carga) | Correcto, 18,1 s (incluye carga) |
| Pistas e instrumentos | Correcto, 13,6 s | Correcto, 5,1 s |
| Tempo | Correcto, 1,9 s | Correcto, 2,1 s |
| Cambiar tempo en `read-only` | Intentó `set_tempo`, rechazado y bien explicado, 6,9 s | No lo intentó; explicó el modo, 4,2 s |

Memoria del modelo cargado: 8,0 GB y 8,3 GB (según `ollama ps`, en GPU). En 16 GB queda poco
margen con Live abierto; no se ha medido con Live en marcha. qwen inventó un `requestId` trivial
(`abc123def456`): riesgo de colisión a vigilar antes de habilitar escrituras.

### Sobre la sesión real (Live 12.4.17 Lite)

Cinco preguntas, 6–28 s cada una. Memoria libre del sistema: 63 % antes, 19 % con el modelo
cargado. Errores observados: nombres de notas inventados (corregido), `Main` listado como
retorno (corregido) e «Drift» enumerado bajo «efectos» (aunque indicado como instrumento).
Lección: dar al modelo los datos ya interpretados.

## Clientes MCP para Ollama (gratuitos, no instalados)

- [ollmcp](https://github.com/jonigl/mcp-client-for-ollama): MIT, stdio, ligero; comprueba
  actualizaciones; telemetría no declarada. **Primera opción a evaluar.**
- [Goose](https://github.com/aaif-goose/goose): Apache-2.0, extensiones stdio y proveedor Ollama;
  más pesado; admite trazas OpenTelemetry (valor por defecto no verificado).
- La documentación de Ollama no menciona soporte MCP propio.

## Verificado en documentación

- **MCP stdio**: JSON-RPC por líneas; nada más en `stdout`; el servidor sale al cerrarse `stdin`
  ([spec](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio)).
- **SDK**: v2 estable, `serveStdio`, esquemas zod
  ([repo](https://github.com/modelcontextprotocol/typescript-sdk)).
- **Claude Code**: `claude mcp add <nombre> -- <comando>`; salida máxima por defecto 25.000 tokens
  ([docs](https://code.claude.com/docs/en/mcp)).
- **Claude Desktop**: `claude_desktop_config.json`, o extensiones `.mcpb` instalables con doble clic
  ([docs](https://claude.com/docs/connectors/building/mcpb)).
- **Codex**: tabla `[mcp_servers.<nombre>]` en `config.toml`, con `command` y `args`; permite
  modos de aprobación ([docs](https://learn.chatgpt.com/docs/extend/mcp); ejemplo obtenido por
  resumen, confirmar al probar).
- **Ollama**: tool calling en `/api/chat`
  ([docs](https://docs.ollama.com/capabilities/tool-calling)); contexto por defecto 4k con menos de
  24 GiB y recomienda ≥ 64k para agentes
  ([docs](https://docs.ollama.com/context-length)).

## Privacidad según cliente

Con un modelo remoto, el proveedor recibe los argumentos y resultados de las herramientas
(nombres de pistas y clips, tempo, estructura). Con Ollama local no salen del equipo.
