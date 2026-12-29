# Importar desde SynthMate

**Estado:** implementado y probado en el simulador y contra Live falso con el Remote Script 0.5.0.
**No verificado todavía en Live real** (el script 0.5.0 no está instalado: requiere tu autorización).

## Flujo

1. **Importar** (cabecera de StudioMate Desktop) → arrastra un `.smx` o elige uno de
   `~/Downloads` o `~/Music/StudioMate/Inbox`.
2. **Inspección** (no cambia nada): proyecto, tempo y compás, secciones, capas con su motor,
   duración, recursos presentes y ausentes, fidelidad esperada, pistas necesarias frente a las
   libres y límites de la edición.
3. Eliges el **modo** y, por capa, qué traer.
4. **Preparar plan**: se copian los archivos a la carpeta de importación y se propone **un plan**
   que apruebas como cualquier otro. Las importaciones solo las prepara la app (ni el MCP ni el
   asistente pueden proponerlas).
5. Tras aplicar: pasos manuales (Surge XT) y «Archivo › Reunir todo y guardar» en Live.

## Modos

| Modo | Por capa | Fidelidad |
| --- | --- | --- |
| Fidelidad sonora | Audio (stem) | Exacta: es el render de SynthMate |
| Edición musical | MIDI | Aproximada: instrumento nativo de Live (o Surge XT + `.fxp` a mano) |
| Híbrida | Surge con estado → MIDI; ritmo → MIDI si existe; el resto → audio | Mixta, indicada por capa |

En cada capa puedes elegir **audio**, **MIDI**, **ambos** (MIDI silenciado como alternativa) u
**omitir**. Si el paquete trae los dos MIDI (contrato 2.1), eliges también cuál: **tal como suena**
(con arpegiador y Fantasma, por defecto) o **tal como se escribió**. StudioMate nunca añade un
arpegiador: el elegido es todo lo que llega. Nada se presenta como idéntico si no lo es: cada fila lleva su fidelidad (`exacta`,
`exacta tras un paso manual`, `aproximada`, `referencia`).

## Qué crea en Live

- Tempo y compás si difieren.
- Por capa: pista MIDI o de audio con nombre y color (el de SynthMate si lo trae); clip en el
  **Arrangement** desde el compás 1.
- Pistas MIDI: volumen y panorama del fader de SynthMate (si el paquete los trae en dB). Pistas de
  audio: 0 dB y centradas, porque el stem ya lleva esa ganancia (no se aplica dos veces).
- Compases simples y compuestos (6/8, 9/8, 12/8): el compás exacto; Live cuenta negras.
- Audio **sin warp** para mantener la alineación exacta con los demás stems.
- Mezcla de SynthMate como pista de referencia silenciada (opcional).
- Un localizador por sección (si no existe ya).
- Opcional: escenas de Session por sección con el MIDI de cada una.

Nunca borra, sobrescribe ni cambia pistas existentes: si un tramo del Arrangement está ocupado, el
paso se bloquea.

## Lite (8 pistas, 16 escenas, 2 retornos)

Si las capas no caben, la importación **no se prepara** y StudioMate propone estrategias:
traer en audio las capas que no vas a editar, omitir capas, usar la mezcla como referencia en
lugar de stems, o importar por partes en otro set. En ediciones sin límite no se aplica ninguno.

## Surge XT

StudioMate **no carga plugins externos** (regla del proyecto). Para una capa Surge en MIDI:
arrastra *Surge XT* a la pista y abre el `.fxp` que está en la carpeta de importación con su nombre
(«NN Capa (Surge XT).fxp»). Aun así, los efectos propios de SynthMate no viajan en el `.fxp`: el
stem es la referencia exacta.

## Qué se conserva, qué se aproxima y qué no se transfiere

La inspección lo enumera por capa («Qué llega a Live»). En resumen:

| | Se conserva | Aproximado | No se transfiere |
| --- | --- | --- | --- |
| Audio (stem) | Sonido, volumen, curvas, panorama, arpegiador y Fantasma (están en el audio), alineación | Congelado antiguo; sinte de SynthMate en lugar de Surge | Notas editables; Warp |
| MIDI interpretado | Notas tal como suenan, alineación, fader inicial, color | Sonido (instrumento de Live; Surge XT exacto tras abrir el `.fxp`, sin los efectos de SynthMate) | Curvas de volumen y automatización |
| MIDI escrito | Notas escritas, alineación, fader inicial, color | Sonido | Arpegiador, Fantasma, curvas |

Paquetes anteriores al contrato 2.1: el ritmo sin declarar llega solo como audio y los volúmenes
0–1 de SynthMate no se aplican.
