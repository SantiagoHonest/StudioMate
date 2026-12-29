# Perfiles musicales, plantillas e instrumentos (Prompt 07 §11–12)

## Inventario de recursos

StudioMate **no tiene un catálogo fijo de sonidos**: cada plantilla busca en el navegador de *tu*
Live (`search_library`, solo lectura) y usa el primer sonido nativo cargable de cada papel. Lo que
no encuentra aparece en el plan como «sonido no encontrado» y la pista se crea vacía. Así funciona
igual en Lite que en Suite. Los plugins externos nunca se cargan automáticamente.

## Perfiles (`packages/contracts/src/studio-profiles.ts`)

| Perfil | Tempo (por defecto) | Cuantización | Papeles |
| --- | --- | --- | --- |
| Piano íntimo | 50–90 (66) | 1 compás | piano, pad, textura |
| Minimalismo neoclásico | 60–110 (80) | 1 compás | piano, keys, pad |
| Piano mecánico | 90–140 (112) | 1/4 | piano, keys, batería |
| Electrónica orgánica | 90–124 (108) | 1 compás | keys, bajo, pad, batería, textura |
| Ambient | 50–90 (70) | 2 compases | pad, textura, keys |
| Electrónica rítmica | 110–135 (122) | 1 compás | batería, bajo, lead, pad |
| Acid y house | 118–130 (124) | 1 compás | batería, bajo, keys, pad |
| Improvisación libre | 40–200 (90) | ninguna | keys, textura, batería |

Son datos editables: añadir un perfil es añadir una entrada (búsquedas por papel, mejor primero).

## Plantillas (`prepare_template`)

| Plantilla | Perfil | Pistas (por prioridad) | Escenas |
| --- | --- | --- | --- |
| Free Sketch | Improvisación libre | Idea, Ritmo, Textura, Grabación (audio) | — |
| Organic Piano | Piano íntimo | Piano, Cuerdas, Ambiente, Piano audio | Intro, Tema, Desarrollo, Final |
| Electronic Live | Electrónica rítmica | Drums, Bass, Lead, Pad, Loop audio | Intro, A, B, Break |
| SynthMate Studio | Electrónica orgánica | SynthMate MIDI, Surge XT, SynthMate audio, Referencia | — |

Reglas:

- **Declarativas, no `.als`.** Producen un plan; para reutilizar el resultado, guarda en Live con
  «Archivo › Guardar Live Set como plantilla».
- Añaden pistas junto a lo existente; nunca borran, renombran ni sustituyen material. Una pista con
  el mismo nombre ya presente se respeta.
- Con pocas pistas libres (Lite: 8) se omiten las últimas y el plan lo dice.
- Escenas: solo se nombran las que no tienen nombre propio.
- Como mucho una pista de audio armada.
- Se combinan con cualquier perfil: «Organic Piano con perfil Ambient».

## Plugins gratuitos (manifiesto; nada se instala)

| Plugin | Licencia | Fuente oficial | En esta máquina | Uso con StudioMate |
| --- | --- | --- | --- | --- |
| Surge XT 1.3.4 | GPL-3.0 | surge-synthesizer.github.io | Sí (VST3, AU, app) | Capas Surge de SynthMate: abrir `.fxp` a mano |
| Vital | GPL-3.0 (libre) / gratuita | vital.audio | Sí (VST3, AU) | Manual; sin integración |
| Helm | GPL-3.0 | tytel.org/helm | Sí (VST3, AU) | Manual; sin integración |
| sfizz | BSD-2 | sfz.tools/sfizz | No | Abriría los SFZ de SynthMate en Live; **opcional**, requiere tu instalación |

Instalar un plugin es una decisión tuya: StudioMate no descarga ni ejecuta instaladores, y su
Remote Script no carga plugins externos (lista cerrada de mutadores).
