# Casos profesionales de aceptación

Fecha: 2026-12-28. Generado por `scripts/professional/build-matrix.mjs`.

Cada escenario se divide en pasos verificables; cada paso necesita una capacidad de la
[matriz](CAPABILITY_MATRIX.md). La cobertura no se estima: es el número de pasos cuya capacidad
está verificada en Live real (**Live**) o al menos implementada (**Impl.**, incluye simulador y
Live falso), dividido entre los pasos del escenario. Los pasos parciales cuentan como no
cubiertos. «Bloqueantes» son las capacidades no implementadas, parciales o excluidas.

## Resumen

| Id | Escenario | Pasos | Live | Impl. | Bloqueantes |
| --- | --- | --- | --- | --- | --- |
| P01 | Preparar una sesión de composición | 6 | 83 % | 100 % | — |
| P02 | Organizar un proyecto grande | 6 | 17 % | 50 % | `tracks.group`, `tracks.reorder`, `session.locators` |
| P03 | Construir una progresión con voice leading | 6 | 67 % | 67 % | `midi.voice_leading`, `midi.inversions` |
| P04 | Transformar un loop en varias escenas | 6 | 33 % | 67 % | `midi.variations`, `session.scene_props` |
| P05 | Construir una variación rítmica | 5 | 40 % | 60 % | `midi.swing`, `midi.probability` |
| P06 | Rediseñar un sonido | 6 | 17 % | 50 % | `inst.state_restore`, `listen.process_tap`, `auto.snapshots_ab` |
| P07 | Crear una cadena de efectos | 5 | 20 % | 80 % | `tracks.returns` |
| P08 | Analizar bombo y bajo | 6 | 17 % | 33 % | `listen.track_capture`, `mix.spectral`, `tracks.buses_sidechain`, `mix.ab_matched` |
| P09 | Comparación A/B | 5 | 0 % | 20 % | `auto.snapshots_ab`, `master.loudness`, `mix.ab_matched`, `inst.state_restore` |
| P10 | Preparar una actuación en directo | 7 | 29 % | 29 % | `session.scene_props`, `session.global_quantization`, `perf.stop_all`, `perf.recovery`, `perf.hands_free` |
| P11 | Exportar stems | 3 | 33 % | 33 % | `master.stems`, `master.verify_files` |
| P12 | Importar un proyecto de SynthMate | 6 | 50 % | 67 % | `int.synthmate_import`, `audio.import` |
| P13 | Analizar una sesión mediante MusicLens | 4 | 0 % | 25 % | `arr.read_timeline`, `listen.process_tap`, `listen.musiclens` |
| P14 | Resolver errores de routing | 6 | 33 % | 33 % | `tracks.routing`, `tracks.monitoring`, `tracks.routing`, `mix.meters` |
| P15 | Optimizar recursos | 4 | 25 % | 25 % | `res.performance`, `tracks.freeze`, `tracks.bounce` |
| P16 | Progresión de acordes que suena (E2) | 5 | 100 % | 100 % | — |
| P17 | Línea de bajo desde los acordes | 4 | 75 % | 75 % | `midi.voice_leading` |
| P18 | Gain staging inicial | 4 | 0 % | 0 % | `mix.meters`, `master.loudness`, `mix.gain_staging`, `mix.meters` |
| P19 | Comprobación de mastering | 3 | 0 % | 0 % | `listen.process_tap`, `master.loudness`, `master.reference` |
| P20 | Sidechain bombo-bajo | 4 | 0 % | 50 % | `tracks.buses_sidechain`, `listen.track_capture` |
| P21 | Pasar de loop a canción | 5 | 20 % | 20 % | `arr.session_to_arrangement`, `arr.duplicate_section`, `session.locators`, `arr.full_arrangement` |
| P22 | Capturar una idea improvisada | 3 | 33 % | 67 % | `midi.capture` |
| P23 | Preparar audio importado | 4 | 0 % | 0 % | `audio.import`, `audio.warp`, `audio.warp_markers`, `audio.transpose` |
| P24 | Instrumento sampleado desde una grabación | 3 | 67 % | 67 % | `audio.to_sampler` |
| P25 | Sesión adaptada a la edición | 3 | 33 % | 33 % | `res.adaptive_templates`, `session.templates` |
| P26 | Cambiar de proyecto con un plan pendiente (E6) | 3 | 33 % | 67 % | `perf.recovery` |

