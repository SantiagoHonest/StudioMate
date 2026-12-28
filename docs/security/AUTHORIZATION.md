# Autorización de cambios en Live

Estado: **implementado; emparejamiento y cambios aprobados probados en Ableton Live 12 Lite** con
el script 0.2.0. Autorizaciones temporales, planes, bloqueo y revocación: probados con el simulador
y el Live falso.

## Objetivo

Que StudioMate Desktop pueda cambiar Live con autonomía dentro de los permisos que elige la
persona, sin depender del proveedor de IA y sin que un cliente de IA pueda saltarse esos permisos.

## Piezas

| Pieza | Qué hace | Dónde |
| --- | --- | --- |
| Remote Script | Comprueba firma, sesión, caducidad, id único y estado previo antes de cada cambio; aplica solo los tipos de cambio de su lista | `writer.py`, `changes.py` |
| Proceso de confianza | Política, autorizaciones temporales, propuestas, planes, emparejamiento y clave en memoria | `packages/desktop-host` |
| Interfaz | Muestra y pregunta; no decide nada | `apps/desktop` |
| CLI y MCP | Leen Live real. En modo `desktop` envían peticiones que Desktop convierte en propuestas; nunca tienen la clave | `packages/cli`, `packages/mcp-server` |

## Flujo

1. **Emparejamiento, una vez por sesión de Live.** La app pide emparejar. Live muestra en su barra
   de estado un código de 6 dígitos y una palabra de control. La persona comprueba la palabra y
   escribe el código en la app.
2. **Clave de sesión.** Con el código, la app entrega al script una clave aleatoria de 256 bits.
   La clave solo existe en la memoria del script y del proceso de confianza: no se guarda en disco y
   se olvida al cerrar Live, recargar el script, bloquear la escritura o cerrar la app.
3. **Permisos.** Cada operación tiene una regla: automático, preguntar o bloquear. En Live real, en
   esta fase, como máximo se pregunta.
4. **Propuesta.** Un cambio que pide aprobación queda como propuesta inmutable. Incluye la operación,
   los argumentos, la vista previa (antes y después), la identidad de la sesión, del set y del
   emparejamiento, el estado previo, la caducidad (10 min) y un id único. Solo puede haber una a la vez.
5. **Aprobación.** La persona la acepta en la app y sirve una sola vez. Al aplicarla, el núcleo
   vuelve a comprobar la política (bloqueos y pistas protegidas) y el estado; si algo ha cambiado,
   la rechaza.
6. **Cambio firmado.** El proceso de confianza firma el cambio (HMAC-SHA256) con la clave. El
   script comprueba, en la misma llamada del hilo principal que aplica el cambio:
   - la firma;
   - la sesión de Live y el emparejamiento;
   - la caducidad (30 s);
   - el id único;
   - el transporte y la grabación detenidos;
   - el estado esperado: tempo, lista de pistas y ranura vacía.
7. **Verificación.** El cambio se aplica como un paso de deshacer. Después, la app vuelve a leer
   el resultado. Si la respuesta se pierde, pregunta al script si se aplicó (`was_applied`) en vez
   de reintentar.

## ¿Basta el código de un solo uso?

**Para emparejar, sí; para cada operación, no hace falta.** El código prueba que hay una persona
delante de Live en el momento de emparejar. Después, la autorización de cada cambio la dan los
permisos y la aprobación en la app. Así no hay que introducir códigos ni renombrar escenas para
trabajar.

Comprobado en pruebas (`tests/live-bridge/bridge.test.ts`):

- El código solo aparece en la barra de estado. No está en ninguna respuesta del puente, en el
  registro del script ni en `probe-status.json`. El script solo guarda su hash.
- No se puede reutilizar. Un emparejamiento se completa una sola vez y desde la conexión que lo
  inició, y caduca a los 120 s.
- Fuerza bruta: 3 intentos por código y 3 emparejamientos fallidos por sesión de Live; después hay
  que recargar el script. Probabilidad de acierto: unos 9 entre un millón por sesión.
- Si otro proceso inicia un emparejamiento, el de la app se rechaza con un error y Live no
  muestra un código nuevo. Además, la palabra de control no coincidiría.

`SM ARM` se descartó: un nombre de escena lo lee el propio puente y cualquier set guardado puede
traerlo.

**Por confirmar en Ableton:** que `show_message` no escriba en `Log.txt`.

## Requisitos pedidos

| Requisito | Estado |
| --- | --- |
| 1. Emparejamiento inicial app ↔ script | Hecho (por sesión de Live) |
| 2. Autorizar la app local de confianza | Hecho: solo quien tiene la clave de sesión cambia Live |
| 3. Permisos por operación en la interfaz | Hecho |
| 4. Autorizaciones temporales y revocables | Hecho: propuestas que caducan y clave que se revoca al bloquear |
| 5. Protección por pista | Hecho, por id **o** nombre: un cambio de nombre o de id no la desactiva |
| 6. Aprobación conjunta de planes | Solo vista previa; los lotes no se aplican |
| 7. Bloqueo inmediato | Hecho: botón siempre visible; cualquier proceso puede pedir `lock` |
| 8. Independiente del proveedor de IA | Hecho: la regla vive en el núcleo y en el script |

## Reglas y autorizaciones temporales

