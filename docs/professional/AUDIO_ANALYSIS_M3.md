# M3: análisis acústico (prototipo aislado)

Prompt 06 §9. Continúa la [investigación de acceso al audio](AUDIO_ACCESS_RESEARCH.md). **No se ha
capturado audio real**: el prototipo solo se alimenta con señales sintéticas generadas en las
pruebas. Activar una captura real necesita tu consentimiento y el permiso de macOS.

## Prototipo: `packages/audio-analysis`

TypeScript sin dependencias, sin E/S y sin captura. Recibe búferes PCM (mono o estéreo,
Float32) y devuelve métricas de mezcla:

| Métrica | Método | Comprobado con |
| --- | --- | --- |
| Sonoridad integrada (LUFS) | ITU-R BS.1770-4: ponderación K, bloques de 400 ms con 75 % de solape, puertas absoluta (−70) y relativa (−10 LU) | Seno 1 kHz estéreo a −23 dBFS → −23,0 LUFS; −33 → −33; a 44,1 kHz igual; caso 3 de EBU Tech 3341 (10 s −36 / 60 s −23 / 10 s −36) → −23 ±0,1 |
| Momentánea máxima | Bloque de 400 ms más fuerte | Informe conjunto |
| Pico de muestra y true peak (dBTP) | Sobremuestreo ×4 con sinc enventanado (BS.1770-4 anexo 2) | Seno de 12 kHz con fase 45°: pico de muestra −9,0, true peak ≈ −6,0 |
| Correlación estéreo | Pearson L/R | Mono 1, invertido −1, ruido independiente ≈ 0 |
| Balance por bandas | 7 bandas (sub … aire), dB relativos a la más fuerte | Seno de 125 Hz → banda «low» |

Pruebas: `tests/unit/audio-analysis.test.ts` (8). No está conectado a la app: es un prototipo.

## Límites de MusicLens y StudioMate

StudioMate solo mide **la mezcla** para decidir cambios en el set (nivel, picos, bandas,
estéreo) y comparar antes/después con sonoridad igualada. El análisis musical de una obra
(secciones, motivos, armonía de grabaciones, escucha guiada) es de MusicLens; StudioMate le pasaría
métricas o extractos con el contrato `studiomate.session-snapshot`, nunca lo duplica.

## Captura con Core Audio process tap: evaluación (sin ejecutar)

- API: `AudioHardwareCreateProcessTap` (macOS 14.2+) sobre el PID de Live, más un dispositivo
  agregado para leer el tap. Solo la salida de Live, nunca otras apps ni el micrófono.
- Permiso: macOS pide permiso de captura de audio la primera vez; el texto
  (`NSAudioCaptureUsageDescription`) y si se atribuye a StudioMate Desktop o al proceso hijo hay que
  comprobarlo en un prototipo **con tu consentimiento**.
- Implementación prevista en Rust dentro del proceso de Tauri (no en el host Node, que no puede
  lanzar procesos ni tiene acceso a Core Audio), pasando bloques al analizador. El analizador de
  este prototipo se portaría a Rust o se ejecutaría sobre bloques ya en el host.
- Coste: análisis por bloques de 100 ms; medir con el [protocolo de rendimiento](../testing/PERFORMANCE_PROTOCOL.md)
  antes de activarlo, y no capturar si Live va justo de CPU.
- No se ha escrito código de captura: sin poder probarlo ni pedir el permiso, el código no
  verificado aportaría poco y podría inducir a error.

## ¿Plugin analizador propio?

**Todavía no es necesario.** El process tap cubre el máster, que es lo que piden los casos
actuales. El plugin solo aporta escucha por pista sin cambiar el set, y choca con la regla de
«nunca plugins externos». Se reconsidera cuando haya un caso que exija escuchar pistas sueltas;
la excepción (solo lectura, firmado, de StudioMate) sería decisión tuya.

## Siguiente paso (necesita tu autorización)

1. Prototipo de process tap en Rust que solo cuente muestras y nivel, con el permiso de macOS
   pedido delante de ti.
2. Conectar el analizador y mostrar LUFS/true peak en la app, opt-in por sesión y con indicador
   visible.