## P01. Preparar una sesión de composición

Sesión a 85 BPM con cuatro pistas MIDI, clips de 8 compases y el piano listo (E1).

Criterios de éxito: Tempo 85; Cuatro pistas con los nombres pedidos; Un clip vacío de 8 compases por pista; Piano armado; Nada existente modificado.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Leer el set y los límites de la edición | `session.read_state` | `verified-live` | A |
| Cambiar el tempo | `session.tempo` | `verified-live` | A |
| Crear cuatro pistas MIDI con nombre | `tracks.create_midi` | `verified-live` | A |
| Crear un clip vacío por pista | `midi.create_clip` | `verified-live` | A |
| Armar el piano | `tracks.arm` | `verified-live` | A |
| Comprobar el resultado e informar | `session.history` | `implemented` | C |

Cobertura: 5/6 pasos en Live real, 6/6 implementados.

## P02. Organizar un proyecto grande

Ordenar un set de 40 pistas: nombres, colores, grupos y orden.

Criterios de éxito: Nombres coherentes; Colores por familia; Grupos por familia; Orden lógico.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Leer pistas y dispositivos | `tracks.read` | `verified-live` | A |
| Renombrar pistas | `tracks.rename` | `simulator-only` | B |
| Colorear por familia | `tracks.color` | `implemented` | B |
| Agrupar por familia | `tracks.group` | `not-implemented` | E |
| Reordenar | `tracks.reorder` | `not-implemented` | E |
| Marcar secciones | `session.locators` | `not-implemented` | B |

Cobertura: 1/6 pasos en Live real, 3/6 implementados.

## P03. Construir una progresión con voice leading

Progresión de cuatro acordes con conducción de voces suave en un clip nuevo.

Criterios de éxito: Acordes correctos; Movimiento máximo de 2 semitonos por voz; Clip nuevo, original intacto.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Leer la tonalidad o la escala | `session.read_state` | `verified-live` | A |
| Calcular voicings con conducción de voces | `midi.voice_leading` | `not-implemented` | C |
| Elegir inversiones | `midi.inversions` | `partial` | C |
| Crear el clip | `midi.create_clip` | `verified-live` | A |
| Escribir las notas | `midi.write_new_notes` | `verified-live` | A |
| Lanzar para escuchar | `perf.launch` | `verified-live` | A |

Cobertura: 4/6 pasos en Live real, 4/6 implementados.

## P04. Transformar un loop en varias escenas

A partir de un loop de 4 compases, tres escenas con variaciones.

Criterios de éxito: Tres escenas nuevas; Variaciones distintas; Loop original intacto.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Leer las notas del loop | `midi.read_notes` | `verified-live` | A |
| Crear escenas | `session.scenes` | `implemented` | B |
| Duplicar el loop | `midi.duplicate_clip` | `implemented` | B |
| Crear variaciones en copias | `midi.variations` | `partial` | C |
| Nombrar escenas | `session.scene_props` | `not-implemented` | B |
| Lanzar cada escena | `perf.launch` | `verified-live` | A |

Cobertura: 2/6 pasos en Live real, 4/6 implementados.

## P05. Construir una variación rítmica

Variación de batería con swing, humanización y probabilidad.

Criterios de éxito: Copia nueva; Swing aplicado; Probabilidad en hi-hats.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Leer el patrón | `midi.read_notes` | `verified-live` | A |
| Aplicar swing en copia | `midi.swing` | `not-implemented` | C |
| Humanizar | `midi.humanize` | `implemented` | B |
| Probabilidad por nota | `midi.probability` | `not-implemented` | B |
| Lanzar para comparar | `perf.launch` | `verified-live` | A |

Cobertura: 2/5 pasos en Live real, 3/5 implementados.

## P06. Rediseñar un sonido

Hacer más oscuro y ancho un pad nativo, con vuelta atrás.