| Regla | Live real | Simulador |
| --- | --- | --- |
| Bloquear | ✔ | ✔ |
| Preguntar | ✔ (por defecto) | ✔ |
| Permitir durante esta sesión / un tiempo | Solo operaciones verificadas en Live (`LIVE_AUTO_ELIGIBLE`), como autorización temporal de hasta 4 h | ✔ |
| Permitir siempre | Nunca | ✔ |

- Una autorización temporal vive **solo en memoria** del proceso de confianza: no se escribe en
  `desktop-policy.json`, caduca sola y desaparece al bloquear, desconectar o cerrar la app. Editar
  el archivo de política no concede autonomía.
- Las autorizaciones **nunca** se aplican a peticiones de clientes externos: esas siempre se
  preguntan.
- Una operación nueva empieza bloqueada en Live real hasta que se verifica allí.
- Bloquear escritura revoca de inmediato propuestas, planes pendientes y autorizaciones, y hace que
  Live olvide la clave.

## Planes

Un plan es una lista de pasos tipados validada por el núcleo. Se aprueba una vez, con su huella:
editar un paso, excluirlo o volver a validar cambia la huella y anula la aprobación. Se ejecuta en
orden, se detiene en el primer fallo, muestra qué pasos se aplicaron y **no deshace nada por su
cuenta** (cada paso puede deshacerse en Live con ⌘Z).

## Separación entre la app y los clientes de IA

- Los clientes externos (Claude Code, Claude Desktop, Codex) usan el servidor MCP. Este no tiene la
  clave de sesión: con Live real lee y, en modo `desktop`, envía peticiones o planes que Desktop
  convierte en tarjetas. Solo un cambio suelto puede esperar aprobación a la vez (`BUSY`).
- El chat interno se ejecuta dentro del proceso de confianza, pero el modelo solo ve una lista de
  herramientas. No hay herramienta para aprobar, cambiar permisos ni emparejar. Para cambiar algo
  solo tiene `propose_plan` (si la política permite alguna operación): toda petición, aunque sea un
  cambio, llega como una tarjeta de plan. Tras decidirla, la persona pulsa «Continuar» si quiere
  que el modelo siga; nunca sigue solo.
- El proceso de confianza habla con la app por su entrada y salida estándar. Para los clientes MCP
  abre un único socket Unix local (`run/desktop.sock`, `0600` en un directorio `0700`, máximo 4
  clientes, líneas limitadas). Por él solo llegan operaciones, planes y consultas de estado:
  ninguna puede aprobar, cambiar permisos ni emparejar. Sin TCP ni puertos.
- El modelo no puede aprobar: las tarjetas de aprobación se construyen solo con objetos validados
  por el núcleo, y el texto del modelo se muestra como texto (nunca como botones).

## Riesgos residuales

El emparejamiento **no basta** contra un agente con acceso a la terminal que actúe como el mismo
usuario de macOS. Ese agente puede:

| Acción del agente | Consecuencia |
| --- | --- |
| Modificar el Remote Script instalado (está en la User Library) | Surte efecto al recargarlo. La app detecta archivos distintos de su manifiesto (`modified`) |
| Leer el token de transporte | Solo permite leer y bloquear |
| Iniciar emparejamientos | Bloquea el emparejamiento real (DoS); no obtiene la clave |
| Editar `desktop-policy.json` | Como Live real no pasa de preguntar, como mucho provoca más preguntas |
| Controlar la interfaz del Mac (Accesibilidad) o leer la pantalla (Grabación) | Podría leer el código o pulsar «Aceptar». StudioMate no pide esos permisos |
| Leer la memoria del proceso de confianza | Necesita privilegios de depuración; macOS lo impide por defecto |

Para una garantía fuerte haría falta separación del sistema operativo: otra cuenta de usuario, o un
agente en sandbox.

### Cómo ejecutar un cliente de IA sin saltarse los permisos

- Usa el chat interno o Claude Desktop sin herramientas de terminal.
- Si usas Claude Code o Codex, no les des acceso a la terminal sin sandbox ni permiso de escritura
  en `~/Music/Ableton/User Library/Remote Scripts` ni en `~/Library/Application Support/StudioMate`.
  En Claude Code, mantén el sandbox activo y añade esas rutas a sus listas de denegación.
- No concedas a ningún agente Accesibilidad ni Grabación de pantalla.

## Emparejamiento persistente

Investigado en la fase 04 y **descartado por ahora**: se mantiene un emparejamiento por sesión de
Live.

| Opción | Problema |
| --- | --- |
| Clave en el llavero, leída desde el script | El Python de Live no tiene acceso nativo al llavero; usar `security` exigiría lanzar procesos desde Live y el llavero mostraría avisos de acceso en nombre de Ableton |
| Clave en un archivo `0600` | Legible por cualquier agente con terminal del mismo usuario: anula la separación |
| Clave derivada de algo estable del set o del equipo | Cualquiera que lo lea puede derivarla |

Emparejar cuesta un gesto por sesión de Live y protege frente a agentes con terminal. Se revisará si
Ableton ofrece almacenamiento seguro a los scripts.

## Siguientes pasos

1. Pruebas físicas de bloqueo, conflicto, ⌘Z, límite y reconexión (ver
   [estado actual](../roadmap/CURRENT_STATUS.md)).
2. Instalar el script 0.3.0 (con autorización) y verificar en Live las operaciones nuevas antes de
   hacerlas elegibles para autorización temporal.
