# M2.5: arquitectura de diseño sonoro

Prompt 06 §8 y §11. Qué está hecho (probado **solo en el simulador**), qué contratos hay y cómo
encajarían Surge XT y SynthMate sin tocar SynthMate.

## Principios

- Una intención musical («más brillante», «más espacio») se convierte en **pocos cambios acotados**
  de parámetros, propuestos como un plan normal que la persona aprueba.
- Solo se toca y se guarda lo que Live expone como parámetro de dispositivo. **No se promete
  restaurar el estado completo** de un dispositivo: samples, tablas de onda, modulaciones,
  presets internos y estado de plugins no se capturan.
- Determinista: el mismo set y la misma intención dan el mismo plan.
- Nada de plugins de terceros: solo dispositivos nativos de Live (regla vigente).

## Hecho (simulador)

| Pieza | Dónde | Qué hace |
| --- | --- | --- |
| Contratos | `contracts/src/sound-design.ts` | `PARAMETER_ROLES`, `SOUND_INTENTS` (10), `SOUND_AMOUNTS` (sutil 5 %, medio 10 %, claro 20 % del rango), `DeviceSnapshot` con `complete: false` siempre |
| Clasificación | `core/src/sound-design.ts` `classifyParameter` | Rol por el nombre del parámetro (corte de filtro, resonancia, ataque, caída, release, mezcla, nivel, drive, macro, interruptor, otro) |
| Cambio acotado | `boundedValue` | Un paso en la dirección de la intención, dentro de `min…max`; nunca toca interruptores, parámetros cuantizados ni «otros» |
| Flujo `shape_sound` | catálogo de flujos | Pista + intención + cantidad (+ dispositivo opcional) → hasta 4 `set_device_parameter`; «más espacio» solo moja efectos, nunca el instrumento |
| Instantánea | `snapshotOf` | Valores de todos los parámetros expuestos del dispositivo antes del cambio, en los hechos del plan |
| Tarjeta | `PlanMusic.vue` | «Drift › Filter Freq: 0,7 → 0,75» y el aviso de lo que no se puede restaurar |

Pruebas: `tests/unit/sound-design.test.ts` (simulador). Pendiente en Live: caso M2.5 de la
[sesión de validación](../testing/VALIDATION_SESSION.md).

## Lo que falta (orden propuesto)

1. **Restaurar y A/B.** Un flujo `restore_sound` que proponga volver a los valores de una
   instantánea guardada (plan normal, aprobado). El A/B alterna dos instantáneas; con la escucha de
   M3, comparar con sonoridad igualada.
2. **Inventario.** Lista de instrumentos y efectos de cada pista con sus parámetros clasificados,
   para que el modelo vea «qué se puede mover» sin leer páginas de parámetros.
3. **Macros de racks.** Los racks de Live exponen macros: un rol `macro` ya existe; falta mapear
   nombres de macros habituales a intenciones.
4. **Biblioteca de presets.** Solo presets nativos (`.adv`/`.adg`) por búsqueda en el navegador, ya
   cubierto por `load_instrument`.

## Adaptador de sintetizadores (diseño, sin código)

```text
SynthAdapter
  id: 'live-native' | 'surge-xt' | …
  identify(device): boolean                 // por className / nombre
  roles(parameters): Map<index, ParameterRole>  // tabla propia del sinte, no heurística
  limits: { maxStep: number }               // cuánto puede moverse por intención
  snapshot: 'parameters-only'               // nunca 'complete' sin prueba
```

- **Live nativo** (Drift, Operator, Wavetable, Simpler…): tablas de roles por `className` en lugar
  del nombre, más fiables. Prioridad.
- **Surge XT** (futuro): es un plugin externo. Requiere que decidas una excepción explícita a «nunca
  plugins externos» (solo ese plugin, solo cambios de parámetros, sin cargarlo StudioMate). Su
  estado completo vive en el plugin (`.fxp`): StudioMate no lo restauraría, solo los parámetros
  expuestos a Live (Configure). Sin esa decisión, no se implementa.

## Importación desde SynthMate (diseño desacoplado)

StudioMate no modifica SynthMate ni lee su código. El acoplamiento es un archivo:
`sensorium.package` v1 ([borrador](SENSORIUM_INTEROPERABILITY.md#sensoriumpackage-v1-synthmate--studiomate)).

```text
SynthMate ──exporta──▶ paquete (carpeta elegida por la persona)
                         │ leer y validar con zod (sin ejecutar nada, sin rutas fuera de la carpeta)
                         ▼
               importPackage() en core ──▶ plan normal: tempo, pistas, clips MIDI (notas en copias),
                                           audio (cuando audio.import esté verificado),
                                           sonido: preset nativo equivalente o aviso
```

- Solo lectura de una carpeta que la persona elige; tamaño y número de archivos limitados.
- Lo que Live no puede reproducir (estado de Surge XT, SFZ) se informa en la tarjeta, no se
  improvisa.
- Versionado: `version: 1`; un paquete de versión mayor se rechaza con un mensaje claro.
- Estado: diseño. Requiere que SynthMate exporte ese formato (decisión de ese proyecto).