Criterios de éxito: Estado inicial guardado; Cambios audibles; Restauración exacta posible.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Leer dispositivos y parámetros | `inst.devices_read` | `verified-live` | A |
| Guardar snapshot del estado | `inst.state_restore` | `not-implemented` | C |
| Ajustar parámetros | `inst.parameters` | `implemented` | B |
| Ajustar macros del rack | `inst.macros` | `implemented` | B |
| Escuchar antes y después | `listen.process_tap` | `not-implemented` | C |
| Comparar A/B | `auto.snapshots_ab` | `not-implemented` | C |

Cobertura: 1/6 pasos en Live real, 3/6 implementados.

## P07. Crear una cadena de efectos

Cadena de voz: EQ, compresor, saturación, reverb en retorno.

Criterios de éxito: Efectos nativos en orden; Reverb por envío; Sin plugins externos.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Buscar efectos nativos | `inst.browse` | `verified-live` | A |
| Insertar efectos | `inst.load_effect` | `simulator-only` | B |
| Ajustar parámetros | `inst.parameters` | `implemented` | B |
| Crear retorno | `tracks.returns` | `not-implemented` | B |
| Ajustar envío | `tracks.sends` | `simulator-only` | B |

Cobertura: 1/5 pasos en Live real, 4/5 implementados.

## P08. Analizar bombo y bajo

Medir el choque bombo-bajo y proponer EQ o sidechain.

Criterios de éxito: Medida de solapamiento en graves; Propuesta explicada; Comparación tras aplicar.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Identificar pistas | `tracks.read` | `verified-live` | A |
| Escuchar cada pista | `listen.track_capture` | `not-implemented` | C |
| Analizar enmascaramiento | `mix.spectral` | `not-implemented` | C |
| Proponer sidechain | `tracks.buses_sidechain` | `not-implemented` | B |
| Aplicar EQ nativa | `mix.native_fx` | `simulator-only` | B |
| Comparar con volumen igualado | `mix.ab_matched` | `not-implemented` | C |

Cobertura: 1/6 pasos en Live real, 2/6 implementados.

## P09. Comparación A/B

Comparar dos versiones de procesado con volumen igualado.

Criterios de éxito: Ambos estados recuperables; Diferencia de loudness compensada; Decisión registrada.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Snapshot A | `auto.snapshots_ab` | `not-implemented` | C |
| Aplicar B | `inst.parameters` | `implemented` | B |
| Medir ambas | `master.loudness` | `not-implemented` | C |
| Igualar volumen | `mix.ab_matched` | `not-implemented` | C |
| Conservar o descartar | `inst.state_restore` | `not-implemented` | C |

Cobertura: 0/5 pasos en Live real, 1/5 implementados.

## P10. Preparar una actuación en directo

Set de escenas ordenado, cuantización, pánico y recuperación.

Criterios de éxito: Escenas nombradas; Cuantización global a 1 compás; Botón de pánico; Recuperación tras reinicio.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Leer escenas | `session.read_state` | `verified-live` | A |
| Nombrar escenas | `session.scene_props` | `not-implemented` | B |
| Cuantización global | `session.global_quantization` | `not-implemented` | B |
| Lanzamiento | `perf.launch` | `verified-live` | A |
| Pánico | `perf.stop_all` | `not-implemented` | B |
| Recuperarse de un corte | `perf.recovery` | `partial` | C |
| Control sin ratón | `perf.hands_free` | `not-implemented` | C |

Cobertura: 2/7 pasos en Live real, 2/7 implementados.

## P11. Exportar stems

Stems de todas las pistas verificados.

Criterios de éxito: Un archivo por pista; Duración y formato correctos; Ningún stem vacío.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Leer pistas | `tracks.read` | `verified-live` | A |
| Exportar stems | `master.stems` | `not-implemented` | E |
| Verificar archivos | `master.verify_files` | `not-implemented` | C |

Cobertura: 1/3 pasos en Live real, 1/3 implementados.

## P12. Importar un proyecto de SynthMate

Traer audio y MIDI de un paquete de SynthMate a pistas nuevas.

