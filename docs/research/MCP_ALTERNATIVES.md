# Alternativas MCP para Ableton

Consulta: 2026-12-27. Revisión de páginas y archivos públicos; **nada instalado ni ejecutado**.
No se ha copiado código. Las fechas del último commit no constaban en las páginas leídas.

| Proyecto | Licencia | Mecanismo | Observaciones de seguridad | Estrellas |
| --- | --- | --- | --- | --- |
| [ahujasid/ableton-mcp](https://github.com/ahujasid/ableton-mcp) | MIT (texto leído) | Remote Script + TCP 9877, JSON | Loopback por defecto, **sin autenticación**; telemetría **activada por defecto** (Supabase); importa audio desde cualquier ruta absoluta; 16 issues, 74 PR abiertos | 3,6k |
| [ideoforms/AbletonOSC](https://github.com/ideoforms/AbletonOSC) | MIT (según GitHub) | Remote Script + OSC/UDP 11000/11001 | Sin autenticación; interfaz de escucha no verificada; endpoint de recarga para desarrollo; beta | 871 |
| [adamjmurray/producer-pal](https://github.com/adamjmurray/producer-pal) | MIT (según GitHub) | Dispositivo Max for Live + REST local | Requiere Max for Live (incompatible con Lite) | 454 |
| [uisato/ableton-mcp-extended](https://github.com/uisato/ableton-mcp-extended) | MIT (según GitHub) | TCP + UDP, derivado del primero | Integra un servicio cloud opcional (ElevenLabs); código no revisado | 302 |
| [bschoepke/ableton-live-mcp](https://github.com/bschoepke/ableton-live-mcp) | MIT (según GitHub) | Puente + Max for Live | Permite **ejecutar Python arbitrario** dentro de Live | 243 |

La revisión de dependencias completa solo se hizo sobre ahujasid (`mcp<2`, `supabase`).

## Desarrollar, reutilizar o bifurcar

| Opción | A favor | En contra |
| --- | --- | --- |
| Desde cero | Cumple permisos, IPC autenticado, sin telemetría; superficie mínima | Más trabajo; redescubrir detalles del LOM |
| Reutilizar AbletonOSC como puente | Cobertura amplia del LOM, ya probado por terceros | UDP sin autenticación, expone mucho más que lo permitido; los permisos se podrían saltar |
| Fork de ableton-mcp | Funcionalidad inmediata | Heredar telemetría, TCP sin auth y un script de ~190 kB que habría que auditar |

**Recomendación:** escribir un Remote Script propio y mínimo (solo las operaciones del contrato),
usando estos proyectos como referencia de comportamiento. Antes de copiar cualquier fragmento:
leer el archivo LICENSE, conservar el aviso de copyright y registrarlo en `SUPPLY_CHAIN.md`.
