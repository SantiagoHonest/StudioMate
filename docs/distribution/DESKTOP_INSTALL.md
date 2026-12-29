# StudioMate Desktop: instalación privada

Guía para la otra persona productora que usará StudioMate en su Mac.

## Tres cosas distintas

| | Qué es | Estado |
| --- | --- | --- |
| App de desarrollo | `corepack pnpm run desktop:dev` desde el repositorio. Necesita Node, pnpm y Rust | Compila; no se ha abierto la ventana en modo desarrollo |
| Artefacto probado | `StudioMate.app` y `StudioMate_0.9.0_aarch64.dmg`, creados con `node scripts/build-desktop.mjs` | Creados en el Mac del propietario: la app arranca su proceso y se cierra limpia; no contienen rutas personales |
| Instalador distribuible | App firmada con Developer ID y notarizada por Apple | **No existe**: requiere la cuenta de desarrollador de Apple (99 USD/año), sin decidir |

## Versiones

| Pieza | Versión 1.0 RC1 | Dónde verla |
| --- | --- | --- |
| App | 0.9.0 | Ajustes › Diagnóstico avanzado › «Versión de la app» |
| Remote Script | 0.5.0 (incluido en la app) | Ajustes › Ableton Live |

## Firma ad hoc: qué implica

- La app está firmada **ad hoc** (sin Developer ID): macOS no conoce al autor y la bloquea la
  primera vez. Se abre con «Abrir igualmente» (abajo); no hay que desactivar Gatekeeper.
  `spctl --assess` la rechaza: es lo esperado sin Developer ID.
- Desde RC1 la firma es **completa**: el proceso de confianza (`studiomate-host`) y luego la app,
  con todos los recursos sellados e `Info.plist` vinculado. Si alguien altera un archivo de la app
  (por ejemplo el Remote Script incluido), la firma deja de ser válida.
- Cada compilación nueva es, para macOS, una app distinta: el permiso se pide de nuevo y el
  llavero puede volver a preguntar por las claves de IA.
- Compartida por AirDrop, mensajería o descarga, el archivo lleva la marca de cuarentena: el mismo
  procedimiento la resuelve. Si macOS dice que «está dañada», copia de nuevo la app desde el DMG
  original y comprueba el SHA-256 del DMG (`shasum -a 256 StudioMate_0.9.0_aarch64.dmg`).
- Comparte el DMG solo en privado; StudioMate no se publica ni se distribuye automáticamente.

### Cómo se firma (para quien compile)

`node scripts/build-desktop.mjs` firma y verifica en cada compilación (`scripts/macos-sign.mjs`):

1. Guarda la compilación anterior de la misma versión en `bundle/previous/`.
2. Firma de dentro hacia fuera, sin `--deep` al firmar (recomendación de Apple):
   `Contents/MacOS/studiomate-host` (identificador `lab.sensorium.studiomate.host`) y después
   `StudioMate.app`.
3. Verifica con `codesign --verify --deep --strict` y comprueba que todos los archivos del paquete
   están en el sello.
4. Crea el DMG, lo monta en solo lectura (sin Finder), verifica la app que contiene y la compara
   byte a byte con la firmada; luego desmonta solo ese montaje.
5. Imprime el SHA-256 del DMG.

**Developer ID (futuro, sin contratar):** con `STUDIOMATE_SIGN_IDENTITY="Developer ID Application:
…"` los mismos pasos añaden *hardened runtime*, sello de tiempo y los entitlements de
`apps/desktop/src-tauri/entitlements/host.plist` (JIT de V8 para el proceso Node; nada más). La
notarización (`notarytool` y `stapler`) sería un paso posterior. Sin probar: requiere la cuenta de
desarrollador de Apple.

## Requisitos

- Mac con Apple Silicon y macOS 13 o posterior. La compilación actual es solo arm64.
- Ableton Live 12 (probado con 12.4.17 Lite).
- Opcional: [Ollama](https://ollama.com) con un modelo ya descargado, para el chat. StudioMate no
  descarga modelos. Recomendado: `qwen3.5:4b` (4 GB, ligero) o `qwen3.5:9b` (más preciso, 7,6 GB);
  se instalan con `ollama pull …` y no tienen coste.
- Opcional: [SynthMate](../integrations/SYNTHMATE_IMPORT.md) para importar sus `.smx` y Surge XT
  (gratuito, GPL) para sus capas Surge.

No hace falta Node, pnpm ni Rust: la app lleva su propio proceso (Node empaquetado, unos 114 MB).
**Sin comprobar** en un Mac limpio.

## Instalar

1. Abre `StudioMate_0.9.0_aarch64.dmg` y arrastra StudioMate a Aplicaciones.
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

## Uso diario

1. Abre Live y tu set; luego StudioMate (modo compañero al lado de Live si la pantalla es pequeña).
2. Pide en el chat lo que quieres («prepárame una sesión de piano orgánico», «escribe Lam, Fa, Do,
   Sol en Piano»): cada cambio llega como plan y lo apruebas.
3. Para importar de SynthMate: **Importar** en la cabecera.
4. Si no te convence un cambio de sonido: **A · antes** / **B · después** en su tarjeta; para lo
   demás, ⌘Z en Live.
5. Para tocar: activa **Modo directo** (Ajustes) para que la IA no compita con el audio.
6. Guarda tú el set en Live; StudioMate nunca guarda ni cierra proyectos.

## Qué no contiene el paquete

Ni secretos, ni modelos, ni licencias, ni perfiles. El token se crea en cada Mac al instalar. El
script de compilación falla si encuentra en la app el nombre del usuario o su carpeta personal.
