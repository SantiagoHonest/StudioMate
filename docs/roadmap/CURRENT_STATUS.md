# Estado actual (2026-12-27)

## Qué está probado y dónde

| Función | En Ableton real | En simulación / Live falso | Pendiente |
| --- | --- | --- | --- |
| Lectura: estado, pistas, dispositivos, parámetros, notas, navegador | ✔ (Live 12.4.17 Lite) | ✔ | Sets grandes; texto de parámetros como lo muestra Live |
| Reconexión, transporte reproduciendo, 15 min de estabilidad | ✔ | ✔ | Sesiones de horas |
| CLI y MCP leyendo Live real | ✔ | ✔ | Claude Code, Claude Desktop y Codex sin probar |
| Política única: perfiles, reglas, bloqueo, pistas protegidas | — | ✔ | — |
| Emparejamiento por código en la barra de estado | ✔ dos veces; el código se repinta y no llega a `Log.txt` | ✔ | — |
| A: autorización, rechazo, revocación | Parcial: emparejar y aceptar ✔; bloqueo con propuesta pendiente sin probar | ✔ | Bloquear con una propuesta pendiente; reiniciar Live y comprobar que pide emparejar |
| B: tempo | ✔ 97 → 100, propuesto por el chat y aceptado | ✔ | Confirmar ⌘Z; cambio de tempo entre propuesta y aceptación |
| C: pista MIDI, límite de Lite | ✔ pista 5 creada sin tocar las demás | ✔ | Confirmar ⌘Z; respuesta real al llegar a 8 pistas |
| D: clip MIDI vacío en compases | ✔ 2.º intento: 2 compases en la escena 2, deshecho con ⌘Z. El 1.er intento dio CONFLICT al aceptar (probablemente ranura ocupada); ahora se comprueba al proponer | ✔ | — |
| Desktop: proceso de confianza (sesión, propuestas, historial) | Lectura ✔ (sin ventana) | ✔ | — |
| Desktop: interfaz Vue | — | ✔ (4 pruebas con proceso falso) | Usarla en la ventana real |
| Desktop: `.app` y `.dmg` | Arranca, lanza su proceso y se cierra limpia | — | Abrir la ventana y recorrer las vistas; Mac limpio |
| Chat interno con `qwen3.5:9b` | ✔ tempo, instrumentos, efectos, retornos y máster, notas (tras 2 correcciones) | ✔ (modelo falso) | Propuestas reales desde el chat |

Detalle: [lectura](../testing/READ_PHASE_REPORT.md), [escritura](../testing/WRITE_VALIDATION.md),
[IA](../research/AI_COMPATIBILITY.md) y [autorización](../security/AUTHORIZATION.md).

## Qué permite ya StudioMate Desktop

- **Estudio.** Elegir Live real o el simulador, siempre a la vista y nunca en silencio. Muestra la
  conexión, el tempo, el compás, el transporte, las pistas con sus instrumentos, los retornos y el
  máster. Permite reconectar, proteger pistas, proponer cambios manuales y diagnosticar o instalar
  el script en modo solo lectura.
- **Permisos.**
  - Perfiles Observador (inicial), Asistido, Personalizado y Creativo (solo en el simulador).
  - Regla por operación, con lo que se aplica de verdad en Live y en el simulador.
  - Operaciones futuras deshabilitadas.
  - Propuestas con antes y después, aceptación de un solo uso, rechazo y caducidad.
  - Vista previa de planes sin aprobación en bloque.
  - Historial sin argumentos ni nombres.
- **Conexiones.** Ejemplos para Claude Code, Claude Desktop y Codex que StudioMate no escribe en
  sus archivos. Muestra los proveedores: Ollama local está activo y las API de OpenAI y Anthropic
  aparecen desactivadas y sin implementar, con lo que compartirían. Lista los modelos de Ollama
  instalados.
- **Asistente.** Chat con Ollama, en solo lectura por defecto. Si la política lo permite, los
  cambios que pide se convierten en propuestas.
- **Bloqueo.** Botón siempre visible: revoca las propuestas pendientes y hace que Live olvide la
  clave.

## Qué sigue bloqueado

- Cambios en Live real sin aprobación: en esta fase todo cambio en Live real se pregunta, uno a uno.
- Lotes, borrar, sobrescribir, guardar, escribir notas, cargar instrumentos y mover parámetros.
- Proveedores remotos de IA y claves de API.

## Script instalado

StudioMateProbe 0.2.0 **con escritura** (desde el 2026-12-27, autorizado sobre un set
desechable). Copias en `~/Library/Application Support/StudioMate/backups`; la 0.1.0 de solo
lectura es `2026-12-27T18-04-11-163Z`.

**Volver a solo lectura:** `node packages/cli/dist/main.js ableton install --read-only --confirm`
y reiniciar Live. Para recuperar exactamente la copia 0.1.0:

1. `ableton inspect` lista las copias guardadas.
2. `ableton uninstall --confirm`.
3. `ableton restore --backup 2026-12-27T18-04-11-163Z --confirm`. Sin `--backup` se restaura la copia
   más reciente: tras desinstalar, es el script que se acaba de quitar.
4. Reiniciar Live.

## Aviso de configuración

El script debe ir en una fila de Control Surface **libre**, con Entrada y Salida en `None`. En la
primera activación sustituyó al script del Launchkey en la fila 1.

En el set real, la pista 1 se llama ahora «SR ARM». Con el emparejamiento ya no hace falta ningún
nombre especial: se puede devolver a su nombre original.

## Notas

- `verify` crea sockets Unix y procesos; en el sandbox de Claude Code hay que ejecutarlo fuera.
- Git lo gestiona el propietario (ver `AGENTS.md`).
- Rust 1.101.0 está instalado con `rustup`, solo para el usuario y sin tocar los archivos de la
  terminal. Para usarlo en una terminal: `. "$HOME/.cargo/env"`.
- La `.dmg` de Tauri con estilo necesita permiso de Automatización sobre Finder; no se pide. La
  `.dmg` se crea con `hdiutil`, sin estilo.

## Decisiones pendientes

1. Licencia y modelo de publicación.
2. ¿Asumir 99 USD/año de Apple para firmar y notarizar?
3. ¿Seguir en Live 12 o contemplar Live 13 (sin Lite anunciada)?
4. ¿Emparejamiento persistente entre sesiones de Live (requiere investigar el llavero desde el
   script)?
