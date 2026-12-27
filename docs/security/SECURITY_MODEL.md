# Modelo de seguridad

## Qué se protege

El Live Set y el ordenador del usuario. Se considera no confiable: el modelo y sus argumentos,
los nombres y metadatos del set, y cualquier contenido externo.

## Modos

| Modo | Permite | Cómo se activa |
| --- | --- | --- |
| `read-only` (defecto) | Lectura | — |
| `assisted` | Lectura; cambios solo como propuesta hasta aprobarlos en terminal | `--mode assisted` |
| `creative` | Lectura, crear, modificar | `--mode creative` al arrancar |
| `administration` | Lectura y administración | El servidor MCP lo rechaza; no hay operaciones administrativas aún |

El modo lo fija quien arranca el proceso. Ninguna herramienta puede cambiarlo. En StudioMate
Desktop los modos son perfiles (Observador, Asistido, Personalizado, Creativo) que solo cambia la
interfaz; Creativo solo vale en el simulador.

## Controles implementados

| Amenaza | Control |
| --- | --- |
| Escritura no autorizada | Una sola política (`core/policy.ts`) para CLI, MCP y Desktop: automático, preguntar o bloquear; bloqueo general y pistas protegidas siempre ganan |
| Escritura en Live real sin persona | Solo StudioMate Desktop, emparejado con un código que Live muestra; cambios firmados y aprobados uno a uno ([detalle](AUTHORIZATION.md)) |
| Operación o argumento inesperado | Lista cerrada, esquemas estrictos, rangos y longitudes |
| Reintento duplicado | `requestId` + huella de argumentos; resultados inciertos retenidos |
| Modelo en bucle | Máx. 60 cambios/minuto, escrituras en serie |
| Cuelgue del adaptador | Timeout de 5 s y cancelación del cliente |
| Inyección vía nombres | Saneado y truncado; instrucción de tratarlos como datos |
| Fuga por errores o logs | Errores internos genéricos; registro sin argumentos ni nombres |
| Ejecución arbitraria | No existe shell ni evaluación; el MCP no recibe rutas; sin red salvo el socket Unix (test) |
| Escritura en Live real | Rechazada en opciones, `Executor`, adaptador y script sin mutadores |
| Otro proceso contra el puente | Permisos `0600`/`0700`, token, ids sin repetición, límites de tamaño y clientes |
| Datos falsos desde el socket | Toda respuesta se valida con esquema; errores genéricos |

## Acciones destructivas

No existe ninguna. La puerta `assertConfirmed` deniega por defecto y exige una función de
aprobación que llegue a una persona. **Pendiente** elegir el canal: diálogo local nativo (fase de
app) es preferible a `elicitation` de MCP, porque esta depende de que el cliente sea honesto.

## Riesgos residuales

- El saneado de nombres no impide que un modelo obedezca texto malicioso; los permisos limitan el
  daño. En `creative`, un modelo puede crear pistas o cambiar el tempo sin preguntar.
- Un modelo que genere un `requestId` nuevo al reintentar puede duplicar.
- La idempotencia se pierde al reiniciar.
- Si un timeout libera la cola, el adaptador real podría seguir ejecutando (resolver en fase 03).
- Un proceso del mismo usuario puede leer el token, hablar con el puente (solo lectura) o
  arrancar el servidor en `creative` contra el simulador.
- **La aprobación de `assisted` no protege frente a un agente con acceso a shell** (p. ej. Claude
  Code): podría editar el archivo de la propuesta. El terminal interactivo solo sube el listón.
  Antes de escribir en Live real hará falta un canal fuera de su alcance (diálogo nativo de la app).
- La app de Ableton ejecuta el script con todos los permisos del usuario.
- El cliente MCP puede auto-aprobar herramientas: no contar con su confirmación.

## Registro

Una línea JSON por operación en `stderr`: hora, ids, operación y resultado. StudioMate no crea
archivos; el cliente MCP puede guardar `stderr` en sus propios logs.
