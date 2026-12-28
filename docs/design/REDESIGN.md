# Rediseño de StudioMate Desktop (fase 04)

## Antes y después

| Antes | Después |
| --- | --- |
| Cuatro pestañas (Estudio, Asistente, Permisos, Conexiones); las aprobaciones en otra pestaña | Una conversación central; las propuestas y los planes se aprueban dentro del chat |
| Términos técnicos (`slotIndex`, adaptador, token) | «Escena 2 · hueco libre», «Ableton Live», «Cambios con aprobación» |
| A 390 px el contenido se salía por la derecha | Cabecera en dos filas y tarjetas que se ajustan desde 360 px |
| Ajustes mezclados con el uso diario | Tres niveles: conversación, contexto (pistas, autonomía) y Ajustes |

Capturas: [antes](screenshots/before/) (3 vistas × 2 tamaños) y [después](screenshots/after/)
(11 estados × 4 tamaños: 390×750, 800×700, 1200×850 y 1440×900). Se generan con la vista previa
de desarrollo (`?preview=<estado>`), que usa un proceso de confianza falso y las mismas acciones
que haría una persona; la compilación de producción no la incluye.

## Decisiones principales

1. **El chat es la pantalla principal.** Al abrir, el cursor está en la caja de texto. Las
   sugerencias solo nombran capacidades que existen.
2. **Aprobar donde está el contexto.** Cada propuesta es una tarjeta en la conversación con
   Aprobar / Modificar / Rechazar / Ver detalles. La misma tarjeta cambia de estado (Pendiente →
   Ejecutando → Aplicada y verificada, o Conflicto, Fallida, Caducada…) en vez de añadir mensajes.
3. **Las tarjetas son de confianza; el texto del modelo no.** Las tarjetas se construyen solo con
   objetos validados por el núcleo. El Markdown del modelo se pinta sin HTML: no puede crear
   botones. Intro envía mensajes y nunca aprueba; un doble clic aprueba una vez.
4. **Estado de escritura en palabras.** «Solo lectura», «Cambios con aprobación», «Autonomía
   durante 18 min» o «Escritura bloqueada», con el bloqueo siempre a un clic.
5. **Interpretación frente a hechos.** Los mensajes del modelo se marcan «interpretación del
   modelo». Las tarjetas muestran lo validado y, tras aplicar, lo leído de nuevo en Live.
6. **Contexto a demanda.** Panel de pistas con color, M/S/armado, protección y «usar en el chat».
   Se abre solo en pantallas anchas.
7. **Ajustes en un diálogo** con ocho secciones. Permisos por perfil y por categoría, mostrando lo
   que se aplica en el entorno activo (en Live real no existe «Permitir» permanente).
8. **Modo compañero** de 360–480 px, opcionalmente encima de otras ventanas, que recuerda su marco.
9. **Errores con causa y acción**, por ejemplo: «Ableton está cerrado o StudioMateProbe no está
   activo», con «Volver a comprobar» y «Cómo activarlo».
10. **Estilo.** Marfil cálido y carbón, tipografía del sistema (SF Pro) y tokens de diseño. Hay
    tema oscuro con los mismos tokens (Ajustes › General). Se respeta «reducir movimiento».

## Criterios de aceptación UX

| # | Criterio | Cómo se cumple | Comprobado |
| --- | --- | --- | --- |
| 1 | Empezar sin leer el README | Guía de 6 pasos al primer arranque, recuperable desde Ajustes | Test + captura `first-open` |
| 2 | Encontrar el asistente al abrir | El chat es la vista principal | Test + `connected` |
| 3 | Pedir, revisar y aprobar sin cambiar de pestaña | Tarjetas en el chat | Test (propuesta y plan) + `pending`, `plan`, `approved` |
| 4 | Sin MCP, JSON, puertos ni Remote Scripts en el día a día | Solo aparecen en Ajustes › Ableton Live / Integraciones / Diagnóstico | Revisión de capturas |
| 5 | Estado de Ableton de un vistazo | Cabecera: conexión, real o simulador, tempo, compás, transporte | Test + todas las capturas |
| 6 | Usarlo junto a Ableton | Modo compañero 360–480 px | Captura `compact`; ventana real sin probar |
| 7 | Proteger una pista y verlo | Inspector › Proteger; etiqueta «Protegida» | Test |
| 8 | Interrumpir las escrituras al instante | Botón de bloqueo en la cabecera; anula lo pendiente | Test |
| 9 | Errores con salida clara | Avisos con causa y acción | Test + `disconnected`, `conflict` |
| 10 | Conservar funciones y garantías | Mismo proceso de confianza y política; tests del núcleo sin cambios de garantías | `verify` completo |

## Iteración 2026-12-28: proyecto cambiado en Ableton

Capturas: `screenshots/after/set-changed-*.png`.

- **Causa y acción junto al botón desactivado.** Al principio el aviso estaba arriba de la tarjeta,
  fuera de la vista, al lado de un «Aprobar» gris sin explicación. Ahora «Has cambiado de proyecto en
  Ableton. Necesitamos volver a conectar la escritura» y «Emparejar ahora» están justo encima de los
  botones de decisión, igual que las diferencias con el set actual.
- **Un solo aviso.** Si una tarjeta ya lo explica, la barra superior no lo repite.
- **Cinco estados en la cabecera**, siempre los reales: «Ableton no responde», «solo lectura», «sin
  emparejar», «emparejado» y «escritura bloqueada». El menú de escritura dice «Falta emparejar» en
  lugar de «Solo lectura», que se confundía con un script de solo lectura.
- **Por debajo de 960 px** se oculta el nombre de la marca para que la cabecera quepa en una fila.
- **Sin códigos internos a la vista.** Los errores de cada paso se dan en palabras, y el mensaje
  técnico queda en «Ver detalles».

## Limitaciones pendientes

- No se ha recorrido la **ventana real de Tauri**: el tamaño compacto, «siempre encima» y el
  llavero solo se han probado compilando y en la vista previa.
- Las conversaciones se guardan solo en memoria.
- La sección Controladores es informativa: no hay integración.
- No hay botón «Abrir Ableton»: la app no lanza otras aplicaciones.
