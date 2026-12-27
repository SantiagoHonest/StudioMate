# Capacidades de Ableton

Fecha de consulta: 2026-12-27.

## Hechos verificados (fuente primaria)

- Límites de Live 12 ([Ableton](https://www.ableton.com/en/upgrade-live/)):

| | Lite | Intro | Standard | Suite |
| --- | --- | --- | --- | --- |
| Pistas audio + MIDI | 8 | 16 | sin límite | sin límite |
| Escenas | 16 | 16 | sin límite | sin límite |
| Envíos/retornos | 2 | 2 | 12 | 12 |

- Live 13 se anuncia para principios de 2027 en Intro, Standard y Suite; no menciona Lite
  ([Ableton](https://www.ableton.com/en/live/)).
- Extensions SDK: beta pública, **solo Live 12 Suite** ≥ 12.4.5
  ([Ableton](https://www.ableton.com/en/blog/introducing-extensions-sdk/)).
- LOM: `Song.create_midi_track(index)` (-1 añade al final), `tempo` 20–999, `is_playing`
  ([Song](https://docs.cycling74.com/apiref/lom/song/)). `ClipSlot.create_clip(length)` solo en
  huecos vacíos de pistas MIDI, longitud > 0
  ([ClipSlot](https://docs.cycling74.com/apiref/lom/clipslot/)).

## Observado en este equipo (solo lectura)

- Instalado Live 12 Lite; el bundle reporta 12.4.17.
- El Python integrado es 3.11 (cabecera de bytecode `a70d` y cadena `3.11.6` en el binario).
- Incluye los Remote Scripts `Launchkey_Mini_MK3` y `_Framework`.
- El bundle no contiene la carpeta de scripts de terceros: van en la User Library.

- Binario universal (x86_64 y arm64). Contiene referencias a `AF_UNIX` (indicio, no prueba).
- User Library según `Library.cfg`: `~/Music/Ableton/User Library`; aún sin `Remote Scripts`.
- Las preferencias existentes son de 12.4.16 y la app instalada es 12.4.17.
- Control Surface activo: `Launchkey_Mini_MK3` (ranura 1).

## Fuente secundaria (no se pudo abrir la original)

- Los Remote Scripts de terceros se instalan en `User Library/Remote Scripts/<Nombre>/__init__.py`
  y requieren Python 3 desde Live 11. El
  [artículo oficial](https://help.ableton.com/hc/en-us/articles/209072009-Installing-third-party-remote-scripts)
  devolvió 403; el dato procede del extracto del buscador.

## Límites del modelo

- El LOM está documentado para Max for Live; usarlo desde Remote Scripts Python es práctica común
  pero **sin API pública soportada**: puede cambiar entre versiones.
- El Python de Live no permite contar con paquetes de terceros ni conviene crear hilos que
  bloqueen; el script debe ser mínimo y solo de biblioteca estándar.

## Confirmado en Live 12.4.17 Lite (2026-12-27)

- Carga Remote Scripts de terceros desde la User Library.
- Python 3.11.6; `AF_UNIX`, `hmac`, `json`, `uuid` funcionan.
- `get_variant()` devuelve `Lite`; `_live_ptr` disponible.
- Se leen pistas, escenas, retornos, máster, dispositivos de retornos y sus parámetros
  (valores internos, no el texto que muestra Live).
- El navegador expone todas las categorías consultadas; `plugins` devolvió 0 elementos.

## Audio durante la reproducción

Con un set pequeño no se oyeron cortes ni hubo aumento medible de CPU
([rendimiento](../testing/PERFORMANCE.md)). Sin comprobar en sets grandes.

## Hipótesis por comprobar en hardware

Para la fase de escritura:

5. Cómo falla la API al superar 8 pistas en Lite.
6. Si cada cambio queda como un paso de deshacer.

## No disponible o no implementado

- Ruta y nombre del proyecto: no se leen (privacidad y sin API verificada); hay un `sessionId` por
  carga del script.
- Automatizaciones y Arrangement: fuera de esta fase.
