# Prueba de viabilidad en Ableton (StudioMateProbe)

Solo lectura: no crea, modifica, reproduce ni guarda nada.

## Antes

Ten guardado tu trabajo y usa un set de prueba. Compila: `corepack pnpm run build`.

## Instalar

```bash
node packages/cli/dist/main.js ableton install            # dry run
node packages/cli/dist/main.js ableton install --confirm
```

Copia 3 archivos (más `.studiomate-manifest.json`, con sus hashes) a `~/Music/Ableton/User Library/Remote Scripts/StudioMateProbe` y crea un token en
`~/Library/Application Support/StudioMate`. No toca la aplicación, ni otros scripts, ni preferencias.

## Activar (manual)

1. Cierra Live y vuelve a abrirlo.
2. **Live → Settings → Link, Tempo & MIDI**.
3. En una fila de **Control Surface** con `None` (deja tu Launchkey como está), elige
   **StudioMateProbe**. Input y Output en `None`. No elijas la fila que ya usa tu controlador.

## Comprobar

```bash
node packages/cli/dist/main.js ableton status
node packages/cli/dist/main.js ableton probe
node packages/cli/dist/main.js call get_studio_state --adapter ableton
node packages/cli/dist/main.js call list_tracks --adapter ableton
node packages/cli/dist/main.js call get_track_details '{"trackId":"<id>"}' --adapter ableton
node packages/cli/dist/main.js call get_clip_notes '{"trackId":"<id>","slotIndex":0}' --adapter ableton
node packages/cli/dist/main.js call browse_library '{"category":"instruments"}' --adapter ableton
```

Ejemplo de contraste:

```bash
node packages/cli/dist/main.js call get_live_set --adapter ableton
```

Contrasta con la pantalla: tempo, compás, nombres y tipos de pista, instrumentos, escenas. Repite
con Play activado y anota si hay cortes. Después cierra y reabre Live y vuelve a consultar.

## Si algo falla

- No aparece en la lista: reinicia Live; comprueba `ableton status`.
- Aparece pero no conecta: mira `lastProbeLoad` en `ableton status` y el `Log.txt` de
  `~/Library/Preferences/Ableton/Live <versión>/` (busca `StudioMateProbe`).

## Desinstalar

Pon la fila en `None`, cierra Live y ejecuta:

```bash
node packages/cli/dist/main.js ableton uninstall --confirm   # lo mueve a backups
node packages/cli/dist/main.js ableton restore --confirm     # si quieres recuperarlo
```

El token, `probe-status.json` y las copias permanecen en `Application Support/StudioMate`. Para
eliminar también todo eso (irreversible):

```bash
node packages/cli/dist/main.js ableton uninstall --confirm --purge
```
