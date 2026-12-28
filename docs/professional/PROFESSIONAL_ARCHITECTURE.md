# Arquitectura profesional

Fecha: 2026-12-28. Parte de `docs/architecture/ARCHITECTURE.md` (decisiones D1–D21) y propone cómo crecer
de 38 operaciones a las más de 150 capacidades de la [matriz](CAPABILITY_MATRIX.md) sin perder control.

## ¿Aguanta la arquitectura actual?

Lo que escala bien y se conserva:

- **Contratos como fuente única.** Una operación se define una vez y el MCP, la CLI y el chat la heredan.
- **Núcleo puro**: políticas, ejecutor, planes con huella, validación previa y verificación del efecto.
- **El cambio solo ocurre en Desktop emparejado.** El resto de clientes propone. Firma HMAC, una propuesta
  pendiente y ciclo de vida de la conexión.
- **Workflows deterministas** (`prepare_session`, `prepare_clip`). Son lo único que funciona con un modelo
  de 9B.

Lo que no escala tal cual:

| Problema | Por qué | Consecuencia si no se cambia |
| --- | --- | --- |
| `OPERATIONS` es una lista plana | 150 operaciones en un archivo y un permiso por operación | Contratos inmanejables y un menú de permisos ilegible |
| Todas las herramientas se exponen a la vez | El esquema de `propose_plan` ya no cabía en 8k de contexto (medido) | Los modelos pequeños fallan y los grandes gastan contexto |
| `changes.py` es un único módulo con lista cerrada | Cada capacidad nueva toca el script instalado | Muchas reinstalaciones autorizadas y más riesgo en el hilo principal de Live |
| El estado se lee bajo demanda | Sin eventos de Live; lecturas de 5 s compiten con cargas largas | Falsos «Ableton no responde» (incidente de E2) |
| No hay capa de audio | Todo el criterio es simbólico | No se puede verificar que un cambio suena mejor |

## Separación propuesta

```text
apps/desktop (Vue)  ──  interfaz: chat, tarjetas de plan, A/B, escucha
        │
desktop-host (Node) ──  sesión, aprobaciones, proveedores de IA, router de herramientas
        │
core (puro)
  ├─ operations/      registro por dominios (session, tracks, midi, audio, arrangement, devices, mixer…)
  ├─ policy/          permisos por categoría y riesgo; autorizaciones temporales
  ├─ plans/           planificación, validación, huella, reanudación
  ├─ state/           modelo del set con identidad, instantáneas y diferencias
  ├─ music/           teoría y ritmo deterministas (acordes, voicings, voice leading, swing…)
  └─ workflows/       intenciones de alto nivel → pasos de plan
        │
adapters
  ├─ ableton/         puente + Remote Script por módulos, con negociación de capacidades
  ├─ simulator/       el mismo contrato, para tests y demos
  └─ instruments/     adaptadores por instrumento (Surge XT por OSC, SynthMate) tras una interfaz común
        │
analysis (Rust en Tauri) ── captura (process tap), métricas, comparación A/B
catalog              ── índice local de Browser, plugins (solo nombres) y snapshots propios
integrations         ── contratos Sensorium (paquetes de SynthMate, MusicLens, ChordLeading)
```

Reglas:

1. **Una capacidad, una ficha.** Cada operación declara dominio, efecto, riesgo, ediciones, versión mínima
   de Live, si exige transporte parado, cómo se verifica y, cuando exista, cómo se compensa. La matriz JSON
   de esta entrega es el primer paso: el núcleo puede leer de ella el estado y la evidencia.
2. **El script negocia, no adivina.** `hello` devuelve los módulos del script y lo que la versión de Live
   permite (por ejemplo, `insert_device` desde 12.3). El núcleo oculta lo que no está disponible. Así las
   capacidades se habilitan sin cambiar los contratos.
3. **Script por módulos** (`changes/session.py`, `changes/clips.py`…) que mantengan la lista cerrada de
   mutadores con su test. Cada módulo nuevo sigue necesitando autorización para instalarse.
4. **Eventos de Live.** Listeners del LOM en el script (tempo, pistas, escenas, selección, transporte)
   empujan cambios. Desktop deja de sondear, y una lectura nunca compite con una carga larga sin saberlo.
5. **El análisis acústico es un proceso aparte** con su propio contrato (`AnalysisReport`). No bloquea la
   interfaz y se puede apagar.
6. **Los proveedores de IA no tocan Live.** Siguen produciendo planes, y los permisos siguen en el núcleo.

## Exponer herramientas sin saturar a los modelos

Medido: con 8k de contexto, un esquema de 25 KB hace fracasar al modelo (0/3). Con un workflow, 3/3. Por eso:

| Nivel | Qué ve el modelo | Para quién |
| --- | --- | --- |
| 0. Siempre | `get_studio_state`, `find_capability(texto)`, `run_workflow(nombre, valores)`, `propose_plan`, 2–3 lecturas compactas | Todos |
| 1. Por intención | El router elige 1–3 workflows (`prepare_session`, `prepare_clip`, `vary_clip`, `mix_check`…) según la frase y el estado | Modelos locales |
| 2. Por dominio | Juegos de herramientas activables («MIDI», «mezcla», «Arrangement»), con `tools/list_changed` en MCP | Claude Desktop y modelos grandes |
| 3. Experto | Operaciones sueltas para planes a medida | Modelos grandes, con aprobación |

- **Router.** Primero reglas deterministas: palabras clave y estado del set (si no hay pistas, ofrece
  `prepare_session`). Solo si eso no basta, una clasificación corta con el propio modelo. Presupuesto fijo
  de esquema: unos 2.500 tokens con 8k de contexto.
- **Descubrimiento progresivo.** `find_capability` responde desde la matriz JSON con nombre, workflow y
  estado. Así el modelo puede decir «eso Live no lo permite» sin inventar.
- **MCP.** En modo Desktop, exponer los workflows y los juegos por dominio. Hoy expone las 38 operaciones
  y `propose_plan`, pero no `prepare_session` ni `prepare_clip`.

## Ollama en equipos de 16 GB

- `qwen3.5:9b` funciona con workflows, pero compite con Live (incidente de E2). Medidas:
  - liberar el modelo de memoria tras un tiempo sin uso (`keep_alive` corto);
  - no lanzar inferencias mientras se aplica un plan;
  - ofrecer un modelo pequeño solo para el router;
  - avisar cuando la CPU de Live supere un umbral.
- El análisis de audio nunca debe usar el LLM: son métricas en Rust.
- Para la mejor calidad, Claude Desktop vía MCP no consume recursos locales de inferencia. Desktop ya pide
  aprobación para cada cambio, y el nivel de compartición decide qué sale del equipo.

## Gestión del estado

- Un `SessionModel` en el host con identidad (sesión del script, set y emparejamiento), versión y
  marcas de tiempo.
- Instantáneas de parámetros para A/B y para restaurar (`inst.state_restore`, `auto.snapshots_ab`).
- Diferencias entre instantáneas para la tarjeta del plan («qué cambió desde que lo propuse»), como ya
  hace la revisión de planes.

## Riesgos

- Más superficie en el script significa más riesgo en el hilo principal de Live: presupuesto por petición
  y pruebas contra Live falso y Live real antes de cada módulo.
- Las funciones del LOM no documentadas para Python pueden cambiar sin aviso: la negociación de
  capacidades y las pruebas por versión de Live lo amortiguan.
- La captura de audio introduce un permiso nuevo y datos sensibles: opt-in, indicador visible y sin disco
  por defecto.
