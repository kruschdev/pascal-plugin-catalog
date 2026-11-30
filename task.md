# Audit Fix Tasks — @kruschdev/pascal-plugin-catalog (Round 2)

## 🔴 Bugs (must fix)
- [x] `B-01` — Change `position` in `agent-tools.ts` from `Vec3.default([0, 0, 0])` to `Vec3.optional()` so `resolveDefaultMountElevationM()` is reachable via AI Chat & MCP — `src/agent-tools.ts:60,139,167`
- [x] `B-02` — Fix `resolveDefaultMountElevationM` to match `electrical-breaker-panel-200a`, add `door-garage-safety-sensors` (`0.152 m`), and enforce `mountY + h <= ceilH` on low ceilings — `src/catalog/search.ts:337-355`
- [x] `B-03` — Clear all stale `custom*` fields (`customModelUrl`, `customDimensionsMm`, `customRecipeId`, `customTrade`, `customParams`, `customManufacturer`, `customRetailChannel`, `customCsiDivision`, `customUnitOfMeasure`, `customSpecUrl`, `customBuildMode`) in `catalog_swap_sku` — `src/agent-operations.ts:513-545`
- [x] `B-04` — Fix runtime SKU GLB `modelPath` double `/skus/skus/` resolution, sanitize bridge response (`modelPath`, `specUrl`, finite positive `dimensionsMm`), and preserve safe `customModelUrl` on `catalog_register_real_sku` — `src/catalog/forge-client.ts:283-298`, `src/agent-operations.ts:708-728`, `src/catalog/search.ts:287-300`
- [x] `B-05` — Apply item `rotation` to doorway clearance checks, run default mount elevation + doorway checks in `executeForgeCustomItem`, and pass derived `boundsMeters` into `computePlacementCoords` for custom/site-built placements — `src/agent-operations.ts:166-176,391-406`, `src/ui/catalog-panel.tsx:234-249,450,527`
- [x] `B-06` — Eliminate use-after-dispose race on in-flight GLB cache clear/eviction, check promise identity before `.catch` deletion, and dispose detached proxy GPU resources in `.catch` — `src/nodes/sku-item.ts:208-212,226-234,250-253,414-435`
- [x] `B-07` — Block `?`/`#` query/fragment injection, percent-encoded traversal (`%2e%2e`, `%5c`), and `.`/`..` path segments in `isSafeAssetBaseUrl` & `resolveSkuModelUrl` — `src/catalog/search.ts:238-300`
- [x] `B-08` — Prevent cross-index built-in shadowing, runtime slug hijacking, and untrimmed `prev.slug` leaks in `registerRuntimeSku` — `src/catalog/search.ts:41-58,86-99`
- [x] `B-09` — Require `type === 'level'` in `resolveLevelId` and refuse invalid explicit `levelId` instead of falling back to another floor — `src/agent-operations.ts:41-48`
- [x] `B-10` — Harden `findDoorwayClearanceConflict` against `NaN`/negative extents, tall doors (`n.height`), `NaN` wall coords, and empty `n.position` — `src/catalog/search.ts:417-452`
- [x] `B-11` — Guard `resolveSkuBoundsMeters` against non-finite `dimensionsMm` and guard `Array.isArray(node.position)` in `buildCatalogSkuItemFloorplan` — `src/catalog/search.ts:223-230`, `src/nodes/sku-item.ts:452-453`
- [x] `B-12` — Guard `catalog_configure_source` against non-string `assetBaseUrl` and skip `site-built`/`customModelUrl` nodes; add advertised optional `name` override to `catalog_swap_sku` schema and handler — `src/agent-operations.ts:486-516,596-616`, `src/agent-tools.ts:74-83`
- [x] `B-13` — Use adaptive float step on parameter range sliders so fractional mm parameters stay editable — `src/ui/catalog-panel.tsx:962-977,1104-1119`
- [x] `B-14` — Fix duplicate React row keys in `CatalogScheduleView` and wrap BOM CSV summary rows in `csvCell()` — `src/ui/schedule-view.tsx:123-124`, `src/catalog/bom.ts:338-345`
- [x] `B-15` — Validate finite positive `dimensionsMm`, non-negative `estUnitPriceUsd`, safe `modelPath`/`specUrl`, and merge `fallbackParams` with partial `v0.params` in `sync-sku-manifest.ts` — `scripts/sync-sku-manifest.ts:42-67,87-102`

