# Rendimiento

## Medido (2026-12-27, este equipo, MCP + simulador, `tests/manual/performance.mjs`)

| Métrica | Valor |
| --- | --- |
| Arranque y handshake | 187 ms |
| `get_studio_state`, 200 muestras | p50 0,14 ms · p95 0,42 ms |
| Memoria en reposo (RSS, 10 s) | 87 MB |
| CPU en reposo | 0,0 % |

No incluye el coste de Live ni del socket: el simulador es memoria.

## Medido en Live 12.4.17 Lite (set casi vacío, parado; `tests/manual/live-verification.mjs`)

| Métrica | Valor |
| --- | --- |
| Ida y vuelta por consulta | p50 100 ms · p95 101 ms · máx. 136 ms |
| Hilo principal por consulta (estado, pistas, parámetros) | < 1 ms |
| Navegador (primer nivel) | máx. 36 ms (`clips`), 18 ms (`samples`) |
| Live con script, sin consultas | 329 MB · CPU 5,1 % |
| Live consultando 10/s durante 20 s | 345 MB · CPU 7,0 % |

Muestras puntuales de `ps`.

Tras reiniciar Live, la CPU en reposo se mantuvo en 43–47 % (antes 5 %). Un perfil de 3 s
(`sample`) situó la actividad en el hilo de audio de CoreAudio (≈ 370 de 1.099 muestras en código
de Live). El script se ejecuta en el hilo principal. Causa del cambio: **no determinada**.

Con `qwen3.5:9b` cargado a la vez, la memoria libre del sistema bajó del 63 % al 19 %.

## Medido en Live real durante la reproducción (set de prueba, clip en bucle)

| Métrica | Valor |
| --- | --- |
| Live con script, sin consultas (10 s) | CPU 49,8 % · 404 MB |
| Live con 201 consultas en 20 s | CPU 51,3 % · 404 MB |
| Live con el script deseleccionado (10 muestras, 20 s) | CPU 50,9 % · 428 MB |
| Ida y vuelta | p50 100 ms · p95 101 ms · máx. 136 ms |
| Hilo principal | máx. 38 ms (`browse clips`); pistas y parámetros < 3 ms |

El propietario no oyó cortes ni chasquidos. El script **no explica** la CPU elevada tras el
reinicio. Límites: son muestras puntuales de `ps`; la medida sin script se hizo en la misma sesión
de Live (sin reiniciar) y sin conexión no se pudo confirmar que siguiera reproduciendo.

## Cubierto por pruebas (con Live falso)

Desconexión, socket huérfano tras una caída, reinicio del proceso "Live", cierre del servidor MCP.

## Latencia, reposo y estabilidad

Medidas completas en el [informe de la fase de lectura](READ_PHASE_REPORT.md)
(`tests/manual/soak.mjs`).

## Pendiente de medir en Live real

Sets grandes, buffers de audio pequeños, medidor de CPU de Live y sesiones de horas. El diseño sin
hilos ejecuta las lecturas en el hilo principal (no en el de audio).
