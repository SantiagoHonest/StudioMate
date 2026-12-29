# SynthMate y Ableton Live juntos

Guía para tocar con los dos a la vez. **StudioMate no cambia ninguna configuración MIDI ni de
audio**: todos los pasos son tuyos, en las preferencias de cada aplicación. Plantilla de apoyo:
«SynthMate Studio» (crea las pistas, no toca el enrutado).

## Equipo

| Equipo | Papel |
| --- | --- |
| Yamaha NP-32 | Teclado MIDI por USB (y salida de audio a la IXO22 si lo grabas) |
| Novation Launchkey Mini MK3 | Control de Live con su script propio (StudioMate no lo toca) |
| Steinberg IXO22 | Interfaz de audio: entradas 1-2, salida a monitores |
| SynthMate Desktop | Generador y sintetizador |
| Ableton Live 12 Lite | Grabación, arreglo y directo |

## 1. Tempo: Ableton Link (recomendado)

Activa Link en Live (Preferencias › Link, Tempo y MIDI) y en SynthMate. Sin cables ni puertos
virtuales; el tempo y la fase se comparten en el mismo Mac. Si SynthMate no ofrece Link en tu
versión, usa reloj MIDI (abajo).

## 2. Reloj MIDI (alternativa)

Un solo maestro. Live como maestro: en Preferencias › MIDI, activa «Sincronizar» de salida en el
puerto IAC. SynthMate como esclavo de ese puerto. No actives sincronización en ambos sentidos.

## 3. MIDI entre aplicaciones (bus IAC)

1. Abre *Configuración de Audio MIDI* › Ventana › Estudio MIDI › *Driver IAC* y activa
   «El dispositivo está conectado». Crea un puerto «SynthMate».
2. SynthMate → Live: SynthMate envía al puerto IAC; en Live, la pista «SynthMate MIDI» recibe de
   «IAC SynthMate».
3. Evita notas duplicadas: el NP-32 debe ir **a una sola** aplicación. Si va a SynthMate, en Live
   desactiva «Pista» de entrada del NP-32 o deja la pista sin armar.
4. Evita bucles MIDI: no reenvíes en Live la salida al mismo puerto IAC del que recibe.

## 4. Audio

- Grabar SynthMate en Live: el mismo Mac no comparte audio entre apps sin un driver virtual; con
  la IXO22, saca SynthMate por sus salidas y grábalo por una entrada (cable) **o** usa la
  exportación `.smx` (stems exactos, sin latencia).
- Monitorización: en la pista «SynthMate audio» deja «Monitor: Off» para no oír el sonido dos veces
  y no crear realimentación.
- Una sola aplicación como dueña de la IXO22 a 48 kHz evita cambios de frecuencia.

## 5. Latencia

- Búfer 128–256 muestras en Live para tocar; 512 para mezclar.
- Live compensa la latencia de sus pistas; el audio que llega desde fuera llega tarde: ajusta
  «Compensación de latencia de grabación» si grabas por cable.
- El modo rendimiento de StudioMate reduce las lecturas mientras tocas.

## 6. Comprobación rápida

1. Tempo igual en ambas (Link activo).
2. Una nota del NP-32 suena **una** vez.
3. La pista «SynthMate MIDI» muestra actividad al tocar SynthMate.
4. Sin acople al subir la ganancia de la IXO22.

## Cuándo usar cada vía

| Necesitas | Vía |
| --- | --- |
| El sonido exacto de SynthMate en tu set | Exportar `.smx` → Importar |
| Tocar SynthMate y grabar ideas en Live | Link + IAC MIDI |
| Grabar la interpretación de SynthMate como audio | Salida IXO22 → entrada → pista de audio |
