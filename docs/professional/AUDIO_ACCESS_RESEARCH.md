# Escucha: acceso al audio

Fecha: 2026-12-28. Equipo de referencia: Mac M5 con 16 GB y macOS 27.2 (inspección local). Nada de esto está
implementado ni probado: son opciones evaluadas con documentación y referencias.

## Objetivo

Que StudioMate pueda **escuchar antes, analizar, proponer, aplicar, escuchar después, comparar y conservar o
descartar**, sin enviar audio fuera del equipo.

## Lo que se sabe sin audio y lo que no

| Se sabe por el estado del set | Requiere audio |
| --- | --- |
| Volumen, panorama, envíos, dispositivos y sus parámetros | Sonoridad (LUFS), true peak, rango dinámico |
| Notas, acordes, ritmo y densidad MIDI | Balance frecuencial y enmascaramiento (bombo y bajo) |
| Picos aproximados por pista (`output_meter_*`, 0–1 con retención) | Fase y correlación estéreo |
| Routing, retornos y sidechain configurado | Si un cambio «suena mejor» con el volumen igualado |
| Carga de CPU (`Application.average_process_usage`) | Clics, cortes, saturación real |

## Opciones evaluadas

| Opción | Qué capta | Latencia | Memoria y CPU | Estabilidad | Fidelidad | Permisos | Privacidad | Veredicto |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Core Audio process tap** sobre el proceso de Live (macOS 14.2+) | Salida completa de Live | Un búfer (~10 ms) | Baja; análisis por bloques | API de Apple; hay casos de búferes a cero en foros | Digital, sin conversión | Permiso de captura de audio de macOS (una vez) | Local | **Recomendada para el máster** |
| Solo de pista y tap | Una pista, grupo o retorno | Un búfer | Baja | Depende de restaurar el solo | Post-fader, con retornos según routing | Igual | Local | Útil, pero cambia el estado del set: solo con aprobación y restauración |
| Pista de remuestreo (entrada «Resampling») | Máster o una pista concreta | Tiempo real | Ocupa una pista (Lite: 8) | Nativa de Live | Exacta | Ninguno adicional | Crea un archivo en el proyecto | Solo para capturas que la persona quiera conservar |
| Plugin analizador propio (VST3/AU) | Cualquier pista, grupo, retorno o máster | Ninguna para medir; envío de métricas por IPC local | Bajo en Live; trabajo en tiempo real dentro del plugin | Requiere desarrollo cuidadoso (hilo de audio) | Exacta, en el punto exacto de la cadena | Ninguno extra; cargarlo es un plugin externo | Local | **Mejor a largo plazo para escuchar por pista**. VST 3 SDK con licencia MIT (3.8) |
| Driver virtual (tipo BlackHole) | Salidas que Live envíe al driver | Un búfer | Baja | Fiable | Exacta | **Instalar un driver de sistema** | Local | Descartado por defecto: instalación con privilegios; GPL-3.0 |
| Exportación temporal | Lo que se exporte | Render completo | Disco | Fiable | Exacta | Gesto humano (sin API) | Archivos locales | Solo para entregas y verificación final |
| Stems de Live | Pistas individuales | Render | Disco | Fiable | Exacta | Gesto humano | Archivos locales | Igual que la exportación |
| Link Audio (12.4) | Audio publicado por Live a pares Link | Configurable | Red local | Desconocida | Sin dato | Ninguno | Red local | Investigación: no hay SDK público verificado |
| MusicLens | Lo que StudioMate le pase | — | En MusicLens | — | — | — | Local | Consumidor del audio capturado, no fuente |

## Diseño propuesto

```text
Live ──(process tap: solo lectura de la salida)──▶ Capturador (Rust, dentro de StudioMate Desktop)
                                                     │ ventanas de N compases, sincronizadas con la posición
                                                     ▼
                                               Analizador (Rust)
                                                     │ LUFS-I/S/M, true peak, crest/rango, espectro por bandas,
                                                     │ correlación estéreo; nunca guarda audio salvo petición
                                                     ▼
                                     AnalysisReport (JSON local, con referencia a la región)
                                                     │
                        ┌────────────────────────────┼───────────────────────────────┐
                        ▼                            ▼                               ▼
              Motor de planes            Comparación A/B igualada             MusicLens (opcional)
```

Ciclo de una intervención:

1. **Escuchar antes.** Se fija una región (bucle de N compases y posición). La captura empieza con el
   transporte en marcha y se alinea a compás. Las métricas se guardan como estado A.
2. **Analizar.** Métricas deterministas, y el modelo solo las interpreta. Cada observación cita su medida
   y su región.
3. **Proponer.** Un plan normal, con la mejora esperada expresada en métricas (por ejemplo, −3 dB en
   60–120 Hz del bajo).
4. **Aplicar.** Antes, StudioMate guarda una instantánea de parámetros (capacidad `inst.state_restore`) y
   después aplica el plan aprobado.
5. **Escuchar después.** Misma región, misma duración y mismo punto de la cadena.
6. **Comparar.** Las diferencias se calculan con la sonoridad igualada: la versión más fuerte no gana por
   volumen. Las dos se pueden reproducir alternando con la compensación aplicada.
7. **Conservar o descartar.** Descartar restaura la instantánea de parámetros. Lo creado (pistas, clips) se
   deshace con ⌘Z humano, como hoy.

Requisitos de seguridad:

- La captura es opt-in por sesión, con un indicador visible mientras está activa.
- Solo se capta el proceso de Live, nunca otras aplicaciones ni el micrófono.
- Sin audio en disco por defecto: solo métricas. Si la persona quiere guardar extractos, van a una carpeta
  aprobada.
- Nunca se envía audio a proveedores remotos. Con un proveedor remoto activo, solo se comparten métricas
  según el nivel de compartición elegido.
- Antes de capturar se comprueba la carga de CPU (`res.performance`). Si Live va justo, StudioMate lo
  avisa y no captura.

## Riesgos y preguntas abiertas

- **Permiso.** El texto exacto del permiso de macOS para process taps y su atribución a StudioMate Desktop
  (no al proceso hijo) hay que comprobarlo en un prototipo.
- **Rendimiento.** Con un modelo local cargado, la captura y el análisis suman carga. Medir en el M5 con
  Live en marcha antes de activarlo por defecto (incidente de E2).
- **Escucha por pista.** Sin el plugin propio, escuchar una pista exige cambiar el estado (solo), y eso
  requiere aprobación y restauración garantizada.
- **Plugin propio.** Choca con la decisión actual de «nunca plugins externos». Esa regla protege de
  plugins de terceros. Una excepción para el analizador de StudioMate (solo lectura, firmado) es una
  decisión que corresponde al propietario.

## Fuentes

- [Apple: AudioHardwareTap](https://developer.apple.com/documentation/coreaudio/audiohardwaretap) y
  [AudioCap](https://github.com/insidegui/AudioCap) (referencia abierta)
- [Licencia VST 3 (MIT, 3.8)](https://steinbergmedia.github.io/vst3_dev_portal/pages/VST+3+Licensing/VST3+License)
- [libebur128](https://github.com/jiixyj/libebur128) (MIT: EBU R128 y true peak)
- [BlackHole](https://github.com/ExistentialAudio/BlackHole) (GPL-3.0)
- [LOM Track: medidores](https://docs.cycling74.com/apiref/lom/track/) y
  [notas de versión de Live 12: Link Audio](https://www.ableton.com/en/release-notes/live-12/)