## 🟠 Optimizations / Edge Cases (should fix)
- [x] `O-01` — Remove `pos`/`rotation` from `geometryKey` (handled externally by Pascal `GeometrySystem`) and normalize `customModelUrl` whitespace in `geometryKey` — `src/nodes/sku-item.ts:510-527`
- [x] `O-02` — Broaden `cloneIsolatedTemplate` beyond `isMesh` with per-clone material/texture memoization, cap `isAttachedToActiveHierarchy` depth (`< 256`), and return `'invalid://blocked'` from `setURLModifier` — `src/nodes/sku-item.ts:86-90,124-168`
- [x] `O-03` — Fix `estimateRecipeBoundsMm` for `millwork-stair-flight`, `diameter`, and circular `*_d` fixtures; fail fast on `site-built` recipes and validate `params ?? {}` in bridge client — `src/catalog/forge-client.ts:112-126,208-212,258-262`
- [x] `O-04` — Mark `SceneNodeLikeMinimal` tuples `readonly`, fix `searchSkus` `limit <= 0` & precompute search haystacks (`WeakMap`), guard `getSkusByPascalId('')` & freeze buckets, deep-freeze `dimensionsMm` in `registerRuntimeSku`, and use per-axis footprint projection in `findDoorwayClearanceConflict` — `src/catalog/search.ts`
- [x] `O-05` — Add finite/range checks in `catalog_schedule_bom`, enforce `Number.isInteger` on `quantity`, add `.finite()`/`.positive()` in `agent-tools.ts`, check `getSkuByCode` for SKU collisions, and trim trailing `-` on generated `SITEBUILT-` SKUs — `src/agent-operations.ts`, `src/agent-tools.ts`
- [x] `O-06` — Skip negative `node.quantity <= 0` in `buildCatalogBom`, validate finite positive `customDimensionsMm`, `.trim()` bucket keys, and round accumulated `quantity`/`itemCount` — `src/catalog/bom.ts`
- [x] `O-07` — Fix single-axis auto-grid search, scope placement count to `levelId`, make `initialSiteRecipe` lazy inside `useState`, and remove unused `mergedRegParams` — `src/ui/catalog-panel.tsx`
- [x] `O-08` — Guard `handleProbeBridge` on tab switch/concurrency, clear stale `forgeStatus` on clean `handlePlace`, surface `doorwayWarning` on custom/site-built placement, show error on missing `levelId`, reset `regRecipeId`/`regParams` on empty trade filter, disable buttons on `!selectedRegRecipe`/`!bridgeUrlValid`, and highlight invalid `regSpecUrl` — `src/ui/catalog-panel.tsx`
- [x] `O-09` — Clamp `salesTaxPct` to `[0, 30]` in `useCatalogUi`, use atomic Zustand selectors in `CatalogScheduleView`, and mount/remove temporary CSV download `<a>` — `src/ui/schedule-view.tsx`, `src/ui/store.ts`
- [x] `O-10` — Wrap `handleSwap` in `try/catch`, honor `unitPriceOverrideUsd` in Inspector for catalog SKUs, and add `TRADE_COLORS` fallback — `src/ui/inspector-card.tsx`

## 🟡 Consistency (nice to fix)
- [x] `C-01` — Update stale catalog counts (`606+`/`108`/`90`-`92`/`74`) to `678` SKUs / `115` brands / `101` recipes (`85` manufactured + `16` site-built) or dynamic counts — multiple files + `AGENTS.md`
- [x] `C-02` — Sync `AGENTS.md` Invariant #3 and JSDoc in `sku-item.ts` to document `root -> container -> (sku-proxy-envelope | sku-brep:*)` — `AGENTS.md`, `src/nodes/sku-item.ts`
- [x] `C-03` — Extract shared `fmtUsd()` and apply consistently across `schedule-view.tsx`, `inspector-card.tsx`, `chat-card.tsx`, and `catalog-panel.tsx` — `src/ui/`
- [x] `C-04` — Trim `csiDivision` and `unitOfMeasure` once in `catalog_register_real_sku` before passing to `executeForgeCustomItem` & `registerRuntimeSku` — `src/agent-operations.ts`
- [x] `C-05` — Remove redundant unguarded `setIsForging(false)` in `catch` blocks, add disabled `opacity` on `Proxy` buttons, clear `forgeError` on `+ Real SKU` recipe change, and show `(min-max)` on `+ Real SKU` sliders — `src/ui/catalog-panel.tsx`
