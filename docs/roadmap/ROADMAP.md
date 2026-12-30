# Hoja de ruta

| Fase | Contenido | Estado |
| --- | --- | --- |
| 00 | Investigación y decisiones | Hecha |
| 01 | Repositorio, calidad, contratos, núcleo | Hecha |
| 02 | Simulador, MCP y CLI | Hecha |
| 02b | Probar con Claude Code, Desktop, Codex y Ollama | Parcial: Ollama probado; clientes externos sin probar |
| 03a | Lectura de Live 12 Lite con StudioMateProbe | Hecha en Ableton real |
| 03b | Escritura controlada: emparejamiento, propuestas, tempo, pista y clip | Probada en Ableton; faltan las pruebas físicas de bloqueo, conflicto, ⌘Z, límite y reconexión |
| 04a | Permisos con autorizaciones temporales, categorías y caducidad | Hecha en simulación |
| 04b | Motor de planes deterministas | Hecho en simulación; falta el plan real |
| 04c | 24 operaciones musicales (transporte, pistas, escenas, MIDI en copias, instrumentos y efectos nativos, mezcla) | Script 0.3.0 probado contra Live falso; **falta autorizar la instalación** |
| 04d | MCP y CLI → propuestas en Desktop | Hecho en simulación; clientes reales sin probar |
| 04e | Proveedores de chat (Ollama, OpenAI, Anthropic, compatible) y llavero | Hecho; sin llamadas de pago |
| 04f | Rediseño centrado en el chat, onboarding y modo compañero | Hecho; falta recorrer la ventana real |
| 04g | Utilidades musicales deterministas en `core/music.ts`: nombres de nota, intervalos, compases y posiciones, validar, transponer, velocidad, cuantizar y humanizar con semilla | Hechas y probadas; el análisis armónico y el diseño de sonido quedan para MusicLens y SynthMate |
| 06a | M0: tiempos por categoría, emparejamiento persistente (0.3.1), integraciones MCP | Hecho en simulación y Live falso; pendiente en Live |
| 06b | Rendimiento: protocolo A–G, medición, modo directo | Herramientas hechas; medidas en Live pendientes |
| 06c | M1: Remote Script 0.4 (directo, descubrimiento de capacidades) | Hecho contra Live falso; **sin instalar** |
| 06d | M2: paquete `music` y 15 flujos musicales | Hecho en simulación (E3–E11) |
| 06e | M2.5 diseño sonoro acotado; M3 prototipo de análisis | Simulación y señales sintéticas |
| 06f | Sesión única de validación en Live | [Preparada](../testing/VALIDATION_SESSION.md) |
| 07a | 1.0 RC1: importar desde SynthMate (`.smx`), Remote Script 0.5, A/B de sonido, plantillas y perfiles | Hecho en simulación y Live falso; **0.5 sin instalar** |
| 07b | Validación única A/B/C (~25 min) | [Preparada](../testing/VALIDATION_SESSION.md) |
| 07c | Cambios en SynthMate (ritmo declarado, MIDI interpretado, mezcla en dB, compás) | Hecho (SynthMate M13) |
| 08a | Cierre de interoperabilidad con paquetes reales | Hecho en simulador; **pendiente en Live** |
| — | Fuera de la 1.0: Ableton Link, sincronización bidireccional avanzada, más compases en SynthMate, MusicLens, masterización, plugins propios, cloud, distribución pública | Aplazado |
| 08 | Firma Developer ID, notarización e instalador distribuible | Pendiente (cuenta de desarrollador de Apple, decisión del propietario) |
| 09 | Adaptador MusicLens, analizador propio, masterización | Aplazado (congelación de alcance del Prompt 07) |

**Siguiente paso:** la [sesión única de validación](../testing/VALIDATION_SESSION.md) musical en
Ableton (instalar el DMG y el script 0.5.0, con autorización). El desarrollo funcional queda
cerrado: solo correcciones, estabilidad y configuración del estudio.
