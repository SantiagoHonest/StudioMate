# Protocolo de rendimiento: cortes de audio (Prompt 06 §3)

En la prueba E2 (2026-12-28) hubo audio entrecortado mientras Live cargaba el piano y el modelo
local respondía. Este protocolo separa las causas midiendo una cosa cada vez. **Las fases B–G
están por medir en Live**; solo hay una observación previa (abajo).

## Herramienta

`scripts/perf/measure.mjs` solo lee (`ps`, `sysctl vm.swapusage`, `memory_pressure`): no cambia
nada ni envía nada fuera.

```sh
node scripts/perf/measure.mjs --phase A --seconds 60 --out perf-results
node scripts/perf/measure.mjs --phase E --seconds 60 --live-meter   # con el script 0.4
```

Por fase guarda `phase-<X>-<fecha>.json` con muestras cada segundo de CPU y memoria de Live,
StudioMate y Ollama, la presión de memoria, el swap y la carga. `--live-meter` añade el
medidor de CPU **de Live** (`average_process_usage` / `peak_process_usage`, script 0.4), que es
el que importa para los cortes.

## Fases

En todas: el mismo set desechable sonando (un clip con piano y batería), el buffer de audio sin
cambiar, otras apps cerradas. Escucha y anota cada corte con la hora.

| Fase | Qué corre | Qué buscar |
| --- | --- | --- |
| A | Live solo | Referencia: CPU de Live y cortes = 0 |
| B | + StudioMate Desktop abierto, sin IA | Coste del sondeo (cada 3 s normal, 10 s en modo directo) |
| C | + preguntas de lectura desde el chat con el modelo ya respondido | Coste de las lecturas por el socket |
| D | + Ollama con el modelo cargado y quieto | Memoria: ¿entra el sistema en swap? |
| E | + Ollama generando mientras Live suena | Principal sospechoso: CPU y ancho de banda de memoria |
| F | + operaciones deterministas (crear clip, notas) sonando | Coste del hilo principal de Live |
| G | + un cliente MCP externo leyendo | Coste del socket externo |

Repetir E con el **modo directo** activado y «Responder igualmente» (4 hilos), y con la descarga
del modelo tras cada respuesta.

## Observación previa (2026-12-28, sin Live sonando, sin modelo cargado)

Medido con `measure.mjs` en reposo: Live ~46 % de un núcleo y ~340 MB; **swap usado ~9,8 GB**,
memoria libre 64 %, carga ~5 (había otro trabajo en paralelo). Un modelo de 7–8 GB
(`qwen3.5:9b`, `gemma4:12b`) en 16 GB con ese swap es la hipótesis más fuerte para E: al cargar el
modelo, macOS pagina memoria y el audio de Live puede perder plazos. Es una hipótesis: hay que
confirmarla con D y E.

## Medidas ya implementadas (sin verificar en Live)

- **Modo directo** (cabecera y Ajustes › Modo directo): sondeo cada 10 s y solo el estado; la IA
  local no responde mientras Live suena salvo que pulses «Responder igualmente»; menos hilos
  (`num_thread`, 4 por defecto); descarga opcional del modelo tras cada respuesta
  (`keep_alive: 0`) y botón «Descargar el modelo ahora».
- Nunca cambia a un proveedor remoto por su cuenta.
- Las cargas de instrumentos y efectos ya exigen el transporte parado.
- El asistente no recibe operaciones que el script instalado no conoce.

## Perfil de IA local ligero

No se ha descargado ningún modelo nuevo. Instalados: `qwen3.5:9b` (7,6 GB), `gemma4:12b`
(7,7 GB). Con 16 GB, un modelo de 3–4 B parámetros (~2–3 GB) cabría sin swap; descargarlo es una
decisión tuya (varios GB). Resultado con `qwen3.5:9b` sobre el simulador
(`scripts/eval/assistant-eval.mjs`, nada aprobado): **7/9** casos con el flujo correcto y plan listo;
E6 superó el límite de 3 min por turno (ahora termina con un mensaje claro) y E7 pidió una
aclaración en lugar de usar el flujo (descripción del flujo aclarada después). Tiempos 20–56 s por
caso, con Live parado.
