# Rendimiento

## Medido (2026-12-27, este equipo, MCP + simulador, `tests/manual/performance.mjs`)

| Métrica | Valor |
| --- | --- |
| Arranque y handshake | 187 ms |
| `get_studio_state`, 200 muestras | p50 0,14 ms · p95 0,42 ms |
| Memoria en reposo (RSS, 10 s) | 87 MB |
| CPU en reposo | 0,0 % |

No incluye el coste de Live ni del socket: el simulador es memoria.

## Cubierto por pruebas (con Live falso)

Desconexión, socket huérfano tras una caída, reinicio del proceso "Live", cierre del servidor MCP.

## Pendiente de medir en Live real

Latencia por consulta, CPU y memoria de Live con el script activo, comportamiento durante la
reproducción (medidor de CPU de Live, cortes), reinicio de Ableton. El diseño sin hilos ejecuta
lecturas en el hilo principal (no en el de audio); que no haya efecto audible **no está probado**.
