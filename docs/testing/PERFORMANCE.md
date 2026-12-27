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

Muestras puntuales de `ps`; falta comparar con el script desactivado.

## Cubierto por pruebas (con Live falso)

Desconexión, socket huérfano tras una caída, reinicio del proceso "Live", cierre del servidor MCP.

## Pendiente de medir en Live real

Consumo sin el script, sets grandes, comportamiento durante la
reproducción (medidor de CPU de Live, cortes), reinicio de Ableton. El diseño sin hilos ejecuta
lecturas en el hilo principal (no en el de audio); que no haya efecto audible **no está probado**.
