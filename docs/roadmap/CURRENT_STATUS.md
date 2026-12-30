# Estado actual (2026-12-29, fase 07 · 1.0 RC1)

Qué hace cada operación y dónde está probada: [matriz de capacidades](CAPABILITY_MATRIX.md). Auditoría
profesional, techo técnico de Ableton y hoja de ruta: [docs/professional](../professional/EXECUTIVE_SUMMARY.md).

## Fase 07: 1.0 RC1 (autónoma, sin pruebas en Live)

App **0.9.0** («1.0 RC1»), Remote Script **0.5.0** (incluido, **sin instalar**: requiere tu
autorización). Todo lo de esta fase está probado solo en el simulador o contra Live falso. La
validación única (A automática, B con aprobaciones agrupadas, C humana; ~25 min) está en
[VALIDATION_SESSION.md](../testing/VALIDATION_SESSION.md).

| Bloque | Hecho | Dónde está probado |
| --- | --- | --- |
| Auditoría SynthMate | Lectura del repositorio y de 3 `.smx` reales; hallazgos y cambios propuestos | [SYNTHMATE_AUDIT](../integrations/SYNTHMATE_AUDIT.md), [REQUIRED_CHANGES](../integrations/SYNTHMATE_REQUIRED_CHANGES.md) |
| Importar desde SynthMate | Paquete `synthmate` (lector seguro de `.smx`), inspección, modos sonido/edición/híbrido por capa, fidelidad declarada, estrategias Lite, carpeta de importación sin sobrescribir, plan único aprobado en la app | Simulador, Live falso (script 0.5), `.smx` real (solo inspección) |
| Script 0.5 | `import_midi_clip`, `import_audio_clip` (Arrangement, audio sin warp, tramo libre), lectura `arrangement_clips`; peticiones de hasta 1 MiB (antes 4 KB: más de ~60 notas fallaban en Live real) | Live falso |
| Sonido A/B | Memoria de parámetros por plan; «A · antes» / «B · después» solo mueven lo que cambió StudioMate y respetan tus cambios posteriores | Simulador |
| Plantillas y perfiles | `prepare_template`: Free Sketch, Organic Piano, Electronic Live, SynthMate Studio; 8 perfiles; sonidos nativos encontrados en tu Live; cabe en las pistas libres | Simulador |
| Contrato `.smx` 2.1 | MIDI interpretado o escrito (sin doble arpegiador), fader en dB, panorama y color sin duplicar lo que ya lleva el stem, compases simples y compuestos, ritmo declarado; qué se conserva, aproxima o pierde por capa | Paquetes sintéticos |
| Cierre con paquetes reales | A, B, C y 4 anteriores: inspección, plan en 3 modos e importación completa; híbrido sin pistas mudas, `postFx`, clips por sección, mute/solo, importaciones aprobadas sin corte por límite de ritmo | Paquetes auténticos + simulador Lite; **no en Live** |
| SynthMate + Live | Guía de Link, IAC, IXO22, NP-32, Launchkey (sin cambios automáticos) | Documento |
| IA local | `qwen3.5:4b` 11/11 (mediana 11 s, 4,4 GB) frente a `qwen3.5:9b` 9/11 (72 s, 8 GB), mismos 11 casos; recomendado 4b junto a Live | Ollama real + simulador ([AI_COMPATIBILITY](../research/AI_COMPATIBILITY.md)) |
| Distribución | Versión visible en Diagnóstico, nombre del DMG desde la configuración, guía para otra persona productora y límites de la firma ad hoc | [DESKTOP_INSTALL](../distribution/DESKTOP_INSTALL.md) |

**Compilación RC1 cerrada** (2026-12-29, cierre de interoperabilidad con SynthMate):
`apps/desktop/src-tauri/target/release/bundle/StudioMate_0.9.0_aarch64.dmg`, 40 564 224 bytes,
SHA-256 `007e20b048d96c1ffed384e18a3b3394bd395eb6a2255b9303d8c4a166ab2b45`. Firma ad hoc completa (de dentro hacia fuera, recursos sellados, `Info.plist`
vinculado), verificada con `codesign --verify --deep --strict` antes y dentro del DMG; incluye el
script 0.5.0. La compilación anterior (sha256 `8b542cd2…`, sin el cierre con paquetes reales) queda en `bundle/previous/`.
`verify`: 267 + 14 pruebas en verde. Una prueba del puente con Live falso
(«fails clearly without Live…») falló una vez por tiempos bajo carga y pasó en las tres
ejecuciones siguientes: es inestable, no es un error de esta fase.

Aplazado (congelación de alcance, §2): plugin analizador propio, masterización avanzada, captura
completa de MusicLens, nube, distribución pública, monetización, otros DAW. Los prototipos
(M3 análisis de audio) se conservan tal cual.

## Fase 06 (autónoma, sin pruebas en Live)

