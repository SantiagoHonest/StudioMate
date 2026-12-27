# Estrategia de distribución (futura, no implementada)

Consulta: 2026-12-27. Objetivo: entregar StudioMate sin dar acceso al repositorio privado.

## Formatos a evaluar

1. **`.mcpb`** para Claude Desktop: zip con servidor y `manifest.json`, instalación con doble clic
   ([docs](https://claude.com/docs/connectors/building/mcpb)). Primera opción por esfuerzo.
2. **Binario autónomo** (Node SEA o similar) para cualquier cliente: por evaluar.
3. **App de escritorio** con instalador, perfiles y confirmaciones: fase posterior.

## Canales

Descarga directa desde un sitio estático o releases de un repositorio público **solo de
binarios**. Los artefactos grandes no caben en Pages (25 MiB/archivo).

## Integridad y actualizaciones

SHA-256 publicado y, además, firma verificable (un hash en la misma página no basta).
Actualizaciones solo voluntarias, mediante un archivo de versión estático sin identificadores.

## Firma y notarización

- **macOS:** distribuir fuera de la App Store sin fricción requiere Developer ID y notarización,
  con Apple Developer Program (99 USD/año,
  [Apple](https://developer.apple.com/programs/whats-included/)). Sin ello Gatekeeper bloquea y el
  usuario tendría que autorizar manualmente; no se le pedirá desactivar protecciones.
- **Windows:** sin firma aparecen avisos de SmartScreen. Azure Artifact Signing solo admite
  particulares de EE. UU. y Canadá
  ([FAQ](https://learn.microsoft.com/en-us/azure/artifact-signing/faq)); SignPath es gratis solo
  para open source ([términos](https://signpath.org/terms)). Decisión pendiente.

No se redistribuirán plugins, modelos, samples ni recursos de terceros sin licencia compatible.
