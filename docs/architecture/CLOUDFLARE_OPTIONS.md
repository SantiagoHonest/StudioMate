# Opciones Cloudflare (no implementadas)

Consulta: 2026-12-27. No se ha creado ningún recurso ni pedido credenciales.

## Límites del plan gratuito (documentación oficial)

| Servicio | Free | Fuente |
| --- | --- | --- |
| Workers | 100.000 peticiones/día, 10 ms CPU, 128 MB | [limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Pages | 500 builds/mes, 20.000 archivos, 25 MiB/archivo | [limits](https://developers.cloudflare.com/pages/platform/limits/) |
| D1 | 5 M filas leídas y 100 k escritas/día, 5 GB, 10 bases | [pricing](https://developers.cloudflare.com/d1/platform/pricing/) |
| KV | 100 k lecturas y 1 k escrituras/día, 1 GB | [pricing](https://developers.cloudflare.com/kv/platform/pricing/) |
| Durable Objects | Solo SQLite; 100 k peticiones/día, 5 GB | [pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) |
| R2 | 10 GB-mes, 1 M op. A, 10 M op. B; excedente facturado | [pricing](https://developers.cloudflare.com/r2/pricing/) |
| Zero Trust (Access, Tunnel) | 0 $ hasta 50 usuarios | [plans](https://www.cloudflare.com/plans/zero-trust-services/) |

Wrangler es la CLI oficial ([docs](https://developers.cloudflare.com/workers/wrangler/)); su
licencia no se verificó. Si Zero Trust o R2 exigen registrar un medio de pago: **no verificado**.

## Utilidad por necesidad

| Necesidad | Recomendación |
| --- | --- |
| Documentación pública | Workers Static Assets (Cloudflare lo recomienda hoy para sitios nuevos) o Pages Direct Upload, que no exige dar acceso al repositorio |
| Catálogo de plugins y perfiles compartidos | JSON estático en el mismo sitio; D1 solo si hay contribuciones |
| Comprobación voluntaria de actualizaciones | Un `latest.json` estático; sin identificadores |
| Instaladores | Los archivos de Pages/Assets tienen máximo 25 MiB: un binario con Node no cabe. Alternativas: releases en un repositorio público solo de binarios, o R2 (riesgo de coste) |
| MCP remoto opcional | Workers + Agents SDK (`createMcpHandler`, Streamable HTTP) ([docs](https://developers.cloudflare.com/agents/model-context-protocol/)) |
| Autenticación de dispositivos | Access u OAuth en Workers; Durable Objects para el canal saliente |
| Tunnel | **No** hacia Ableton ni hacia el ordenador del usuario |

El núcleo nunca dependerá de que Cloudflare esté disponible. La cuenta de SynthMate y sus recursos
no deben compartirse con StudioMate sin decidirlo expresamente.