Todo lo de esta fase está probado **solo** en el simulador, contra Live falso (el script real
sobre un Live simulado) o con clientes programáticos. Nada se ha instalado. La sesión única para
verificarlo en Live está en [VALIDATION_SESSION.md](../testing/VALIDATION_SESSION.md).

| Bloque | Hecho | Dónde está probado |
| --- | --- | --- |
| M0 tiempos por categoría | Timeouts por tipo de trabajo, «Live está cargando…» en la cabecera, sin colas detrás de una carga, reconciliación de pasos dudosos | Live falso con carga lenta; unitarias |
| M0 emparejamiento persistente | Script 0.3.1: otro set en el mismo Live mantiene la confianza, anula las propuestas del set anterior; bloqueo, caducidad (12 h) y reinicio la terminan | Live falso |
| M0 MCP | Flujos como herramientas MCP (solo proponen); Integraciones: estado de cada cliente (solo lectura de su archivo), prueba de conexión (lectura + propuesta), clientes recientes, comando `claude mcp add` | Unitarias, socket real |
| Rendimiento | Modo directo (sondeo reducido, la IA espera si Live suena, hilos, descarga del modelo), `scripts/perf/measure.mjs`, protocolo A–G | Unitarias; medidas en Live pendientes |
| M1 script 0.4 | Compás, cuantización de lanzamiento y grabación, metrónomo, marcadores, nombre de escena, parar pista, «Parar todo», monitorización, Capture MIDI, CPU de Live, medidores, routing; `hello` declara lecturas y cambios | Live falso y simulador |
| M2 motor musical | Paquete `music` y 15 flujos: sesión, clip, progresión, ritmo, humanizar, variaciones, escena ligera, pista con instrumento, organizar, looping, directo, sonido, analizar, comparar, cadena | Simulador (E3–E11) |
| M2.5 | Intenciones de sonido → cambios acotados (`shape_sound`), instantáneas de parámetros, diseño de adaptadores | Simulador |
| M3 | Prototipo de LUFS/true peak/bandas/correlación con señales sintéticas; evaluación de process tap | Unitarias (sin captura) |
| UI | Tarjetas musicales (acordes, ritmo, piano roll, cambios de sonido), «Parar todo», Integraciones, plurales | Pruebas de interfaz y capturas en `docs/design/screenshots/prompt06` |
| IA local | `qwen3.5:9b` 7/9 casos en simulador (`scripts/eval/assistant-eval.mjs`) | Ollama real + simulador |

## Qué está probado y dónde (hasta la fase 04)

| Función | En Ableton real | En simulación / Live falso | Pendiente |
| --- | --- | --- | --- |
| Lectura: estado, pistas, dispositivos, parámetros, notas, navegador | ✔ (Live 12.4.17 Lite) | ✔ | Sets grandes |
| Emparejamiento por código en la barra de estado | ✔ | ✔ | — |
| Tempo, pista MIDI, clip vacío (script 0.2.0) | ✔ aprobados desde el chat; clip deshecho con ⌘Z | ✔ | Pruebas físicas de §1 (abajo) |
| 24 operaciones nuevas en `changes.py` (script 0.3.0) | ✔ en Live: `set_track_arm`, `load_instrument`, `add_notes_to_clip`, `fire_clip` (E1 y E2) | 17 ✔ con el script real y Live falso; todas ✔ en simulador | Las 20 restantes; E3–E5 de [validación](../testing/WRITE_VALIDATION.md) |
| Planes: revisar, editar, excluir, aprobar una vez, cancelar, ver resultados | ✔ E1 y E2 completados desde el chat con `qwen3.5:9b` (2026-12-28). En E2, audio entrecortado y aviso falso «Ableton no responde» durante la carga del piano ([análisis](../professional/CURRENT_CAPABILITIES.md)) | ✔ (criterio de éxito completo) | Lecturas tolerantes a cargas largas (M0) |
| Ciclo de vida: otro set, reinicio, emparejamiento perdido, ejecución parcial | Incidente observado el 2026-12-28 | ✔ 6 pruebas con el script real y Live falso; interfaz ✔ | E6–E8 en Live |
| Autorizaciones temporales, revocación, caducidad | No | ✔ | Probar en Live |
| Clientes MCP → propuestas en Desktop (socket local) | No | ✔ (socket `0600`, origen «Claude Code», estado aplicado) | Probar con Claude Code / Codex reales |
| Proveedores de chat: Ollama, OpenAI, Anthropic, compatible | Ollama ✔ (fase 03) | ✔ (proveedor falso, streaming, cancelación) | OpenAI/Anthropic: sin llamadas reales (de pago, sin autorización) |
| Claves en el llavero de macOS | — | Compila (`cargo build`) | Guardar una clave real desde la app |
| Interfaz rediseñada (chat central, tarjetas, ajustes, compañero) | Usada en Live real | ✔ 12 pruebas + capturas | — |

## Pruebas físicas de §1 pendientes (resultados del propietario)

