# Propuesta: escritura controlada en Live

Estado: **propuesta sin autorizar**. Hoy StudioMate solo lee y el Remote Script no tiene mutadores.

## Problema que hay que resolver primero

Un agente con shell puede leer el token y hablar directamente con el puente. Si el script aceptara
escrituras de cualquiera que tenga el token, la aprobación hecha en la CLI o el MCP se podría
saltar. Por tanto, **el permiso final tiene que comprobarlo el script**, con un gesto que la persona
hace dentro de Live.

## Diseño propuesto

1. **Armado en Live.** El script solo acepta escrituras mientras la persona lo tenga armado, durante
   un tiempo limitado. Gesto candidato: renombrar una escena a `SM ARM` (leer nombres de escenas ya
   está comprobado). Ninguna operación de escritura permitirá renombrar.
2. **Aprobación de cada cambio.** Flujo `assisted` actual: propuesta, aprobación y ejecución.
3. **Precondición en el script.** La petición incluye una huella de lo que se va a cambiar (tempo,
   identificadores de pistas, hueco vacío). El script la comprueba y escribe en la misma llamada del
   hilo principal; si no coincide, responde `CONFLICT`.
4. **Sin duplicados.** El script recuerda los `requestId` aplicados, para que un reintento tras un
   timeout no repita el cambio.
5. **Deshacer y verificar.** Un paso de deshacer por cambio y relectura posterior del resultado.
6. **Lista cerrada de mutadores.** El test que hoy prohíbe mutadores pasará a permitir solo los
   autorizados.

El armado protege frente a peticiones al puente, no frente a un agente que además pueda controlar
la interfaz del Mac (permiso de Accesibilidad) o modificar el script instalado.

## Alcance y orden

| Paso | Contenido | Criterio para continuar |
| --- | --- | --- |
| A | Comprobar armado y deshacer, con un set desechable | El gesto se detecta y ⌘Z revierte |
| B | `set_tempo` | Sin armado se rechaza; con armado se aplica una sola vez |
| C | `create_midi_track` | Error claro al llegar al límite de 8 pistas de Lite |
| D | `create_empty_midi_clip` en un hueco vacío | Nunca sobrescribe |

Fuera de esta fase: borrar, sobrescribir, escribir notas, cargar instrumentos o mover parámetros.

## Hipótesis por comprobar

- `begin_undo_step` / `end_undo_step` agrupan cada cambio en Live 12 Lite.
- Cómo falla la creación de pistas al superar el límite de Lite.
- El armado por nombre de escena resulta cómodo y fiable.

## Qué se necesita autorizar

Añadir mutadores al Remote Script, reinstalarlo, reiniciar Live y probar sobre una copia de un set.
