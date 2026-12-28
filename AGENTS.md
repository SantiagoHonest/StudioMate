# Guía para agentes

Lee antes: `docs/architecture/ARCHITECTURE.md`, `docs/security/SECURITY_MODEL.md` y
`docs/roadmap/CURRENT_STATUS.md`.

## Reglas del proyecto

- Proyecto personal. No usar credenciales, organizaciones ni infraestructura corporativa.
- **Git lo gestiona el propietario** (decisión permanente desde 2026-12-27): no hacer commits ni
  push, no cambiar de rama, no tocar remotos ni configuración de Git. La identidad Git pendiente no
  bloquea el desarrollo local. No tocar configuración global de npm o pnpm.
- No instalar ni modificar nada de Ableton, ni configuraciones de clientes de IA, sin autorización.
- `writer.py` y `changes.py` solo se instalan con `--with-writes` (o «Instalar con cambios» en la
  app) y autorización expresa, sobre un set desechable. **Actualizar el script instalado también
  requiere autorización.** Los mutadores admitidos son una lista cerrada en `changes.py` (hay test):
  nada de borrar, `remove_notes`, deshacer, rehacer ni plugins externos. Los cambios en Live solo
  llegan desde StudioMate Desktop emparejado; CLI y MCP leen y, en modo `desktop`, solo proponen.
- No modificar otros repositorios (SynthMate, MusicLens) ni instalar nada en Ableton sin permiso.
- Sin infraestructura cloud ni workflows activos en `.github/workflows`.
- Nunca: ejecución de código o shell desde el MCP, acceso arbitrario a archivos, puertos públicos,
  telemetría, descarga de dependencias en ejecución.
- `stdout` del servidor MCP es solo protocolo; los logs van a `stderr`.
- Toda respuesta simulada debe seguir marcada como simulada.

## Cómo trabajar

- TypeScript estricto; código, identificadores y comentarios en inglés; documentación en español.
- Una operación nueva se define en `contracts/src/operations.ts` (esquema + efecto) y se
  implementa en `core/src/handlers.ts`. El MCP y la CLI la heredan.
- Permisos y límites viven en el núcleo, nunca solo en descripciones o prompts.
- Antes de terminar: `corepack pnpm run verify`.