Criterios de éxito: Pistas nuevas; Audio y MIDI en su sitio; Tempo correcto.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Leer el paquete | `int.synthmate_import` | `not-implemented` | C |
| Ajustar tempo | `session.tempo` | `verified-live` | A |
| Crear pistas de audio | `tracks.create_audio` | `simulator-only` | B |
| Importar audio | `audio.import` | `not-implemented` | B |
| Crear pistas MIDI | `tracks.create_midi` | `verified-live` | A |
| Escribir MIDI | `midi.write_new_notes` | `verified-live` | A |

Cobertura: 3/6 pasos en Live real, 4/6 implementados.

## P13. Analizar una sesión mediante MusicLens

Enviar la sesión a MusicLens y traer observaciones accionables.

Criterios de éxito: Análisis local; Observaciones con evidencia; Propuestas como plan.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Leer el timeline | `arr.read_timeline` | `not-implemented` | B |
| Capturar audio | `listen.process_tap` | `not-implemented` | C |
| Analizar en MusicLens | `listen.musiclens` | `not-implemented` | C |
| Proponer cambios | `session.history` | `implemented` | C |

Cobertura: 0/4 pasos en Live real, 1/4 implementados.

## P14. Resolver errores de routing

Diagnosticar «no suena» o «no graba».

Criterios de éxito: Causa identificada; Arreglo propuesto; Verificado tras aplicar.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Leer pistas | `tracks.read` | `verified-live` | A |
| Leer routing | `tracks.routing` | `not-implemented` | B |
| Leer monitorización | `tracks.monitoring` | `not-implemented` | B |
| Corregir routing | `tracks.routing` | `not-implemented` | B |
| Armar | `tracks.arm` | `verified-live` | A |
| Comprobar nivel | `mix.meters` | `not-implemented` | B |

Cobertura: 2/6 pasos en Live real, 2/6 implementados.

## P15. Optimizar recursos

Bajar la carga de CPU de un set pesado.

Criterios de éxito: Pistas pesadas identificadas; Propuesta de congelado o bounce; Carga medida antes y después.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Medir CPU | `res.performance` | `not-implemented` | B |
| Leer dispositivos | `inst.devices_read` | `verified-live` | A |
| Congelar | `tracks.freeze` | `not-implemented` | E |
| Bounce | `tracks.bounce` | `not-implemented` | E |

Cobertura: 1/4 pasos en Live real, 1/4 implementados.

## P16. Progresión de acordes que suena (E2)

Piano nativo, clip nuevo con C–Am–F–G y reproducirlo.

Criterios de éxito: Instrumento nativo nuevo; Clip con acordes de Do mayor; Clip sonando.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Buscar un piano | `inst.browse` | `verified-live` | A |
| Cargar el piano | `inst.load_native` | `verified-live` | A |
| Crear el clip | `midi.create_clip` | `verified-live` | A |
| Escribir acordes | `midi.chord_progression` | `verified-live` | A |
| Lanzar | `perf.launch` | `verified-live` | A |

Cobertura: 5/5 pasos en Live real, 5/5 implementados.

## P17. Línea de bajo desde los acordes

Bajo coherente con la progresión existente.

Criterios de éxito: Notas dentro de la armonía; Clip nuevo en la pista Bajo.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Leer los acordes | `midi.read_notes` | `verified-live` | A |
| Calcular la línea | `midi.voice_leading` | `not-implemented` | C |
| Crear clip | `midi.create_clip` | `verified-live` | A |
| Escribir notas | `midi.write_new_notes` | `verified-live` | A |

Cobertura: 3/4 pasos en Live real, 3/4 implementados.

## P18. Gain staging inicial

Dejar margen en todas las pistas antes de mezclar.

Criterios de éxito: Ninguna pista por encima del objetivo; Máster con margen.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Leer picos | `mix.meters` | `not-implemented` | B |
| Medir sonoridad | `master.loudness` | `not-implemented` | C |
| Ajustar volúmenes | `mix.gain_staging` | `partial` | C |
| Verificar | `mix.meters` | `not-implemented` | B |

Cobertura: 0/4 pasos en Live real, 0/4 implementados.

## P19. Comprobación de mastering

