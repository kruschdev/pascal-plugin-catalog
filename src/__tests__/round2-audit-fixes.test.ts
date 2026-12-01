import { afterEach, describe, expect, test } from 'bun:test'
import type { AgentContext, SceneNodes } from '@pascal-app/core/agent-operations'
import { z } from 'zod'
import { catalogAgentOperations } from '../agent-operations'
import { catalogAgentTools } from '../agent-tools'
import {
  buildCatalogBom,
  clearRuntimeSkus,
  estimateRecipeBoundsMm,
  findDoorwayClearanceConflict,
  formatCatalogBomCsv,
  getRecipeById,
  getSkuByCode,
  getSkusByPascalId,
  isSafeAssetBaseUrl,
  registerRealWorldSkuOnBridge,
  registerRuntimeSku,
  resolveDefaultMountElevationM,
  resolveSkuBoundsMeters,
  resolveSkuModelUrl,
  searchSkus,
} from '../catalog'
import {
  buildCatalogSkuItemFloorplan,
  CatalogSkuItemNode,
  catalogSkuItemRenderDefinition,
} from '../render'
import { fmtUsd } from '../ui/format'
import { useCatalogUi } from '../ui/store'

const HOUSE_SCENE = {
  level_1: { id: 'level_1', object: 'node', type: 'level', parentId: null, visible: true, name: 'Main', height: 2.8 },
  wall_n: { id: 'wall_n', object: 'node', type: 'wall', parentId: 'level_1', start: [-5, 5], end: [5, 5], height: 2.8 },
  door_tall: {
    id: 'door_tall',
    object: 'node',
    type: 'door',
    parentId: 'wall_n',
    name: 'Tall Entry Door',
    position: [5, 0, 0],
    width: 1.0,
    height: 2.4,
  },
} as unknown as SceneNodes

const CTX = { activeLevelId: 'level_1' } as AgentContext

afterEach(() => {
  clearRuntimeSkus()
})

