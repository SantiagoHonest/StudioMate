# Estado actual (2026-12-28, fase 04)

Qué hace cada operación y dónde está probada: [matriz de capacidades](CAPABILITY_MATRIX.md). Auditoría
profesional, techo técnico de Ableton y hoja de ruta: [docs/professional](../professional/EXECUTIVE_SUMMARY.md).

## Qué está probado y dónde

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

StudioMateProbe **0.3.0 con escritura**, instalado con autorización el 2026-12-28. La copia del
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
4. Emparejamiento persistente: hay una propuesta segura (clave en la memoria del módulo, script
   0.3.1) a la espera de tu decisión y de una prueba en Live. Ver
   [investigación](../security/PAIRING_RESEARCH.md).
