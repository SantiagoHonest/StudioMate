# Hoja de ruta de implementación

Fecha: 2026-12-28. Prioriza con la [matriz](CAPABILITY_MATRIX.md) y los [26 casos](PROFESSIONAL_USE_CASES.md).

**Cómo se mide la cobertura.** Hoy, de 122 pasos verificables:

- 40 (33 %) están verificados en Live real;
- 59 (48 %) están al menos implementados.

La proyección de cada hito marca como implementadas sus capacidades y vuelve a contar los pasos con el
mismo método. Es una proyección, no un resultado.

Todo se mantiene a coste cero: sin nube obligatoria, sin servicios de pago y con dependencias locales
revisadas. Cada cambio del Remote Script instalado necesita autorización expresa y se prueba antes en un
set desechable.

## Hitos

| Hito | Contenido | Valor musical | Viabilidad | Riesgo | Esfuerzo | Lite | Cobertura tras el hito |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **M0. Consolidar** (inmediato) | Ver abajo | Lo que ya existe funciona de verdad en Live | Alta: casi sin cambios de script | Bajo | S–M | Sí | Live real 33 % → 46 % (si las 19 capacidades pasan en Live) |
| **M1. Script 0.4: capacidades B de bajo riesgo** | Compás, marcadores, nombre y color de escena, cuantización global, notas con probabilidad y expresión, Capture MIDI, pánico, lectura de medidores, CPU, routing y monitorización, lista de plugins, `insert_device` para efectos; script por módulos con negociación de capacidades y eventos | Sesiones más completas; directo más seguro | Alta (LOM documentado) | Medio: hilo principal de Live | M | Sí | 61 % implementado; 7 escenarios ≥ 80 % |
| **M2. Armonía y ritmo deterministas** | Voicings, conducción de voces, swing, groove, variaciones (`vary_clip`), bajo desde acordes; router de intenciones y `find_capability` | Composición con criterio musical, también con modelos locales | Alta (núcleo puro, sin script) | Bajo | M | Sí | 65 %; 9 escenarios |
| **M3. Escuchar** | Process tap del proceso de Live, métricas (LUFS, true peak, bandas, correlación), instantáneas y A/B con volumen igualado, restauración | Decidir con el oído: antes, después, conservar o descartar | Media: permiso nuevo y Rust de audio | Medio: privacidad y CPU | L | Sí | 77 %; 12 escenarios |
| **M4. Mezcla, routing y audio** | Retornos, envíos y efectos nativos verificados, sidechain, paralelo, imagen estéreo, análisis espectral, importar audio, warp y transposición | Mezcla asistida y diagnóstico de routing | Media: sidechain por API sin verificar | Medio | L | Sí (2 retornos) | 84 %; 16 escenarios |
| M5. Arrangement | Leer el timeline, Session → Arrangement, secciones, arreglo completo | De loop a canción | Media | Medio | L | Sí | — |
| M6. Ecosistema Sensorium | `sensorium.package`, instantánea para MusicLens, hallazgos → planes, ChordLeading | Flujo entre aplicaciones | Depende de contratos con otros repositorios | Bajo | M–L | Sí | — |

### M0 en detalle (sin cambiar el script salvo 0.3.1)

1. **Lecturas que esperan a Live.** Mientras se aplica un paso largo (cargar un instrumento), las lecturas
   de fondo esperan o se reintentan, en lugar de mostrar «Ableton no responde». Origen: incidente de E2.
2. **Verificar en Live las 20 operaciones implementadas sin prueba real**, con una lista guiada en el set
   desechable. Las que pasen suben a clase A y pueden entrar en `LIVE_AUTO_ELIGIBLE`.
3. **Workflows en el MCP de Desktop**: exponer `prepare_session` y `prepare_clip` para que Claude Desktop
   no tenga que componer planes paso a paso.
4. **Convivencia con Ollama**: no inferir mientras se aplica un plan, `keep_alive` corto y explicar la
   opción Claude Desktop (inferencia remota, datos fuera del equipo según el nivel de compartición).
5. **Decisión sobre el script 0.3.1** (confianza persistente entre sets): pendiente del propietario.
6. **Documentación**: corregir las incoherencias de [CURRENT_CAPABILITIES.md](CURRENT_CAPABILITIES.md)
   (versión del MCP, efecto de `load_instrument` sobre la selección, Controladores).

## Capacidades profesionales (después de M4)

Arrangement completo, envolventes de clip, construcción de racks y Drum Racks, `audio.to_sampler`
(12.4), verificación de archivos exportados y comparación con referencias, perfiles y plantillas
adaptativas.

## Investigación experimental

- **Plugin analizador propio** (VST 3 SDK, MIT): escucha por pista sin cambiar el set. Requiere decidir la
  excepción a «sin plugins externos».
- **Link Audio** como vía de escucha: comprobar si existe un SDK público.
- **Lectura de `.als`** en solo lectura para detectar dependencias que faltan.
- **Live 13 beta**: repetir las pruebas del script; Capture Automation y racks de 32 macros.

## Capacidades condicionadas por terceros

| Condición | Capacidades |
| --- | --- |
| Live Suite | Max for Live (modulación, A/B de dispositivo, MIDI Tools propios), Extensions SDK, separación de stems |
| Live Standard o superior | Audio a MIDI, slicing, más de 2 retornos, más de 16 pistas |
| Plugins de terceros | Adaptador de Surge XT (OSC), restaurar estados de SynthMate en Live |
| Otros repositorios | Contratos con SynthMate, MusicLens y ChordLeading |

## Próximos cinco hitos

M0 → M1 → M2 → M3 → M4. Cada uno termina con algo que se usa musicalmente:

- **M0**: E1 y E2 y las operaciones actuales, fiables en Live.
- **M1**: preparar un directo (escenas con nombre, cuantización, pánico) y capturar ideas improvisadas.
- **M2**: progresiones con conducción de voces y variaciones rítmicas desde un modelo local.
- **M3**: rediseñar un sonido y quedarse con la mejor versión tras un A/B igualado.
- **M4**: analizar bombo y bajo, y aplicar sidechain o EQ con comprobación posterior.