describe('Round 2 /audit-fix regression suite (@kruschdev/pascal-plugin-catalog)', () => {
  test('B-01 & O-05: Zod tool schemas omit position default and enforce finite/positive numeric bounds', () => {
    const placeTool = catalogAgentTools.tools.find((t) => t.name === 'catalog_place_sku')!
    const placeSchema = z.object(placeTool.input as Record<string, z.ZodTypeAny>)
    const parsedPlace = placeSchema.parse({ sku: 'KCH-43997BK' })
    expect(parsedPlace.position).toBeUndefined()

    const forgeTool = catalogAgentTools.tools.find((t) => t.name === 'catalog_forge_custom_item')!
    const forgeSchema = z.object(forgeTool.input as Record<string, z.ZodTypeAny>)
    expect(forgeSchema.parse({ recipeId: 'outdoor-cedar-pergola' }).position).toBeUndefined()
    expect(() => forgeSchema.parse({ recipeId: 'outdoor-cedar-pergola', customDimensionsMm: [0, 100, 100] })).toThrow()
    expect(() => forgeSchema.parse({ recipeId: 'outdoor-cedar-pergola', rotation: Number.POSITIVE_INFINITY })).toThrow()

    const swapTool = catalogAgentTools.tools.find((t) => t.name === 'catalog_swap_sku')!
    const swapSchema = z.object(swapTool.input as Record<string, z.ZodTypeAny>)
    expect(swapSchema.parse({ nodeId: 'catsku_1', newSku: 'AND-400-TW3050', name: 'Custom Window Name' }).name).toBe(
      'Custom Window Name',
    )
  })

  test('B-02: resolveDefaultMountElevationM handles breaker panels, threshold-grounded garage hardware, and low ceilings without punch-through', () => {
    expect(resolveDefaultMountElevationM('electrical-breaker-panel-200a', 0.8, 2.8)).toBe(1.22)
    expect(resolveDefaultMountElevationM('door-garage-safety-sensors', 0.08, 2.8)).toBe(0)
    expect(resolveDefaultMountElevationM('door-garage-opener', 2.58, 2.8)).toBe(0)
    // 0.9m chandelier on 2.4m ceiling must mount at 1.5m (top = 2.4m <= 2.4m, never 1.85m punching 35cm through ceiling)
    const lowCeilY = resolveDefaultMountElevationM('lighting-chandelier-linear', 0.9, 2.4)
    expect(lowCeilY).toBeCloseTo(1.5, 3)
    expect(lowCeilY + 0.9).toBeLessThanOrEqual(2.401)
    // Thin 2cm flush mount mounts flush at ceilH - 0.02 = 2.78m
    expect(resolveDefaultMountElevationM('lighting-flush-mount', 0.02, 2.8)).toBeCloseTo(2.78, 3)
  })

  test('B-03 & B-12: catalog_swap_sku clears stale custom* fields and honors optional name override', () => {
    const forged = catalogAgentOperations.catalog_forge_custom_item(
      HOUSE_SCENE,
      {
        recipeId: 'outdoor-cedar-pergola',
        name: 'Backyard Pergola',
        customModelUrl: 'http://127.0.0.1:4895/custom/pergola.glb',
        customDimensionsMm: [3600, 2591, 3000],
      },
      CTX,
    )
    const created = forged.changes.create![0]!.node
    const sceneWithCustom = { ...HOUSE_SCENE, [created.id]: created } as unknown as SceneNodes

    const swapped = catalogAgentOperations.catalog_swap_sku(sceneWithCustom, {
      nodeId: created.id,
      newSku: 'AND-400-TW3050',
      name: 'Kitchen Window Override',
    })
    const patch = swapped.changes.update![0]!.data as Record<string, unknown>
    expect(swapped.result.name).toBe('Kitchen Window Override')
    expect(patch.name).toBe('Kitchen Window Override')
    expect(patch.customModelUrl).toBeUndefined()
    expect(patch.customBuildMode).toBeUndefined()
    expect(patch.customRecipeId).toBeUndefined()
    expect(patch.customDimensionsMm).toBeUndefined()
    expect('customBuildMode' in patch).toBe(true)

    const merged = { ...(created as Record<string, unknown>), ...patch }
    const bom = buildCatalogBom({ ...HOUSE_SCENE, [created.id]: merged } as never)
    expect(bom.lines.length).toBe(1)
    expect(bom.lines[0]?.sku).toBe('AND-400-TW3050')
  })

  test('B-04: runtime SKU bridge registration normalizes /skus/ prefix (no /skus/skus/ 404), sanitizes specUrl/dims, and preserves customModelUrl', async () => {
    const mockFetch = (async () =>
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            registered: true,
            updated: false,
            record: {
              sku: 'NAVIEN-NPE-240A2',
              slug: 'sku-navien-npe-240a2',
              manufacturer: 'Navien',
              series: 'NPE-A2',
              retailChannel: 'Ferguson Plumbing Supply',
              retailCategory: 'Water Heaters',
              name: 'Navien NPE-240A2 Condensing Tankless Water Heater',
              recipeId: 'fixture-water-heater',
              trade: 'plumbing',
              csiDivision: '22 34 00',
              nominalCallout: '199k BTU',
              unitOfMeasure: 'ea',
              estUnitPriceUsd: 1850,
              specUrl: 'javascript:alert(1)',
              dimensionsMm: [440, 695, 330],
              glbBytes: 12000,
              triangles: 250,
            },
            modelPath: '/skus/sku-navien-npe-240a2.glb',
            modelUrl: 'http://127.0.0.1:4895/skus/sku-navien-npe-240a2.glb',
            dimensionsMm: [Number.NaN, -10, 0],
            glbBytes: 12000,
            kb: 11.7,
            triangles: 250,
            elapsedMs: 120,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as unknown as typeof fetch

    const reg = await registerRealWorldSkuOnBridge(
      'http://127.0.0.1:4895',
      {
        sku: 'NAVIEN-NPE-240A2',
        manufacturer: 'Navien',
        retailChannel: 'Ferguson Plumbing Supply',
        recipeId: 'fixture-water-heater',
      },
      mockFetch,
    )
    expect(reg.dimensionsMm).toEqual([400, 400, 200])
    const stored = getSkuByCode('NAVIEN-NPE-240A2')!
    expect(stored.specUrl).toBeUndefined()
    expect(resolveSkuModelUrl(stored)).toBe('/assets/skus/sku-navien-npe-240a2.glb')
    expect(resolveSkuModelUrl(stored, { assetBaseUrl: 'http://127.0.0.1:4895/skus/' })).toBe(
      'http://127.0.0.1:4895/skus/sku-navien-npe-240a2.glb',
    )

    // Direct registration with absolute or root-relative customModelUrl preserves it on subsequent lookup
    catalogAgentOperations.catalog_register_real_sku(
      HOUSE_SCENE,
      {
        sku: 'CUSTOM-URL-101',
        manufacturer: 'Viega',
        retailChannel: 'Ferguson Plumbing Supply',
        recipeId: 'plumbing-pex-manifold',
        name: 'Viega Custom Bridge Manifold',
        unitPriceOverrideUsd: 350,
        customModelUrl: 'http://127.0.0.1:4895/custom/viega-101.glb',
        csiDivision: '  22 11 16  ',
        unitOfMeasure: '  ea  ',
      },
      CTX,
    )
    const customRec = getSkuByCode('CUSTOM-URL-101')!
    expect(resolveSkuModelUrl(customRec)).toBe('http://127.0.0.1:4895/custom/viega-101.glb')

    catalogAgentOperations.catalog_register_real_sku(
      HOUSE_SCENE,
      {
        sku: 'CUSTOM-ROOT-REL-102',
        manufacturer: 'Viega',
        retailChannel: 'Ferguson Plumbing Supply',
        recipeId: 'plumbing-pex-manifold',
        name: 'Viega Root-Relative Manifold',
        unitPriceOverrideUsd: 360,
        customModelUrl: '/models/viega-102.glb',
      },
      CTX,
    )
    expect(resolveSkuModelUrl(getSkuByCode('CUSTOM-ROOT-REL-102')!)).toBe('/models/viega-102.glb')
  })

  test('B-05 & B-10: rotated doorway clearance, tall-door head clearance, NaN resilience, and custom mount elevation', () => {
    // Tall door is 2.4m high; fixture at y=2.15m MUST still trigger conflict (unlike old global 2.05m cutoff)
    const tallConflict = findDoorwayClearanceConflict(HOUSE_SCENE as never, 'level_1', 0, 4.4, 0.6, 0.6, 2.15)
    expect(tallConflict?.doorId).toBe('door_tall')
    expect(findDoorwayClearanceConflict(HOUSE_SCENE as never, 'level_1', 0, 4.4, 0.6, 0.6, 2.45)).toBeNull()

    // NaN dimensions must not silently disable collision check
    expect(findDoorwayClearanceConflict(HOUSE_SCENE as never, 'level_1', 0, 4.4, Number.NaN, Number.NaN, 0)).not.toBeNull()

    // Elongated item (2.4m wide x 0.3m deep) at z = 3.6m (1.4m from wall at z=5):
    // Unrotated (0 rad): perp extent is 0.15m -> 0.92 + 0.15 = 1.07m < 1.4m -> CLEAR
    // Rotated (PI/2): perp extent becomes 1.2m -> 0.92 + 1.2 = 2.12m > 1.4m -> CONFLICT
    const unrot = catalogAgentOperations.catalog_place_sku(
      HOUSE_SCENE,
      { sku: 'CLO-GD40-1607', position: [0, 0, 3.6], rotation: 0 },
      CTX,
    )
    expect(unrot.result.doorwayWarning).toBeUndefined()
    const rot90 = catalogAgentOperations.catalog_place_sku(
      HOUSE_SCENE,
      { sku: 'CLO-GD40-1607', position: [0, 0, 3.6], rotation: Math.PI / 2 },
      CTX,
    )
    expect(rot90.result.doorwayWarning).toContain('Tall Entry Door')

    // Custom forged ceiling fixture resolves default mountY instead of y=0
    const customLight = catalogAgentOperations.catalog_register_real_sku(
      HOUSE_SCENE,
      {
        sku: 'HINK-CHAND-99',
        manufacturer: 'Hinkley',
        retailChannel: 'Graybar Electrical Supply',
        recipeId: 'lighting-chandelier-linear',
        name: 'Hinkley Linear Chandelier',
        unitPriceOverrideUsd: 620,
        customDimensionsMm: [1000, 600, 300],
      },
      CTX,
    )
    const nodePos = (customLight.changes.create![0]!.node as unknown as { position: [number, number, number] }).position
    expect(nodePos[1]).toBeCloseTo(2.2, 2)
  })

  test('B-07, B-08, B-11, O-04: URL query/fragment/encoded traversal guards, runtime collision guards, and floorplan safety', () => {
    expect(isSafeAssetBaseUrl('/assets/trap.glb#')).toBe(false)
    expect(isSafeAssetBaseUrl('https://cdn.example.com/skus?token=1')).toBe(false)
    expect(isSafeAssetBaseUrl('/assets/%2e%2e/etc/')).toBe(false)
    expect(isSafeAssetBaseUrl('/assets/%252e%252e/etc/')).toBe(false)
    expect(isSafeAssetBaseUrl('/assets/%5cetc/')).toBe(false)
    expect(isSafeAssetBaseUrl('/assets/%255cetc/')).toBe(false)

    const sample = getSkuByCode('AND-400-TW3050')!
    expect(() => resolveSkuModelUrl({ ...sample, modelPath: '.' })).toThrow()
    expect(() => resolveSkuModelUrl({ ...sample, modelPath: '/.' })).toThrow()
    expect(() => resolveSkuModelUrl({ ...sample, modelPath: '%2e%2e/secret.glb' })).toThrow()

    // Cross-index collision: runtime SKU matching built-in slug must throw
    expect(() =>
      registerRuntimeSku({ ...sample, sku: sample.slug, slug: 'sku-brand-new-1' }),
    ).toThrow(/collides/i)

    // Runtime slug hijacking across two different runtime SKUs must throw
    registerRuntimeSku({ ...sample, sku: 'RT-ALPHA-1', slug: 'sku-rt-shared', modelPath: './sku-rt-shared.glb' })
    expect(() =>
      registerRuntimeSku({ ...sample, sku: 'RT-BETA-2', slug: 'sku-rt-shared', modelPath: './sku-rt-shared.glb' }),
    ).toThrow(/collides/i)

    // searchSkus limit <= 0 returns [] and getSkusByPascalId('') returns []
    expect(searchSkus({ limit: 0 })).toEqual([])
    expect(getSkusByPascalId('')).toEqual([])

    // resolveSkuBoundsMeters resists NaN/Infinity
    const safeBounds = resolveSkuBoundsMeters({ ...sample, dimensionsMm: [Number.NaN, Number.POSITIVE_INFINITY, -10] })
    expect(safeBounds).toEqual([0.02, 0.02, 0.02])

    // buildCatalogSkuItemFloorplan survives missing/malformed position
    const badNode = { ...CatalogSkuItemNode.parse({ sku: 'AND-400-TW3050' }), position: undefined as unknown as [number, number, number] }
    expect(() => buildCatalogSkuItemFloorplan(badNode, {} as never)).not.toThrow()
  })

  test('B-09, B-12, B-14, O-01, O-03, O-05, O-06, O-09, C-03: level validation, configure_source filtering, geometryKey stability, stair bounds, BOM & UI store', () => {
    // B-09: invalid explicit levelId or non-level node must refuse (never silently fall back)
    expect(() =>
      catalogAgentOperations.catalog_place_sku(HOUSE_SCENE, { sku: 'AND-400-TW3050', levelId: 'wall_n' }, CTX),
    ).toThrow(/level/i)
    expect(() =>
      catalogAgentOperations.catalog_place_sku(HOUSE_SCENE, { sku: 'AND-400-TW3050', levelId: 'nonexistent_level' }, CTX),
    ).toThrow(/level/i)

    // O-05: non-integer quantity & out-of-range BOM markup/tax refuse cleanly
    expect(() =>
      catalogAgentOperations.catalog_place_sku(HOUSE_SCENE, { sku: 'AND-400-TW3050', quantity: 1.6 }, CTX),
    ).toThrow(/integer/i)
    expect(() => catalogAgentOperations.catalog_schedule_bom(HOUSE_SCENE, { markupPct: Number.NaN })).toThrow()
    expect(() => catalogAgentOperations.catalog_schedule_bom(HOUSE_SCENE, { salesTaxPct: 50 })).toThrow()
    expect(() => catalogAgentOperations.catalog_search_skus(HOUSE_SCENE, { limit: 0 })).toThrow(/integer/i)
    expect(() => catalogAgentOperations.catalog_search_skus(HOUSE_SCENE, { limit: 1.5 })).toThrow(/integer/i)

    // B-12: catalog_configure_source refuses non-string assetBaseUrl and skips site-built nodes
    expect(() =>
      catalogAgentOperations.catalog_configure_source(HOUSE_SCENE, {
        assetBaseUrl: undefined as unknown as string,
      }),
    ).toThrow()
    const sb = catalogAgentOperations.catalog_forge_custom_item(HOUSE_SCENE, { recipeId: 'outdoor-cedar-pergola' }, CTX)
    const skuPlace = catalogAgentOperations.catalog_place_sku(HOUSE_SCENE, { sku: 'AND-400-TW3050' }, CTX)
    const mixedScene = {
      ...HOUSE_SCENE,
      [sb.result.nodeId]: sb.changes.create![0]!.node,
      [skuPlace.result.nodeId]: skuPlace.changes.create![0]!.node,
    } as unknown as SceneNodes
    const cfg = catalogAgentOperations.catalog_configure_source(mixedScene, {
      assetBaseUrl: 'https://cdn.example.com/skus/',
      applyToExistingNodes: true,
    })
    expect(cfg.result.updatedNodes).toBe(1)

    // O-01: geometryKey omits position/rotation so dragging never rebuilds GLB geometry
    const n1 = CatalogSkuItemNode.parse({ sku: 'AND-400-TW3050', position: [0, 0, 0], rotation: 0 })
    const n2 = CatalogSkuItemNode.parse({ sku: 'AND-400-TW3050', position: [4, 2, -3], rotation: Math.PI / 2 })
    expect(catalogSkuItemRenderDefinition.geometryKey!(n1)).toBe(catalogSkuItemRenderDefinition.geometryKey!(n2))

    // O-03: estimateRecipeBoundsMm computes full stair flight height/run & circular diameters
    const stairRec = getRecipeById('millwork-stair-flight')!
    const stairDims = estimateRecipeBoundsMm(stairRec, { stair_w: 1067, risers: 12, rise_mm: 180, run_mm: 270 })
    expect(stairDims).toEqual([1067, 2160, 2970])
    const fanRec = getRecipeById('lighting-ceiling-fan')!
    const fanDims = estimateRecipeBoundsMm(fanRec, { sweep_d: 1321, drop_h: 381 })
    expect(fanDims).toEqual([1321, 381, 1321])
    const roundWin = getRecipeById('window-round-accent')!
    expect(estimateRecipeBoundsMm(roundWin, { diameter: 914, frame_d: 125 })).toEqual([914, 914, 125])

    // O-06 & B-14: negative quantity skipped, CSV summary rows formula-safe
    const negBom = buildCatalogBom({
      n_neg: { id: 'n_neg', type: 'catalog:sku-item', sku: 'AND-400-TW3050', quantity: -3 },
    })
    expect(negBom.itemCount).toBe(0)
    const craftedCsv = formatCatalogBomCsv({ ...negBom, grandTotalUsd: -10 })
    expect(craftedCsv).toContain("'-10.00")

    // O-09 & C-03: salesTaxPct clamped to 30 & fmtUsd uniform
    useCatalogUi.getState().setSalesTaxPct(150)
    expect(useCatalogUi.getState().salesTaxPct).toBe(30)
    useCatalogUi.getState().setSalesTaxPct(0)
    expect(fmtUsd(1234.5)).toBe('$1,234.50')
  })
})
