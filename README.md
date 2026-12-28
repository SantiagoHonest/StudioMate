# StudioMate

Asistente local de producción musical para Ableton Live, independiente del proveedor de IA.
Parte del ecosistema Sensorium Lab.

> **Estado:** lectura y escritura controlada (tempo, pista MIDI, clip vacío, cada cambio aprobado
> en StudioMate Desktop) probadas en Ableton Live 12 Lite sobre un set desechable. Quedan pruebas
> de bloqueo y conflictos en Live. Ver
> [estado actual](docs/roadmap/CURRENT_STATUS.md).

## Requisitos

- Node.js ≥ 22.12 y < 25 (probado con 24.13.1 en macOS arm64).
- pnpm 11.29.1 a través de Corepack (no necesita instalación global).

## Instalación y verificación

```bash
corepack pnpm install --frozen-lockfile   # requiere Internet solo la primera vez
corepack pnpm run build
corepack pnpm run verify                  # funciona sin conexión
```

Comandos: `lint`, `typecheck`, `test`, `test:integration`, `test:security`, `build`, `verify`.

## StudioMate Desktop

```bash
corepack pnpm run desktop:dev     # desarrollo (necesita Rust: rustup, solo para tu usuario)
corepack pnpm run desktop:build   # .app y .dmg para este Mac
```

La app compilada queda en `apps/desktop/src-tauri/target/release/bundle/`. Instalación para otra
persona: [guía](docs/distribution/DESKTOP_INSTALL.md). Autorización de cambios:
[cómo funciona](docs/security/AUTHORIZATION.md). Qué hace cada operación y dónde está probada:
[matriz de capacidades](docs/roadmap/CAPABILITY_MATRIX.md). Diseño: [rediseño](docs/design/REDESIGN.md).

Vista previa de la interfaz sin Live ni Tauri (solo en desarrollo):
`cd apps/desktop && node_modules/.bin/vite` y abre `http://127.0.0.1:1420/?preview=plan` (estados:
`first-open`, `disconnected`, `connected`, `conversation`, `pending`, `plan`, `approved`,
`conflict`, `settings`, `permissions`, `compact`). La compilación de producción no la incluye.

## Elegir adaptador

Es obligatorio y no hay respaldo automático: `--adapter simulator` (datos inventados,
`"simulated": true`) o `--adapter ableton` (Live real, solo lectura).

## Probar sin IA (CLI)

```bash
node packages/cli/dist/main.js doctor
node packages/cli/dist/main.js call get_studio_state --adapter simulator
node packages/cli/dist/main.js run examples/workflow.example.json --adapter simulator --mode creative
node packages/cli/dist/main.js ableton install          # dry run, no escribe nada
```

## Probar el MCP

`node <REPO>/packages/mcp-server/dist/main.js --adapter simulator|ableton [--mode read-only|assisted|creative] [--edition lite|…]`

Por defecto `read-only`. `--edition` solo vale para el simulador; con `ableton` solo `read-only`:
los cambios en Live real se aprueban en StudioMate Desktop.

**Claude Code:** copia [examples/claude-code.mcp.json](examples/claude-code.mcp.json) como
`.mcp.json` en la raíz (alcance de proyecto), abre una sesión nueva, aprueba los servidores y
comprueba con `/mcp`. Alternativa: `claude mcp add studiomate-sim -- node "<REPO>/packages/mcp-server/dist/main.js" --adapter simulator`.

**Claude Desktop** (`claude_desktop_config.json`, añadir dentro de `mcpServers` sin borrar otros):

```json
{
  "mcpServers": {
    "studiomate": {
      "command": "node",
      "args": ["<REPO>/packages/mcp-server/dist/main.js", "--adapter", "simulator"]
    }
  }
}
```

**Codex** (`~/.codex/config.toml`):

```toml
[mcp_servers.studiomate]
command = "node"
args = ["<REPO>/packages/mcp-server/dist/main.js", "--adapter", "simulator"]
```

**Ollama** con [ollmcp](https://github.com/jonigl/mcp-client-for-ollama) (se instala aparte):
`ollmcp --servers-json <REPO>/examples/claude-code.mcp.json --model qwen3.5:9b` (sin probar; las
rutas relativas exigen ejecutarlo desde `<REPO>`). Ver [compatibilidad](docs/research/AI_COMPATIBILITY.md).

## Estructura

```
packages/contracts   Tipos, esquemas y contrato del adaptador
packages/core        Permisos, ejecución, idempotencia, límites, registro
packages/simulator   Adaptador simulado de Ableton
packages/ableton     Adaptador real, Remote Script e instalador
packages/mcp-server  Servidor MCP (stdio)
packages/cli         Operaciones deterministas sin IA
packages/desktop-host Proceso de confianza de StudioMate Desktop
apps/desktop         Interfaz (Vue 3 + Pinia) y app nativa (Tauri)
scripts/             Compilación de la app y de su binario
```

## Documentación

- [Visión](docs/product/VISION.md) · [Costes](docs/product/COST_MODEL.md)
- [Arquitectura](docs/architecture/ARCHITECTURE.md) · [Local-first](docs/architecture/LOCAL_FIRST.md) · [Contratos](docs/architecture/INTEGRATION_CONTRACTS.md) · [Cloudflare](docs/architecture/CLOUDFLARE_OPTIONS.md)
- [Ableton](docs/research/ABLETON_CAPABILITIES.md) · [Alternativas MCP](docs/research/MCP_ALTERNATIVES.md) · [IA](docs/research/AI_COMPATIBILITY.md)
- [Seguridad](docs/security/SECURITY_MODEL.md) · [Autorización](docs/security/AUTHORIZATION.md) · [Privacidad](docs/security/PRIVACY.md) · [Cadena de suministro](docs/security/SUPPLY_CHAIN.md)
- [Distribución](docs/distribution/DISTRIBUTION_STRATEGY.md) · [Instalar Desktop](docs/distribution/DESKTOP_INSTALL.md) · [Instalación](docs/distribution/INSTALLATION_STRATEGY.md)
- [Prueba de Ableton](docs/testing/ABLETON_PROBE.md) · [Escenarios](docs/testing/ACCEPTANCE_SCENARIOS.md) · [Rendimiento](docs/testing/PERFORMANCE.md) · [Validación de escritura](docs/testing/WRITE_VALIDATION.md)
- [Hoja de ruta](docs/roadmap/ROADMAP.md) · [Estado actual](docs/roadmap/CURRENT_STATUS.md)
