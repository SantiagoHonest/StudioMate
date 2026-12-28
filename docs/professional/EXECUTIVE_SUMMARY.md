# Resumen ejecutivo: StudioMate Professional

Fecha: 2026-12-28. Base: auditoría del código, Live 12.4.17 Lite real, documentación oficial de Ableton,
Cycling ’74, Apple y Steinberg, y benchmark de mercado. Detalle en los documentos de esta carpeta.

## 1. Qué puede hacer StudioMate hoy

- **Leer** casi todo lo que hay en Session: pistas, dispositivos y racks, parámetros, notas, Browser,
  transporte, edición y límites. Las 11 lecturas están verificadas en Live real.
- **Cambiar** Live con 27 operaciones que nunca borran ni sobrescriben:
  - 7 verificadas en Live real (tempo, crear pistas MIDI, crear clips, armar, cargar instrumento nativo,
    escribir notas en clip vacío, lanzar clip);
  - 11 probadas con el script real contra Live falso;
  - 9 solo en el simulador.
- **Planes completos desde el chat con un modelo local**: E1 (preparar una sesión) y E2 (piano con
  acordes que suena), completados en Live real el 28-12 con `qwen3.5:9b`. Siempre con aprobación,
  verificación del efecto, seguimiento de Live entre sets y reanudación sin repetir pasos.
- **Clientes externos** (Claude Desktop y otros, vía MCP) leen y proponen. Solo Desktop emparejado aplica.

Cobertura de los 26 casos profesionales: 33 % de los pasos verificados en Live y 48 % implementados.

## 2. Qué podría llegar a hacer

Con las interfaces que Live ya ofrece en todas las ediciones (clase B, 67 capacidades):

- compás, marcadores, escenas con nombre, cuantización, Capture MIDI y grabación;
- notas con probabilidad y expresión;
- routing, monitorización, retornos, sidechain y medidores;
- efectos y racks nativos (`insert_device`);
- warp e importación de audio;
- Arrangement (leer, crear clips, pasar de Session a Arrangement) y envolventes de clip.

Con desarrollo propio (clase C, 44): conducción de voces, swing y variaciones, escucha local con
métricas profesionales, A/B con el volumen igualado, inventario de recursos e integración con SynthMate,
MusicLens y ChordLeading.

## 3. Limitaciones superables con desarrollo

- **Escuchar**: con un process tap del proceso de Live (macOS 14.2+), en local y opt-in, y más adelante
  con un plugin analizador propio.
- **Fiabilidad con modelos pequeños**: más workflows deterministas y descubrimiento progresivo de
  herramientas.
- **Restaurar estados** sin ⌘Z: instantáneas de parámetros.
- **Reversa, normalización y otros procesos de audio**: procesado local del archivo y reimportación.
- **Falsos «Ableton no responde»** durante cargas largas y la convivencia con Ollama.

## 4. Limitaciones que dependen de Ableton

- **Sin API (clase E, 20 capacidades)**:
  - exportar o renderizar y exportar stems;
  - guardar, abrir o crear sets;
  - agrupar, reordenar y congelar pistas, y hacer bounce;
  - fades;
  - mapeos MIDI;
  - automatización de pista en Arrangement y curvas;
  - guardar presets.
  StudioMate puede guiar y verificar, pero no ejecutar.
- **Por edición (clase D, 6)**: Max for Live, Extensions SDK y separación de stems solo en Suite; audio a
  MIDI y slicing en Standard o superior. En Lite: 8 pistas, 16 escenas y 2 retornos.
- **El API Python no está documentado oficialmente**: cada función se prueba en Live antes de darla por
  buena.
- **Live 13** (beta, principios de 2027): no hay información pública sobre cambios en la API.

## 5. Arquitectura necesaria

La actual (contratos, núcleo puro, Desktop como único punto de cambio) se conserva. Hay que añadir:

- un registro de operaciones **por dominios** con ficha de capacidad (la matriz JSON es el primer paso);
- un **Remote Script por módulos** con negociación de capacidades y eventos de Live;
- **workflows como interfaz principal** para la IA, con un router de intenciones y `find_capability`;
- **análisis acústico** como proceso aparte en Rust;
- un **modelo de estado** con instantáneas;
- contratos versionados con Sensorium.

Ver [PROFESSIONAL_ARCHITECTURE.md](PROFESSIONAL_ARCHITECTURE.md).

## 6. Próximos cinco hitos

| Hito | Resultado musical | Cobertura proyectada |
| --- | --- | --- |
| M0. Consolidar | E1, E2 y las 27 operaciones fiables en Live; sin falsos «no responde»; workflows en el MCP | Live real 33 % → 46 % |
| M1. Script 0.4 (clase B de bajo riesgo) | Directo preparado; capturar ideas; ver niveles y CPU | 61 % implementado |
| M2. Armonía y ritmo | Voice leading y variaciones rítmicas desde un modelo local | 65 % |
| M3. Escuchar | Antes y después, A/B igualado, conservar o descartar | 77 % |
| M4. Mezcla, routing y audio | Bombo y bajo, sidechain, cadenas de efectos, importar audio | 84 % |

## Decisiones que corresponden al propietario

1. Script 0.3.1 (confianza persistente entre sets) y, más adelante, 0.4 (M1): requieren autorización.
2. Excepción a «sin plugins externos» para el analizador propio de StudioMate y, aparte, para Surge XT.
3. Activar la captura de audio local (permiso de macOS, opt-in).
4. Contrato `sensorium.package` con SynthMate.

## Limitaciones de esta investigación

- Ninguna capacidad nueva se ha probado en Live real: hacerlo exige cambiar el script.
- Parte del benchmark (Logic, Splice, Ozone) viene de prensa.
- Las hipótesis están marcadas como tales en la matriz JSON (`evidenceKind: "hypothesis"`).
