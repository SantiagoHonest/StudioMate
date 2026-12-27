# Informe técnico: fase de lectura en Live

2026-12-27 · Live 12.4.17 Lite, arm64 · set de prueba pequeño (4 pistas, 8 escenas, 2 retornos).

## Capacidades

| Área | Estado |
| --- | --- |
| Comunicación y reconexión | Verificado: tras reiniciar Live y tras quitar y volver a poner el script |
| Pistas, escenas, clips | Verificado |
| Instrumentos y efectos | Verificado (racks incluidos) |
| Parámetros | Verificado; solo valor interno, no el texto que muestra Live |
| Tempo y transporte | Verificado parado y reproduciendo |
| Cambios manuales | Verificado al volver a consultar; no hay avisos automáticos |
| Navegador | Verificado el primer nivel; 0 plugins en este equipo |
| MIDI | Verificadas las notas de clips de Session; no Arrangement ni entrada en vivo |
| Live 12 Lite | Verificado; límites de pistas sin probar (requiere escribir) |
| CPU, memoria, estabilidad | Ver abajo |

## Medidas

| Prueba | Resultado |
| --- | --- |
| CPU en reposo, sin / con script (60 s) | 47,8 % / 47,6 % (351 / 347 MB) |
| Consultas encadenadas | p50 99 ms · p95 100 ms · máx. 107 ms |
| Consultas en momentos aleatorios | p50 60 ms · p95 93 ms · máx. 98 ms |
| Estado general (3 peticiones) | p50 249 ms · p95 299 ms |
| 15 min reproduciendo, 1 consulta/s | 767 consultas, 0 errores, p50 99 ms, máx. 120 ms |
| Memoria en esos 15 min | 280–356 MB, sin crecimiento sostenido |
| CPU en esos 15 min | 47–55 %; subió a 57–62 % en los últimos 3 min |

La prueba larga incluyó una pausa de 70 s (supera el cierre por inactividad de 60 s) sin errores.
La subida final de CPU **no tiene causa determinada**: no hay medida sin script en ese tramo.
El propietario no oyó cortes ni chasquidos en los 15 min. Trabajaba a la vez en otro proyecto en
el mismo equipo, lo que puede haber influido en la CPU (sin comprobar).

La CPU en reposo de ~48 % no la produce el script; antes de reiniciar Live era ~5 %.

## Evaluación de optimizaciones

| Idea | Decisión | Motivo |
| --- | --- | --- |
| Listeners de eventos | No ahora | Nada consulta Live periódicamente. Solo aportarían avisos proactivos, y añaden ciclo de vida que mantener |
| Frecuencia adaptativa | No | No existe un sondeo que regular. El script solo mira el socket cada ~100 ms |
| Reducir los 100 ms | No ahora | Vienen del ciclo `update_display`. Un temporizador más rápido (`Live.Base.Timer`) es una hipótesis sin comprobar |
| Estado general en ~100 ms | Opcional | Enviar las 3 peticiones a la vez. Cambio pequeño, irrelevante frente a los 6–28 s de un modelo local |
| Solo parámetros cambiados | No ahora | Leerlos cuesta < 3 ms. Si pesan en tokens, se puede comparar en el núcleo sin tocar el script |

## Límites

Sin probar: sets grandes, buffers pequeños, sesiones de horas, Arrangement, Claude Code, Claude
Desktop y Codex. Las medidas de CPU son muestras de `ps`, no el medidor de Live.

Siguiente fase: [propuesta de escritura controlada](../roadmap/WRITE_PHASE_PROPOSAL.md).
