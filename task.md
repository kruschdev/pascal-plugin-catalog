# Audit Fix Tasks — @kruschdev/pascal-plugin-catalog

## 🔴 Bugs (must fix)
- [x] `BUG-02` — Isolate Three.js cloned geometries/materials from cache, guard stale async hydration (`proxyGroup.parent === root`), dispose GPU resources on `clearCatalogGlbCache()`, and add bounded LRU cache cap (`64`) — `src/nodes/sku-item.ts`
- [x] `BUG-03` — Validate `assetBaseUrl`, `assetBaseUrlOverride`, and `modelPath` with shared `isSafeAssetBaseUrl` / `sanitizeAssetBaseUrl` (reject `javascript:`, `data:`, `file:`, `//`, `..`) — `src/catalog/search.ts`, `src/nodes/sku-item.ts`, `src/agent-operations.ts`
- [x] `BUG-04` — Block CSV formula injection with leading whitespace, `\n`, or `|` in `csvCell` — `src/catalog/bom.ts`
- [x] `BUG-05` — Always include `current` SKU at index 0 in `getSwapCandidates` so Inspector `<select>` never drops active SKU — `src/catalog/search.ts`
- [x] `BUG-06` — Validate finite bounds (`quantity`, `unitPriceOverrideUsd`, `position`, `rotation`) in `catalog_place_sku` and `catalog_swap_sku` — `src/agent-operations.ts`

## 🟠 Optimizations (should fix)
- [x] `OPT-01` — Defer `URL.revokeObjectURL(url)` with `setTimeout(..., 1000)` in CSV export — `src/ui/schedule-view.tsx`
- [x] `OPT-02` — Use placed `catalog:sku-item` node count for placement grid offset, disable/show hint when no level exists, add empty-search state, and guard `setAssetBaseUrl` resolver updates with `isSafeAssetBaseUrl` — `src/ui/catalog-panel.tsx`, `src/ui/store.ts`
- [x] `OPT-03` — Clear stale `unitPriceOverrideUsd` on `catalog_swap_sku` unless a new finite override is explicitly provided — `src/agent-operations.ts`
- [x] `OPT-04` — Short-circuit empty `skuCode` into `unknownNodeIds` before calling `getSkuByCode` — `src/catalog/bom.ts`

## 🟡 Consistency (nice to fix)
- [x] `CON-01` — Register `catalog_configure_source` in `catalogChatExtension.cards` and render `assetBaseUrl` / `updatedNodes` in `CatalogChatCard` — `src/index.ts`, `src/ui/chat-card.tsx`
- [x] `CON-03` — Apply consistent trimming and URL scheme validation to both `assetBaseUrl` and `forgeBridgeUrl` in `configureCatalogAssetResolver` — `src/nodes/sku-item.ts`
