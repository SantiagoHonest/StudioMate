# StudioMate

Asistente local de producción musical para Ableton Live, independiente del proveedor de IA.
Parte del ecosistema Sensorium Lab.

> **Estado:** hay un simulador y un puente de **solo lectura** para Ableton Live. El puente está
> probado contra un Live falso; **todavía no contra Ableton real**
> (ver [prueba de Ableton](docs/testing/ABLETON_PROBE.md)).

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

Por defecto `read-only`. `--edition` solo vale para el simulador; con `ableton` solo `read-only`.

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
```

## Documentación

- [Visión](docs/product/VISION.md) · [Costes](docs/product/COST_MODEL.md)
- [Arquitectura](docs/architecture/ARCHITECTURE.md) · [Local-first](docs/architecture/LOCAL_FIRST.md) · [Contratos](docs/architecture/INTEGRATION_CONTRACTS.md) · [Cloudflare](docs/architecture/CLOUDFLARE_OPTIONS.md)
- [Ableton](docs/research/ABLETON_CAPABILITIES.md) · [Alternativas MCP](docs/research/MCP_ALTERNATIVES.md) · [IA](docs/research/AI_COMPATIBILITY.md)
- [Seguridad](docs/security/SECURITY_MODEL.md) · [Privacidad](docs/security/PRIVACY.md) · [Cadena de suministro](docs/security/SUPPLY_CHAIN.md)
- [Distribución](docs/distribution/DISTRIBUTION_STRATEGY.md) · [Instalación](docs/distribution/INSTALLATION_STRATEGY.md)
- [Prueba de Ableton](docs/testing/ABLETON_PROBE.md) · [Escenarios](docs/testing/ACCEPTANCE_SCENARIOS.md) · [Rendimiento](docs/testing/PERFORMANCE.md)
- [Hoja de ruta](docs/roadmap/ROADMAP.md) · [Estado actual](docs/roadmap/CURRENT_STATUS.md)
