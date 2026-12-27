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

## Controles

- Versiones exactas y `pnpm-lock.yaml`; instalar con `--frozen-lockfile`.
- `minimumReleaseAge` de 7 días y `strictDepBuilds` (scripts de instalación bloqueados salvo
  aprobación). La primera instalación se hizo con `--ignore-scripts`; no se detectó ningún paquete
  con `preinstall`/`install`/`postinstall`.
- Almacén pnpm dentro del proyecto (`.pnpm-store`), sin instalaciones globales.
- El MCP se ejecuta desde `dist` local: nada de `npx …@latest`.
- `corepack pnpm audit` (requiere red): detectó `zod` 4.6.5 (GHSA-mrhx-c7xc-m3w5, alta); corregido
  a 4.6.7. Resultado final: sin vulnerabilidades conocidas. Repetir antes de cada entrega.

## Pendiente

SBOM y verificación de procedencia al empaquetar; revisar la licencia propia del proyecto
(hoy `UNLICENSED`) antes de distribuir, e incluir los avisos Apache-2.0/MIT en los binarios.
