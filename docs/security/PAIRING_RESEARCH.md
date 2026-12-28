# Emparejamiento persistente: confianza y autorización por proyecto (fase 04, 2026-12-28)

## El problema

Al abrir otro set, Live cierra el Remote Script y crea una instancia nueva. La clave de emparejamiento
vive en la memoria de esa instancia (`Writer._key`), así que se pierde. El 2026-12-28 esto dejó un
plan aprobado sin efecto: se emparejó a las 10:03:13, se abrió `prueba-studiomate.als` a las
10:03:55 y el primer paso falló con «no emparejado». Desde esta fase la app lo detecta y lo explica
(ver [autorización](AUTHORIZATION.md#ciclo-de-vida-de-la-conexión)), pero sigue obligando a escribir
un código nuevo cada vez que se cambia de proyecto.

## Dos cosas distintas

| | Confianza StudioMate ↔ Live | Autorización para un proyecto |
| --- | --- | --- |
| Qué es | Live sabe que la app que firma es la que la persona emparejó con un código | Propuestas, planes aprobados y autorizaciones temporales |
| Cuánto debería durar | Mientras Live siga abierto, salvo bloqueo | Solo para el set en el que se revisó |
| Hoy | Una instancia del script, es decir, un set | Un set (identidad = sesión del script + set + clave) |

Cambiar de set debe invalidar siempre la autorización del proyecto anterior. Así lo hace ya la app:
anula propuestas y autorizaciones temporales y vuelve a comprobar los planes pendientes con una huella
nueva. Lo que se estudia aquí es si la confianza puede sobrevivir al cambio de set sin debilitar
nada.

## Alternativas

| Opción | Qué cambia | Valoración |
| --- | --- | --- |
| **A. Clave en la memoria del módulo de Python** | `writer.py` guarda la clave en una variable del módulo, no de la instancia. Live mantiene importado el módulo mientras el proceso sigue vivo; cada set crea una instancia nueva con su propio `sessionId`. | **Recomendada.** La clave sigue sin tocar el disco, se pierde al cerrar Live y se borra al bloquear. Cada cambio sigue firmado para la sesión y el set actuales. |
| B. Clave en un archivo `0600` | El script la lee al arrancar | Descartada: cualquier proceso del mismo usuario (un agente con terminal) podría leerla y firmar cambios. |
| C. Clave en el llavero leída por el script | El script llama a `security` | Descartada: obliga a lanzar procesos desde Live y el llavero pediría acceso en nombre de Ableton. |
| D. Clave pública fijada en disco y clave privada en el llavero de la app | El script verifica firmas Ed25519 | Descartada por ahora: el Python de Live no trae Ed25519 (habría que incluir criptografía propia) y un proceso del mismo usuario podría sustituir la clave pública por la suya. |
| E. Clave derivada del equipo o del set | — | Descartada: quien lea el origen puede derivarla. |

## Propuesta A en detalle (script 0.3.1, sin instalar)

1. `writer.py`: `_TRUST = {"key": None, "key_id": None}` a nivel de módulo. `pair_finish` lo
   rellena; `lock` y los tres fallos de código lo vacían; `write` lo lee. `sessionId` sigue siendo
   por instancia.
2. Al crear una instancia con confianza heredada, la barra de estado muestra: «StudioMate: escritura
   conectada para este proyecto. Pulsa Bloquear en la app si no la quieres».
3. La app ya está preparada: si `hello.keyId` coincide con su clave pero el `sessionId` es nuevo,
   reasocia la firma a la nueva sesión (`rebindSession`). Sigue anulando propuestas y autorizaciones
   temporales y pidiendo una aprobación nueva para cada plan.
4. Si Live recargara el módulo al abrir un set (por ejemplo, al detectar un cambio en los archivos),
   la clave se perdería y todo volvería al comportamiento actual, que es seguro.

### Garantías que se mantienen

- La confianza solo nace del código que la persona lee en Live.
- La clave no sale de la memoria de Live ni de la de la app, y nunca aparece en registros ni
  respuestas.
- Cada cambio va firmado, caduca a los 30 s y queda ligado a la sesión, la clave y el estado
  revisado.
- El bloqueo sigue siendo inmediato en ambos lados, y desinstalar sigue siendo completo.
- Nada aprobado para un set se ejecuta en otro.

### Lo que cambia y hay que aceptar

Mientras Live esté abierto, abrir otro proyecto ya no pide un código nuevo. La barra de estado lo
avisa, y la cabecera de la app muestra «Ableton · emparejado» para el proyecto nuevo.

### Antes de instalarla

- Verificar en Live real que el módulo sobrevive a abrir otro set: basta con un contador en el log.
- Hace falta autorización expresa para actualizar el script instalado.
- Pruebas con el Live falso: el que ya existe crea instancias nuevas en el mismo proceso (`SIGUSR2`
  y `--swap-instances`), justo el caso que hay que cubrir.
