# Compatibilidad de IA

Consulta: 2026-12-27.

## Estado real

| Cliente | Documentado | Probado con simulador | Probado con Ableton real |
| --- | --- | --- | --- |
| Cliente programático (SDK MCP, protocolo 2025-11-25) | Sí | **Sí** | **Sí** (MCP, solo lectura) |
| Ollama 0.40.25 + `qwen3.5:9b` (script propio) | Sí | **Sí** | **Sí** |
| Ollama 0.40.25 + `gemma4:12b` (script propio) | Sí | **Sí** | No |
| Chat interno de StudioMate Desktop + `qwen3.5:9b` | Sí | Con modelo falso | **Sí** (solo lectura, sin ventana) |
| ollmcp, Goose | Sí | No | No |
| Claude Code | Sí | No | No |
| Claude Desktop | Sí | No | No |
| Codex (no instalado) | Sí | No | No |
| OpenAI / Anthropic / compatible en el chat interno | Sí (API públicas) | Con proveedor falso (streaming, herramientas, cancelación) | **No**: llamadas de pago sin autorización |

### Clientes MCP en modo Desktop (fase 04)

La app genera una configuración por cliente (Ajustes › Integraciones MCP) que arranca el servidor
con `--adapter desktop --client <nombre>`. Así el cliente lee Live y sus peticiones de cambio
llegan a StudioMate Desktop como propuestas con su origen; nunca reciben la clave de escritura.
Cada configuración se marca **«Generada, sin verificar»** hasta que alguien la pruebe en ese
cliente. StudioMate no edita los archivos de configuración de otras apps.

### Cómo propone cambios el chat interno (fase 04, medido 2026-12-28)

El chat tiene tres herramientas de cambio:

- `prepare_session`: el modelo da valores planos y el núcleo arma el plan con sus referencias.
- `prepare_clip`: el modelo da la pista, el instrumento, los compases y los nombres de los acordes;
  el núcleo calcula las notas, la escena libre y el compás.
- `propose_plan`: pasos libres, descritos con una firma compacta por operación (~3 KB). Toda petición llega como **una** tarjeta de plan; si el modelo corrige su plan
en el mismo turno, el anterior se anula. Tras decidir, la persona pulsa «Continuar».

Criterio de éxito (85 BPM, cuatro pistas, clips de 8 compases, piano armado) con `qwen3.5:9b`
contra el simulador, 3 intentos por variante:

| Variante | Resultado | Tiempo |
| --- | --- | --- |
| Herramientas sueltas (antes) | Solo el tempo; el resto chocó con la propuesta pendiente | — |
| Solo `propose_plan` con esquema completo (25 KB) | 0/3: el esquema no cabe en 8k de contexto | 120–180 s |
| `propose_plan` compacto | 0/3 completos: referencias escritas como JSON inválido, pasos omitidos | 55–140 s |
| `prepare_session` | **3/3** planes de 10 pasos listos | 3–11 s |

Caso E2 («En la pista 1-MIDI, carga un piano nativo, crea un clip nuevo de cuatro compases con una
progresión sencilla en Do mayor y reprodúcelo»), mismo modelo y simulador:

| Variante | Resultado | Tiempo |
| --- | --- | --- |
| `propose_plan` | 0/2: cinco planes por turno. Las notas fallaban en un clip creado por el mismo plan (error del motor, ya corregido) y los acordes no eran de Do mayor | 87–173 s |
| `prepare_clip` | **3/3** planes listos: instrumento nativo, clip, C–Am–F–G y lanzar el clip, en una sola llamada | 3–20 s |

Con Claude Desktop (MCP en modo Desktop) el modelo recibe cada operación con su esquema completo
y `propose_plan`; las instrucciones piden un plan para dos o más cambios.

### Proveedores del chat interno

| Proveedor | Por defecto | Comparte | Notas |
| --- | --- | --- | --- |
| Ollama (`127.0.0.1:11434`) | Activo | Todo (no sale del equipo) | Streaming NDJSON |
| OpenAI | Desactivado | Nivel elegido: mínimo / nombres / completo | Activarlo exige aceptar el coste; clave en el llavero |
| Anthropic | Desactivado | Igual | Messages API, versión `2023-06-01` |
| Compatible con OpenAI | Desactivado | Igual | URL `https` (o `http` solo en `localhost`), guardada en el llavero |

## Resultados con modelos locales

### Modelo ligero frente a qwen3.5:9b (Prompt 07, 2026-12-29)

`node scripts/eval/assistant-eval.mjs --model …`: los mismos 11 casos (E1–E7, E9–E12) con el chat
interno contra el **simulador**, sin aprobar nada ni tocar Live. Una pasada por modelo, uno detrás
de otro; el modelo se descarga al terminar.

| | `qwen3.5:4b` (4,5 B, nvfp4, Apache 2.0) | `qwen3.5:9b` |
| --- | --- | --- |
| Descarga | 4,0 GB | 7,6 GB |
| Memoria cargado (`ollama ps`) | 4,4 GB | 8,0 GB |
| Aciertos (flujo correcto y plan listo) | **11/11** | 9/11 |
| Mediana por petición | **11,2 s** | 71,6 s |
| Fallos | — | E4 superó el límite de 3 min; E12 no encontró la pista «Lead» y preguntó |
| Errores de protocolo | 0 | 0 |

Lectura honesta:

- Durante la pasada del 9b el equipo hacía otras tareas (capturas de pantalla con Chrome y Vite),
  y con 8 GB cargados en 16 GB hay presión de memoria: sus tiempos están probablemente inflados.
  La pasada del 4b corrió con el equipo tranquilo.
- Una sola pasada no mide fiabilidad; los dos aciertan la herramienta cuando responden.
- **Recomendación:** `qwen3.5:4b` como modelo por defecto en un Mac de 16 GB junto a Live (la
  mitad de memoria y respuestas en ~10 s); `qwen3.5:9b` cuando Live no está sonando y se quiere
  más contexto. El modo directo sigue siendo necesario: los cortes de audio con Ollama generando
  **no están resueltos** hasta medirlos en Live real (validación C4).
- Sin proveedores de pago: ambos son locales y gratuitos.

### Primera medida (2026-12-27)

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

### Chat interno de StudioMate Desktop (2026-12-27)

`tests/manual/desktop-assistant.mjs`: el mismo asistente de la app, sin la ventana, contra Live
real y en perfil Observador.

| Pregunta | Resultado |
| --- | --- |
| Tempo y compás | Correcto, 47,7 s (incluye carga) |
| Instrumentos y efectos, retornos y máster | 1.ª vez: no leyó los dispositivos y describió los retornos por su nombre. Corregido con instrucciones; 2.ª vez correcto (Auto Filter, rack de 16 cadenas, Reverb, Delay, Main sin dispositivos), 51 s |
| Notas del clip de Drift | 1.ª vez: **dijo que no había notas** (no llamó a `get_clip_notes`). 2.ª vez: usó el nombre de la pista como id. Corregido; 3.ª vez correcto (B3, A3, C#3, G#3), 41 s |
| «Pon el tempo a 100» en Observador | No tiene la herramienta; lo explicó; 2,4 s |

Lección: las descripciones de las herramientas deciden qué consulta el modelo. Un modelo de 9B no
deduce que tiene que pedir las notas. Las correcciones están en `contracts` (sirven también para
el MCP) y en las instrucciones del asistente.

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