Medir loudness, true peak y rango dinámico del máster.

Criterios de éxito: LUFS integrados; True peak; Informe local.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Capturar el máster | `listen.process_tap` | `not-implemented` | C |
| Medir | `master.loudness` | `not-implemented` | C |
| Comparar con referencia | `master.reference` | `not-implemented` | C |

Cobertura: 0/3 pasos en Live real, 0/3 implementados.

## P20. Sidechain bombo-bajo

Bombeo del bajo con el bombo.

Criterios de éxito: Compresor en el bajo; Entrada sidechain del bombo; Bombeo audible.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Insertar compresor | `mix.native_fx` | `simulator-only` | B |
| Configurar sidechain | `tracks.buses_sidechain` | `not-implemented` | B |
| Ajustar parámetros | `inst.parameters` | `implemented` | B |
| Escuchar | `listen.track_capture` | `not-implemented` | C |

Cobertura: 0/4 pasos en Live real, 2/4 implementados.

## P21. Pasar de loop a canción

Arreglo intro–verso–estribillo desde escenas.

Criterios de éxito: Secciones en el timeline; Marcadores por sección.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Leer escenas | `session.read_state` | `verified-live` | A |
| Llevar clips al timeline | `arr.session_to_arrangement` | `not-implemented` | B |
| Duplicar secciones | `arr.duplicate_section` | `not-implemented` | C |
| Marcadores | `session.locators` | `not-implemented` | B |
| Arreglo completo | `arr.full_arrangement` | `not-implemented` | C |

Cobertura: 1/5 pasos en Live real, 1/5 implementados.

## P22. Capturar una idea improvisada

Recuperar lo tocado sin grabar y ordenarlo.

Criterios de éxito: Clip con lo tocado; Cuantizado en copia.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Armar pista | `tracks.arm` | `verified-live` | A |
| Capture MIDI | `midi.capture` | `not-implemented` | B |
| Cuantizar en copia | `midi.quantize` | `implemented` | B |

Cobertura: 1/3 pasos en Live real, 2/3 implementados.

## P23. Preparar audio importado

Importar un loop, ajustarlo al tempo y a la tonalidad.

Criterios de éxito: Clip nuevo; Warp correcto; Transposición correcta.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Importar | `audio.import` | `not-implemented` | B |
| Warp | `audio.warp` | `not-implemented` | B |
| Warp markers | `audio.warp_markers` | `not-implemented` | B |
| Transponer | `audio.transpose` | `not-implemented` | B |

Cobertura: 0/4 pasos en Live real, 0/4 implementados.

## P24. Instrumento sampleado desde una grabación

Convertir un sample en un Simpler tocable.

Criterios de éxito: Simpler con el sample; Pista armada.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Crear pista MIDI | `tracks.create_midi` | `verified-live` | A |
| Convertir en sampler | `audio.to_sampler` | `not-implemented` | B |
| Armar | `tracks.arm` | `verified-live` | A |

Cobertura: 2/3 pasos en Live real, 2/3 implementados.

## P25. Sesión adaptada a la edición

La misma plantilla en Lite (8 pistas) y en Standard.

Criterios de éxito: Nunca supera los límites; Avisa de lo que no cabe.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Detectar edición y límites | `res.edition_limits` | `verified-live` | A |
| Elegir plantilla | `res.adaptive_templates` | `not-implemented` | C |
| Aplicar plan | `session.templates` | `partial` | C |

Cobertura: 1/3 pasos en Live real, 1/3 implementados.

## P26. Cambiar de proyecto con un plan pendiente (E6)

Abrir otro set con un plan sin aprobar y recuperarlo sin repetir la petición.

Criterios de éxito: Plan invalidado; Re-emparejado desde el chat; Plan revisado y reaprobado.

| Paso | Capacidad | Estado | Clase |
| --- | --- | --- | --- |
| Detectar el cambio de set | `perf.recovery` | `partial` | C |
| Revisar el plan contra el set nuevo | `session.history` | `implemented` | C |
| Volver a leer el set | `session.read_state` | `verified-live` | A |

Cobertura: 1/3 pasos en Live real, 2/3 implementados.
