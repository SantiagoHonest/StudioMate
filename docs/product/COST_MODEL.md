# Modelo de costes

Fecha de consulta: 2026-12-27. Los precios cambian: revisar antes de decidir.

## Costes obligatorios

**0 € de infraestructura recurrente.** El núcleo, el simulador, el MCP y la CLI no usan ningún
servicio externo. Requisitos del usuario (no de StudioMate): un ordenador, Node.js (en esta fase)
y, a partir de la fase 03, Ableton Live (Lite suele venir incluido con hardware).

## Costes opcionales

| Concepto | Coste | Alternativa sin coste |
| --- | --- | --- |
| Suscripción a Claude u OpenAI | Según el proveedor | Ollama local, o CLI sin IA |
| Edición superior de Ableton | Pago único | Live Lite (8 pistas, 16 escenas) |
| Dominio propio | Anual | Subdominio `*.pages.dev` |

## Posibles costes futuros (solo distribución)

| Concepto | Coste | Fuente | Alternativa |
| --- | --- | --- | --- |
| Apple Developer Program (firma y notarización) | 99 USD/año | [Apple](https://developer.apple.com/programs/whats-included/) | Distribuir sin notarizar (mala experiencia) |
| Azure Artifact Signing (Windows) | ~9,99 USD/mes (fuente secundaria; la página oficial no mostró importe) | [FAQ](https://learn.microsoft.com/en-us/azure/artifact-signing/faq) | No disponible para particulares fuera de EE. UU. y Canadá |
| SignPath Foundation (Windows) | 0 € solo para proyectos open source | [Condiciones](https://signpath.org/terms) | Incompatible mientras el repositorio sea privado |
| Certificado OV comercial | Anual, variable (no verificado) | — | Publicar en winget o sin firma (avisos de SmartScreen) |

## Límites de planes gratuitos (Cloudflare, opcional)

Ver [opciones Cloudflare](../architecture/CLOUDFLARE_OPTIONS.md). En el plan Free, superar los
límites produce errores, no cargos (Workers, D1, KV). R2 es de pago por uso con franquicia gratuita
y **puede generar cargos**: evitarlo por defecto.

## Dependencias comerciales evitadas

AWS, GCP, Azure (salvo firma opcional), Vercel, Supabase, Firebase, bases de datos gestionadas,
autenticación SaaS, telemetría comercial y APIs de IA obligatorias.
