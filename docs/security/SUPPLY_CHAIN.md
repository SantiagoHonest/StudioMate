# Cadena de suministro

Consulta: 2026-12-27.

## Dependencias de producción

| Paquete | Versión | Licencia | Para qué |
| --- | --- | --- | --- |
| `@modelcontextprotocol/server` | 2.6.0 | Apache-2.0 | Protocolo MCP |
| `@modelcontextprotocol/core` | 2.6.0 | Apache-2.0 | Transitiva del SDK |
| `@opentelemetry/api` | 1.9.x | Apache-2.0 | Transitiva del SDK (interfaz inerte) |
| `zod` | 4.6.7 | MIT | Validación |

Desarrollo: TypeScript (Apache-2.0), Vitest, ESLint, typescript-eslint (MIT), Prettier (MIT),
`@types/node`, `@modelcontextprotocol/client`.

### StudioMate Desktop

| Paquete | Versión | Licencia | Para qué |
| --- | --- | --- | --- |
| `vue` | 3.5.48 | MIT | Interfaz |
| `pinia` | 4.1.1 | MIT | Estado de la interfaz |
| `@tauri-apps/api` | 2.13.0 | Apache-2.0/MIT | Llamada a la app nativa |
| Crate `tauri` | 2.13.1 (380 crates en `Cargo.lock`) | Apache-2.0/MIT | App nativa, sin plugins |
| Node.js (binario embebido) | 24.13.1 | MIT y otras (ver su `LICENSE`) | Ejecuta el proceso de confianza |
| Crate `core-foundation` | 0.10.1 (directa desde la fase 04; ya estaba en `Cargo.lock` vía Tauri) | MIT/Apache-2.0 | Llavero de macOS (Security.framework por FFI). Sin crates nuevos |

Desarrollo: `@tauri-apps/cli` 2.13.1, `vite` 8.4.4, `@vitejs/plugin-vue` 6.1.2, `vue-tsc` 3.4.3,
`happy-dom` 21.0.4, `esbuild` 0.28.2 y `postject` 1.0.0-alpha.6 (empaquetado del binario).
`@vue/test-utils` se descartó porque arrastraba 3 avisos moderados (`minimatch`, `glob`).

Rust 1.101.0 estable, instalado con `rustup` oficial solo para el usuario (`~/.rustup`, `~/.cargo`),
perfil mínimo y sin tocar los archivos de inicio de la terminal. Fuera del repositorio.

## Controles

- Versiones exactas y `pnpm-lock.yaml`; instalar con `--frozen-lockfile`.
- `minimumReleaseAge` de 7 días y `strictDepBuilds` (scripts de instalación bloqueados salvo
  aprobación). La primera instalación se hizo con `--ignore-scripts`; no se detectó ningún paquete
  con `preinstall`/`install`/`postinstall`.
- Almacén pnpm dentro del proyecto (`.pnpm-store`), sin instalaciones globales.
- `allowBuilds: esbuild: false`: su script de instalación solo comprueba el binario de la
  plataforma, que ya llega como dependencia opcional.
- Crates de Rust: versiones fijadas en `apps/desktop/src-tauri/Cargo.lock`; sin auditoría
  automática (`cargo audit` no está instalado).
- El MCP se ejecuta desde `dist` local: nada de `npx …@latest`.
- `corepack pnpm audit` (requiere red): detectó `zod` 4.6.5 (GHSA-mrhx-c7xc-m3w5, alta); corregido
  a 4.6.7. Resultado final (también con las dependencias de Desktop): sin vulnerabilidades
  conocidas. Repetir antes de cada entrega.

## Pendiente

SBOM y verificación de procedencia al empaquetar; revisar la licencia propia del proyecto
(hoy `UNLICENSED`) antes de distribuir, e incluir los avisos Apache-2.0/MIT en los binarios.
