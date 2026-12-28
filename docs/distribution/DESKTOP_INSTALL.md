# StudioMate Desktop: instalación privada

Guía para la otra persona productora que usará StudioMate en su Mac.

## Tres cosas distintas

| | Qué es | Estado |
| --- | --- | --- |
| App de desarrollo | `corepack pnpm run desktop:dev` desde el repositorio. Necesita Node, pnpm y Rust | Compila; no se ha abierto la ventana en modo desarrollo |
| Artefacto probado | `StudioMate.app` y `StudioMate_0.1.0_aarch64.dmg`, creados con `node scripts/build-desktop.mjs` | Creados en el Mac del propietario: la app arranca su proceso y se cierra limpia; no contienen rutas personales |
| Instalador distribuible | App firmada con Developer ID y notarizada por Apple | **No existe**: requiere la cuenta de desarrollador de Apple (99 USD/año), sin decidir |

## Requisitos

- Mac con Apple Silicon y macOS 13 o posterior. La compilación actual es solo arm64.
- Ableton Live 12 (probado con 12.4.17 Lite).
- Opcional: [Ollama](https://ollama.com) con un modelo ya descargado, para el chat. StudioMate no
  descarga modelos.

No hace falta Node, pnpm ni Rust: la app lleva su propio proceso (Node empaquetado, unos 114 MB).
**Sin comprobar** en un Mac limpio.

## Instalar

1. Abre `StudioMate_0.1.0_aarch64.dmg` y arrastra StudioMate a Aplicaciones.
2. La app no está notarizada, así que macOS la bloquea la primera vez. Abre **Ajustes del
   Sistema → Privacidad y seguridad** y pulsa **Abrir igualmente** junto al aviso de StudioMate.
   No desactives Gatekeeper ni otras protecciones. (Es el procedimiento de Apple para apps sin
   notarizar; sin comprobar todavía en otro Mac.)
3. Al abrir StudioMate, la guía inicial (6 pasos, se puede retomar desde Ajustes) lleva a
   **Ajustes › Ableton Live**. Ahí la app detecta Ableton y la User Library y ofrece **Instalar solo
   lectura** o **Instalar con cambios…** (pide confirmación). Copia el Remote Script en
   `~/Music/Ableton/User Library/Remote Scripts/StudioMateProbe` y crea un token privado en
   `~/Library/Application Support/StudioMate`. Si hay una versión nueva, lo indica; actualizar es
   reinstalar con confirmación.
4. Reinicia Live. En **Ajustes → Tempo y MIDI**, elige `StudioMateProbe` en una fila **libre** de
   Control Surface, con Entrada y Salida en **Ninguno**. No sustituyas el script de tu controlador.
5. En StudioMate elige **Ableton Live**. Deberías ver el tempo y las pistas.

Con cambios, Live mostrará un código para emparejar en cada sesión; sin emparejar, nada cambia.

## Diagnóstico

| Síntoma | Qué mirar |
| --- | --- |
| «Sin conexión» | Live abierto, script elegido en Control Surface y estado `installed` en Diagnóstico |
| Estado `modified` | Alguien cambió los archivos del script: vuelve a instalar |
| El chat no responde | Ollama abierto y un modelo elegido en Ajustes › IA. Ajustes › Diagnóstico avanzado muestra el detalle |
| Live no muestra el código al emparejar | Script de solo lectura: instala «con cambios» |
| Un cliente MCP dice «Open StudioMate Desktop» | La app está cerrada: las integraciones funcionan a través de ella |

## Restaurar y desinstalar

- **Deshacer una desinstalación**: **Restaurar** (Ajustes › Ableton Live) vuelve a poner la copia
  más reciente de `~/Library/Application Support/StudioMate/backups`, que es el script recién
  quitado.
- **Desinstalar el script**: botón **Desinstalar**. El script pasa a `backups` y no se borra.
- **Quitar todo**: desinstala el script, borra la app de Aplicaciones y elimina la carpeta
  `~/Library/Application Support/StudioMate`. Contiene el token, las copias, el historial, los
  permisos y los ajustes de IA. Borra las claves de IA desde Ajustes › IA (o en Acceso a Llaveros,
  servicio `lab.sensorium.studiomate.ai`). Quita también StudioMateProbe de la fila de Control
  Surface en Live.

## Qué no contiene el paquete

Ni secretos, ni modelos, ni licencias, ni perfiles. El token se crea en cada Mac al instalar. El
script de compilación falla si encuentra en la app el nombre del usuario o su carpeta personal.
