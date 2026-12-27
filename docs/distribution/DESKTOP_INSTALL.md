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
3. En StudioMate, pestaña **Estudio → Diagnóstico**, pulsa **Instalar (solo lectura)**. Copia el
   Remote Script en `~/Music/Ableton/User Library/Remote Scripts/StudioMateProbe` y crea un token
   privado en `~/Library/Application Support/StudioMate`.
4. Reinicia Live. En **Ajustes → Tempo y MIDI**, elige `StudioMateProbe` en una fila **libre** de
   Control Surface, con Entrada y Salida en **Ninguno**. No sustituyas el script de tu controlador.
5. En StudioMate elige **Ableton Live**. Deberías ver el tempo y las pistas.

Desde la app, el script se instala en modo **solo lectura**. El modo con escritura todavía no se
distribuye.

## Diagnóstico

| Síntoma | Qué mirar |
| --- | --- |
| «Sin conexión» | Live abierto, script elegido en Control Surface y estado `installed` en Diagnóstico |
| Estado `modified` | Alguien cambió los archivos del script: vuelve a instalar |
| El chat no responde | Ollama abierto y un modelo elegido en Conexiones. Los controles manuales siguen funcionando |
| Live no muestra el código al emparejar | Script de solo lectura: el emparejamiento no está disponible |

## Restaurar y desinstalar

- **Deshacer una desinstalación**: **Restaurar** vuelve a poner la copia más reciente de
  `~/Library/Application Support/StudioMate/backups`, que es el script recién quitado.
- **Desinstalar el script**: botón **Desinstalar**. El script pasa a `backups` y no se borra.
- **Quitar todo**: desinstala el script, borra la app de Aplicaciones y elimina la carpeta
  `~/Library/Application Support/StudioMate`. Contiene el token, las copias, el historial y los
  permisos. Quita también StudioMateProbe de la fila de Control Surface en Live.

## Qué no contiene el paquete

Ni secretos, ni modelos, ni licencias, ni perfiles. El token se crea en cada Mac al instalar. El
script de compilación falla si encuentra en la app el nombre del usuario o su carpeta personal.
