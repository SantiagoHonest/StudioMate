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
**omitir**. Nada se presenta como idéntico si no lo es: cada fila lleva su fidelidad (`exacta`,
`exacta tras un paso manual`, `aproximada`, `referencia`).

## Qué crea en Live

- Tempo y compás si difieren.
- Por capa: pista MIDI o de audio con nombre y color; clip en el **Arrangement** desde el compás 1.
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

## Pérdidas conocidas

- Arpegiador y «Fantasma» de SynthMate no están en el MIDI (se avisa por capa).
- El ritmo no declarado solo llega como audio.
- Volúmenes de SynthMate sin dB: no se aplican, solo se muestran.