1. Bloquear escritura con una propuesta pendiente → la tarjeta pasa a «Anulada por el bloqueo».
2. Cambiar el tempo en Live entre la propuesta y la aprobación → «Conflicto».
3. ⌘Z tras cambiar el tempo y tras crear una pista.
4. Pedir la novena pista en Lite → aviso de límite.
5. Reiniciar Live → pide emparejar de nuevo.
6. Abrir otro set con un plan pendiente → aviso en la tarjeta y «Emparejar ahora» (E6).

## Incidente del 2026-12-28 y corrección

Tras emparejar se abrió `prueba-studiomate.als`. Live reinició el script y olvidó la clave, pero la
app siguió mostrándose emparejada. Al aprobar el plan, el primer paso falló con un error genérico de
permisos, y el modelo lo interpretó como «me han denegado los permisos».

Ahora la app:

- detecta el cambio de sesión y lo muestra en palabras;
- impide aprobar mientras falte el emparejamiento y deja emparejar desde la propia tarjeta;
- conserva el plan, lo revisa para el set nuevo y pide una aprobación nueva;
- tras una ejecución parcial, comprueba qué pasos siguen en el set antes de proponer el resto.

Los errores llevan un código propio y el asistente responde con frases fijas. Detalle en
[autorización](../security/AUTHORIZATION.md#ciclo-de-vida-de-la-conexión).

## Qué permite ya StudioMate Desktop

- **Chat como centro.** Escribe lo que quieres. Las propuestas y los planes aparecen como tarjetas
  dentro de la conversación (Aprobar / Modificar / Rechazar / Ver detalles) y la misma tarjeta
  muestra el resultado leído de nuevo en Live. Intro nunca aprueba. El texto del modelo nunca crea
  botones.
- **Cabecera compacta.** Conexión real o simulador, tempo, compás, transporte, estado de escritura
  en palabras («Cambios con aprobación», «Autonomía durante 18 min», «Escritura bloqueada») y
  bloqueo inmediato.
- **Permisos.** Perfiles Observador, Asistido, Creativo (solo simulador) y Personalizado. Reglas
  por categoría y operación con lo que se aplica en el entorno activo. Autorización temporal de
  hasta 4 h solo para operaciones verificadas en Live. Pistas protegidas.
- **Ableton Live.** Detecta Ableton, instala, actualiza, restaura o desinstala el script desde la
  app (con confirmación). La cabecera muestra uno de estos estados reales: no responde, solo
  lectura, sin emparejar, emparejado o escritura bloqueada. Cambiar de set lo detecta sola.
- **IA.** Ollama local por defecto. OpenAI, Anthropic y compatibles solo tras activarlos aceptando
  el coste; clave en el llavero; nivel de contexto compartido (mínimo / nombres / completo).
- **Integraciones MCP.** Configuración generada para Claude Code, Claude Desktop y Codex en modo
  Desktop, marcada «Generada, sin verificar». StudioMate no edita archivos de otras apps.
- **Modo compañero.** Ventana de 360–480 px, opcionalmente encima, recordando su posición.

## Qué sigue bloqueado por diseño

Borrar, sobrescribir, guardar, deshacer desde StudioMate, plugins externos, sustituir
instrumentos, autonomía para clientes externos y llamadas de pago sin autorización.

## Script instalado

StudioMateProbe **0.3.0 con escritura**, instalado con autorización el 2026-12-28. El script del
repositorio es el **0.4.0** (incluye 0.3.1): sin instalar, a la espera de la sesión de validación. La copia del
0.2.0 es `2026-12-28T01-49-13-743Z`. Cualquier actualización (por ejemplo, la 0.3.1 de
[emparejamiento persistente](../security/PAIRING_RESEARCH.md)) necesita autorización expresa. Copias en
`~/Library/Application Support/StudioMate/backups`; la 0.1.0 de solo lectura es
`2026-12-27T18-04-11-163Z`. Volver a solo lectura: Ajustes › Ableton Live › «Instalar solo
lectura», o `ableton install --read-only --confirm`, y reiniciar Live.

## Notas

- `verify` crea sockets Unix y procesos; en el sandbox de Claude Code hay que ejecutarlo fuera.
- Git lo gestiona el propietario (ver `AGENTS.md`).
- Rust 1.101.0 con `rustup`, solo para el usuario: `. "$HOME/.cargo/env"`.

## Decisiones pendientes

1. Licencia y modelo de publicación.
2. ¿Asumir 99 USD/año de Apple para firmar y notarizar?
3. ¿Seguir en Live 12 o contemplar Live 13?
4. Emparejamiento persistente: implementado en el script 0.3.1/0.4.0 (clave en la memoria del
   módulo, 12 h como máximo); falta instalarlo y probarlo en Live. Ver
   [investigación](../security/PAIRING_RESEARCH.md).
5. ¿Descargar un modelo local ligero (3–4 B, ~2–3 GB) para tocar en directo?
6. Surge XT o un plugin analizador propio: ambos exigen una excepción a «nunca plugins externos».
7. Prototipo de captura con process tap (permiso de macOS, con tu consentimiento).
