# Benchmark de mercado

Fecha: 2026-12-28. Capacidades tomadas de documentación oficial cuando existe. Si no, de prensa
especializada, y se indica. Nada se ha instalado ni probado.

## Comparativa

| Solución | Tipo | Qué hace (verificable) | Arquitectura | Aprobación y seguridad | Coste | Fuente |
| --- | --- | --- | --- | --- | --- | --- |
| ahujasid/ableton-mcp | Abierto (MCP) | Pistas, clips, notas, instrumentos y transporte desde Claude o Cursor | Remote Script con socket + servidor MCP Python (uv) | Sin aprobación ni permisos por operación | Gratis | [GitHub](https://github.com/ahujasid/ableton-mcp) |
| uisato/ableton-mcp-extended | Abierto (MIT) | Lo anterior más automatización (con fallos de colocación según su roadmap) y voz con ElevenLabs | Remote Script + MCP; Live 11+ | Sin aprobación | Gratis (ElevenLabs aparte) | [GitHub](https://github.com/uisato/ableton-mcp-extended) |
| ableton-live-mcp (PyPI) | Abierto | Ejecuta código Python con la API completa de Live | `exec()` en el Remote Script, TCP local | **Ejecución arbitraria de código** | Gratis | [PyPI](https://pypi.org/project/ableton-live-mcp/) |
| AbletonOSC + MCP | Abierto | Control por OSC (UDP 11000/11001) | Remote Script OSC | Sin aprobación | Gratis | Resultados de búsqueda; no verificado |
| jpoindexter/ableton-mcp | Abierto | «200+ herramientas», API REST y dispositivo Max for Live | MCP + REST + M4L | No documentado | Gratis | [GitHub](https://github.com/jpoindexter/ableton-mcp) |
| FL Studio 2026: Gopher | Comercial, integrado | Organiza pistas, fija niveles, enruta audio; marcado como experimental | Dentro de la aplicación | **Aprobar o denegar** antes de acceder al proyecto | Incluido en FL Studio | [Manual oficial](https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/gopher/gopher_control.htm) |
| Logic Pro 13: asistente | Comercial, integrado (beta) | Prompts en lenguaje natural que cambian el proyecto | Modelos de Apple y de terceros | Cambios directos; Apple dice que no entrena con proyectos ni prompts | Suscripción Creator Studio; macOS 27 | [Notas de Apple](https://support.apple.com/en-gb/109503), prensa |
| Splice Create + Rheo | DAW nuevo con IA (beta Mac) | Voz y texto para construir, arreglar y editar; genera MIDI; sugiere samples; sin plugins de terceros | DAW propio + catálogo de Splice | No documentado | Descarga gratis; exportar con Pro a 9,99 $/mes (introductorio) y unidades de IA | [MusicTech](https://musictech.com/news/music/splice-create-daw-announced/) (prensa) |
| iZotope Ozone 12 / Neutron 5 | Plugins con asistente | Asistente de mastering y de mezcla que propone ajustes | Plugin que escucha la señal | La persona decide | Ozone de 55 $ a 499 $ | [MusicRadar](https://www.musicradar.com/music-tech/unlocking-the-impossible-without-compromising-on-creative-control-izotope-ozone-12-adds-new-machine-learning-modules-and-a-more-musician-friendly-ai-assistant) (prensa) |
| Ableton Extensions SDK | Plataforma oficial | Herramientas JavaScript en menús de Live | SDK de Ableton | Lo que haga cada extensión | Solo Live 12 Suite, beta | [Ableton](https://www.ableton.com/en/live/extensions) |

## Problemas sin resolver para productores profesionales

1. **Confianza en proyectos reales.** Los MCP abiertos ejecutan sin aprobación, y alguno ejecuta código
   arbitrario. Los asistentes integrados de DAW empiezan a pedir aprobación (Gopher), pero ninguno
   documenta qué pasa al cambiar de proyecto a mitad de una petición o tras un fallo parcial.
2. **Cerrar el bucle con el oído.** Los asistentes de control no escuchan el resultado. Los de mezcla y
   mastering escuchan, pero solo dentro de su plugin. Ninguno encontrado une «cambiar el proyecto» con
   «medir antes y después con el volumen igualado».
3. **Privacidad y coste.** Los integrados dependen de suscripciones y modelos en la nube. Los abiertos
   dependen de clientes de pago o de configuraciones técnicas.
4. **Modelos pequeños.** Los MCP de Ableton exponen decenas o cientos de herramientas sueltas, lo que no
   funciona con un modelo local de 8k de contexto (medido en StudioMate).
5. **Conciencia de edición y recursos.** Ningún MCP revisado documenta límites de Live Lite o Intro.
6. **Ecosistema.** Pasar de un boceto en otra herramienta a la producción en Live sigue siendo manual.

## Dónde puede diferenciarse StudioMate

- **Seguridad verificable en Live real**:
  - emparejamiento con código y firma de cada cambio;
  - planes con huella y aprobación;
  - nunca borra ni sobrescribe;
  - sigue a Live entre sets y reanuda sin repetir pasos.
  Hoy no hay nada equivalente en los MCP abiertos.
- **Funciona con modelos locales gratuitos** gracias a los workflows deterministas (E1 y E2 completados con
  `qwen3.5:9b`) y, a la vez, con Claude Desktop.
- **Respeta la edición de Live**, incluida Lite: el público principiante tiene Lite o Intro.
- **Un bucle de escucha local** (propuesta): medir, cambiar, volver a medir y comparar con el volumen
  igualado, sin sacar audio del equipo.
- **Ecosistema Sensorium**: de SynthMate a Live, con el análisis de MusicLens y la armonía de ChordLeading.

## Limitaciones

- Lo que se dice de Logic, Splice y Ozone viene en parte de prensa, y sus capacidades reales pueden
  diferir.
- Del ecosistema de MCP de Ableton se revisaron los proyectos más visibles en la búsqueda, sin medir su
  mantenimiento ni su compatibilidad con Live 12.4.
- Los precios están en dólares y pueden haber cambiado.
