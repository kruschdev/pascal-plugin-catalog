# Pascal Plugin Catalog (`AGENTS.md`)

> Standalone MIT Real-World Manufacturer & Home Depot 3D B-Rep SKU Catalog Plugin for Pascal Editor (`@kruschdev/pascal-plugin-catalog`, `pluginId: krusch:catalog`).

## Hazards and Non-Negotiable Invariants

1. **Zero Binary Bloat in npm**: Ship only the lightweight typed manifests (`src/catalog/sku-manifest.ts` + `src/catalog/recipes-manifest.ts`, `678+` SKUs & `101` CAD recipes) synced from `../solidcraft-glb-forge` via `bun run sync:manifest`. Never commit `.glb` binaries or `dist/` into git.
2. **Entry Boundary Gates (`bun run check:render`)**:
   - `./render` (`src/render.ts`) MUST remain 100% free of `@pascal-app/editor` and `next` imports.
   - `./agent-tools` (`src/agent-tools.ts`) MUST remain pure Zod-only (`E-016` contract purity).
   - `./agent-operations` (`src/agent-operations.ts`) MUST remain headless-pure (zero React, Three.js, viewer, or editor imports).
   - `./catalog` (`src/catalog/index.ts`) MUST remain pure framework-free TypeScript (zero React, Three.js, or `@pascal-app/*` imports).
3. **Three.js GPU Cache Isolation & Async Hydration Safety**: Always hydrate cached `.glb` templates through `cloneIsolatedTemplate()` so host Viewer disposal never corrupts `glbTemplateCache`. Keep `glbTemplateCache` bounded (`MAX_GLB_CACHE = 64`), ref-count/defer disposal on `clearCatalogGlbCache()` & LRU eviction so in-flight readers never clone disposed buffers, and guard async hydration with `isAttachedToActiveHierarchy(container, root) && proxyGroup.parent === container` (`root -> container -> (sku-proxy-envelope | sku-brep:*)`).
4. **Asset URL Scheme & Path-Traversal Safety**: Validate every `assetBaseUrl`, `assetBaseUrlOverride`, and `forgeBridgeUrl` through `isSafeAssetBaseUrl()` / `isSafeHttpUrl()` / `sanitizeAssetBaseUrl()` (`src/catalog/search.ts`). Block `javascript:`, `data:`, `file:`, protocol-relative `//`, query/fragment `?`/`#`, backslashes, control characters, and raw or percent-encoded `..` segments.
5. **CSV Formula Safety & Swap Integrity**: Pass all user-editable strings and summary rows through `csvCell()` (`/^[\s]*[=+\-@\t\r\n|]/`) before RFC-4180 quoting. Always pin `current` at index 0 in `getSwapCandidates()`, validate finite bounds on agent operations, and clear stale `unitPriceOverrideUsd` + `custom*` fields on SKU swaps unless explicitly provided.
6. **Plugin Store Isolation**: Keep all plugin UI state inside `src/ui/store.ts`; never mutate Pascal's `useScene`, `useEditor`, or `useViewer` store definitions.

## Quick Start

```bash
bun install
bun run sync:manifest  # Sync verified 678-SKU & 101-recipe manifests from ../solidcraft-glb-forge
bun run check          # tsc --noEmit + bun test src + 4/4 entry boundary gates + production dist/ build
```
