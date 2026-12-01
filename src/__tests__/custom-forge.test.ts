import { describe, expect, test } from 'bun:test'
import type { AgentContext, SceneNodes } from '@pascal-app/core/agent-operations'
import { Box3 } from 'three'
import { catalogAgentOperations } from '../agent-operations'
import {
  BUILTIN_RECIPE_ITEMS,
  buildCatalogBom,
  CATALOG_TRADES,
  checkForgeBridgeHealth,
  clearRuntimeSkus,
  computeSiteBuiltMaterials,
  forgeCustomItemOnBridge,
  formatCatalogBomCsv,
  getRecipeById,
  getSkuByCode,
  registerRealWorldSkuOnBridge,
  SITE_BUILT_RECIPE_IDS,
  searchRecipes,
  searchSkus,
  validateCustomRecipeParams,
} from '../catalog'
import {
  buildCatalogSkuItemFloorplan,
  buildCatalogSkuItemGeometry,
  CatalogSkuItemNode,
} from '../render'

const SCENE: SceneNodes = {
  level_1: { id: 'level_1', object: 'node', type: 'level', parentId: null, visible: true, name: 'Main' },
} as unknown as SceneNodes
const CTX = { activeLevelId: 'level_1' } as AgentContext

describe('Real-World Multi-Supplier SKU Grounding & Site-Built Material Takeoffs', () => {
  test('ships all 118 parametric CAD recipes split cleanly into 102 manufactured and 16 site-built', () => {
    expect(BUILTIN_RECIPE_ITEMS.length).toBe(118)
    const trades = new Set(BUILTIN_RECIPE_ITEMS.map((r) => r.trade))
    for (const t of CATALOG_TRADES) {
      expect(trades.has(t)).toBe(true)
    }

    const manufactured = searchRecipes({ buildMode: 'manufactured', limit: 200 })
    const siteBuilt = searchRecipes({ buildMode: 'site-built', limit: 200 })
    expect(manufactured.length).toBe(102)
    expect(siteBuilt.length).toBe(16)
    expect(SITE_BUILT_RECIPE_IDS.size).toBe(16)

    expect(searchRecipes({ trade: 'fenestration' }).length).toBe(26)
    expect(searchRecipes({ query: 'pergola' }).some((r) => r.id === 'outdoor-cedar-pergola')).toBe(true)
  })

  test('validates custom recipe parameters against min/max/integer/finite bounds', () => {
    const win = getRecipeById('window-double-hung')!
    const ok = validateCustomRecipeParams(win, { win_w: 1100, win_h: 1650 })
    expect(ok.ok).toBe(true)
    if (ok.ok) {
      expect(ok.params.win_w).toBe(1100)
      expect(ok.params.win_h).toBe(1650)
      expect(ok.params.jamb_d).toBe(win.defaultParams.jamb_d)
    }

    expect(validateCustomRecipeParams(win, { win_w: 50000 }).ok).toBe(false)
    expect(validateCustomRecipeParams(win, { unknown_param: 10 }).ok).toBe(false)
    expect(validateCustomRecipeParams(win, { win_w: Number.NaN }).ok).toBe(false)
  })

  test('every one of the 16 site-built recipes computes non-empty purchasable raw materials', () => {
    for (const recipeId of SITE_BUILT_RECIPE_IDS) {
      const recipe = getRecipeById(recipeId)
      expect(recipe).toBeDefined()
      const takeoff = computeSiteBuiltMaterials(recipeId, recipe!.defaultParams, 1)
      expect(takeoff).not.toBeNull()
      expect(takeoff!.lines.length).toBeGreaterThanOrEqual(1)
      expect(takeoff!.totalMaterialUsd).toBeGreaterThan(0)
      for (const line of takeoff!.lines) {
        expect(line.sku.length).toBeGreaterThan(2)
        expect(line.quantity).toBeGreaterThan(0)
        expect(line.unitPriceUsd).toBeGreaterThan(0)
      }
    }
    // Manufactured recipes must not generate site-built raw material explosions
    const nonSiteBuilt = computeSiteBuiltMaterials('window-double-hung', {}, 1)
    expect(nonSiteBuilt.lines.length).toBe(0)
    expect(nonSiteBuilt.totalMaterialUsd).toBe(0)
  })

  test('refuses ungrounded manufactured items and allows real supply-house SKUs via catalog_register_real_sku', () => {
    const listed = catalogAgentOperations.catalog_list_recipes(SCENE, {
      trade: 'outdoor',
      buildMode: 'site-built',
    })
    expect(listed.result.count).toBe(6)

    // Manufactured recipe WITHOUT real SKU / brand / supplier MUST be refused
    let refusalCode: string | undefined
    try {
      catalogAgentOperations.catalog_forge_custom_item(
        SCENE,
        {
          recipeId: 'window-double-hung',
          name: 'Nameless Generic Window',
          params: { win_w: 1067, win_h: 1676, jamb_d: 114 },
        },
        CTX,
      )
    } catch (err) {
      refusalCode = (err as { code?: string }).code
      expect((err as Error).message).toContain('requires real-world grounding')
    }
    expect(refusalCode).toBe('manufactured_sku_required')

    // Register a real outside supply-house product (Viega via Ferguson Plumbing Supply)
    const registered = catalogAgentOperations.catalog_register_real_sku(
      SCENE,
      {
        sku: 'VIEGA-49608',
        manufacturer: 'Viega',
        retailChannel: 'Ferguson Plumbing Supply',
        name: 'Viega PureFlow ManaBloc 8-Port PEX Manifold',
        recipeId: 'plumbing-pex-manifold',
        params: { ports: 8, port_pitch: 40, trunk_d: 32, branch_d: 16 },
        unitPriceOverrideUsd: 485,
        csiDivision: '22 11 16',
        specUrl: 'https://www.ferguson.com/product/viega-49608',
        customModelUrl: 'http://127.0.0.1:4895/skus/sku-viega-49608.glb',
        customDimensionsMm: [420, 140, 80],
        position: [1.0, 0, -1.0],
        quantity: 2,
        roomName: 'Mechanical Room',
      },
      CTX,
    )

    expect(registered.result.sku).toBe('VIEGA-49608')
    expect(registered.result.manufacturer).toBe('Viega')
    expect(registered.result.retailChannel).toBe('Ferguson Plumbing Supply')
    expect(registered.changes.create?.length).toBe(1)

    const created = registered.changes.create![0]!.node
    const parsedNode = CatalogSkuItemNode.parse(created)
    const group = buildCatalogSkuItemGeometry(parsedNode)
    expect(group.userData.modelUrl).toBe('http://127.0.0.1:4895/skus/sku-viega-49608.glb')
    expect(group.userData.manufacturer).toBe('Viega')
    expect(group.userData.retailChannel).toBe('Ferguson Plumbing Supply')

    const sceneAfter = { ...SCENE, [created.id]: created } as unknown as SceneNodes
    const bom = buildCatalogBom(sceneAfter as never)
    expect(bom.unknownNodeIds.length).toBe(0)
    expect(bom.itemCount).toBe(2)
    expect(bom.grandTotalUsd).toBe(970)
    expect(bom.lines[0]?.manufacturer).toBe('Viega')
    expect(bom.lines[0]?.sku).toBe('VIEGA-49608')

    const csv = formatCatalogBomCsv(bom)
    expect(csv).toContain('Viega')
    expect(csv).toContain('VIEGA-49608')
    expect(csv).toContain('Ferguson Plumbing Supply')

    // Refuses unsafe specUrl / customModelUrl and out-of-range params
    expect(() =>
      catalogAgentOperations.catalog_register_real_sku(
        SCENE,
        {
          sku: 'BAD-1',
          manufacturer: 'Test',
          retailChannel: 'Ferguson',
          name: 'Bad Spec URL',
          recipeId: 'window-double-hung',
          unitPriceOverrideUsd: 100,
          specUrl: 'javascript:alert(1)',
        },
        CTX,
      ),
    ).toThrow()
    expect(() =>
      catalogAgentOperations.catalog_forge_custom_item(
        SCENE,
        {
          recipeId: 'outdoor-cedar-pergola',
          customModelUrl: 'javascript:alert(1)',
        },
        CTX,
      ),
    ).toThrow()
    expect(() =>
      catalogAgentOperations.catalog_forge_custom_item(
        SCENE,
        {
          recipeId: 'outdoor-cedar-pergola',
          params: { perg_w: 99999 },
        },
        CTX,
      ),
    ).toThrow()
  })

  test('site-built assemblies automatically explode into real raw building materials in BOM + CSV', () => {
    const forged = catalogAgentOperations.catalog_forge_custom_item(
      SCENE,
      {
        recipeId: 'outdoor-cedar-pergola',
        name: 'Backyard Cedar Pergola 12x10',
        params: { perg_w: 3600, perg_d: 3000, perg_h: 2591, rafters: 8 },
        customModelUrl: 'http://127.0.0.1:4895/custom/custom-outdoor-cedar-pergola-abc123.glb',
        customDimensionsMm: [3600, 2591, 3000],
        position: [2.0, 0, -3.0],
        quantity: 1,
        roomName: 'Patio',
      },
      CTX,
    )

    expect(forged.result.buildMode).toBe('site-built')
    expect(forged.result.materialTakeoff).toBeDefined()
    expect(forged.result.materialTakeoff!.lines.length).toBeGreaterThanOrEqual(6)
    expect(forged.result.materialTakeoff!.totalMaterialUsd).toBeGreaterThan(500)

    const created = forged.changes.create![0]!.node
    const parsedNode = CatalogSkuItemNode.parse(created)
    const group = buildCatalogSkuItemGeometry(parsedNode)
    expect(group.userData.buildMode).toBe('site-built')
    group.updateMatrixWorld(true)
    const box = new Box3().setFromObject(group)
    expect(Math.abs(box.min.y)).toBeLessThan(0.002)
    expect(Math.abs(box.max.y - 2.591)).toBeLessThan(0.02)

    const fp = buildCatalogSkuItemFloorplan(parsedNode, {} as never)
    expect(fp.kind).toBe('group')

    const sceneAfter = { ...SCENE, [created.id]: created } as unknown as SceneNodes
    const bom = buildCatalogBom(sceneAfter as never)
    expect(bom.unknownNodeIds.length).toBe(0)
    expect(bom.lines.length).toBeGreaterThanOrEqual(6)
    expect(bom.grandTotalUsd).toBeGreaterThan(500)

    const csv = formatCatalogBomCsv(bom)
    expect(csv).toContain('Western Red Cedar')
    expect(csv).toContain('Simpson Strong-Tie')
    expect(csv).toContain('WRC-6X6-')
  })

  test('forgeCustomItemOnBridge, registerRealWorldSkuOnBridge & checkForgeBridgeHealth validate URLs and parse envelopes', async () => {
    const badHealth = await checkForgeBridgeHealth('javascript:alert(1)')
    expect(badHealth.ok).toBe(false)

    await expect(
      forgeCustomItemOnBridge('file:///etc/passwd', { recipeId: 'outdoor-cedar-pergola' }),
    ).rejects.toThrow()

    await expect(
      registerRealWorldSkuOnBridge('http://127.0.0.1:4895', {
        sku: 'VIEGA-49608',
        manufacturer: 'Viega',
        retailChannel: 'Ferguson Plumbing Supply',
        name: 'Viega Manifold',
        recipeId: 'plumbing-pex-manifold',
        specUrl: 'javascript:alert(1)',
      }),
    ).rejects.toThrow()

    const mockFetch = (async (url: string) => {
      if (url.endsWith('/health')) {
        return new Response(
          JSON.stringify({ ok: true, data: { recipesCount: 90, customForgedCount: 3 } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url.endsWith('/api/skus/register')) {
        return new Response(
          JSON.stringify({
            ok: true,
            summary: 'Registered real-world SKU VIEGA-49608',
            data: {
              registered: true,
              updated: false,
              record: {
                sku: 'VIEGA-49608',
                slug: 'sku-viega-49608',
                manufacturer: 'Viega',
                series: 'PureFlow ManaBloc',
                retailChannel: 'Ferguson Plumbing Supply',
                retailCategory: 'Manifolds',
                name: 'Viega PureFlow ManaBloc 8-Port PEX Manifold',
                recipeId: 'plumbing-pex-manifold',
                trade: 'plumbing',
                csiDivision: '22 11 16',
                nominalCallout: '8-Port 1/2" PEX',
                unitOfMeasure: 'ea',
                estUnitPriceUsd: 485,
                specUrl: 'https://www.ferguson.com/product/viega-49608',
                params: { ports: 8, port_pitch: 40, trunk_d: 32, branch_d: 16 },
                dimensionsMm: [420, 140, 80],
                glbBytes: 14200,
                kb: 13.9,
                triangles: 320,
              },
              modelPath: '/skus/sku-viega-49608.glb',
              modelUrl: 'http://127.0.0.1:4895/skus/sku-viega-49608.glb',
              dimensionsMm: [420, 140, 80],
              glbBytes: 14200,
              kb: 13.9,
              triangles: 320,
              elapsedMs: 410,
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(
        JSON.stringify({
          ok: true,
          summary: 'Forged custom-pergola',
          data: {
            cached: false,
            slug: 'custom-outdoor-cedar-pergola-1234567890',
            recipeId: 'outdoor-cedar-pergola',
            trade: 'outdoor',
            category: 'Pergolas',
            codeRef: 'IRC R507',
            name: 'Cedar Pergola',
            params: { perg_w: 3600, perg_d: 3000, perg_h: 2591, rafters: 8 },
            modelPath: '/custom/custom-outdoor-cedar-pergola-1234567890.glb',
            modelUrl: 'http://127.0.0.1:4895/custom/custom-outdoor-cedar-pergola-1234567890.glb',
            dimensionsMm: [3600, 2591, 3000],
            glbBytes: 18400,
            kb: 18.0,
            triangles: 410,
            elapsedMs: 520,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }) as unknown as typeof fetch

    const health = await checkForgeBridgeHealth('http://127.0.0.1:4895', mockFetch)
    expect(health.ok).toBe(true)
    expect(health.recipesCount).toBe(90)

    const result = await forgeCustomItemOnBridge(
      'http://127.0.0.1:4895',
      { recipeId: 'outdoor-cedar-pergola', params: { perg_w: 3600, perg_d: 3000 } },
      mockFetch,
    )
    expect(result.slug).toBe('custom-outdoor-cedar-pergola-1234567890')
    expect(result.dimensionsMm).toEqual([3600, 2591, 3000])

    const regRes = await registerRealWorldSkuOnBridge(
      'http://127.0.0.1:4895',
      {
        sku: 'VIEGA-49608',
        manufacturer: 'Viega',
        retailChannel: 'Ferguson Plumbing Supply',
        name: 'Viega PureFlow ManaBloc 8-Port PEX Manifold',
        recipeId: 'plumbing-pex-manifold',
        params: { ports: 8, port_pitch: 40, trunk_d: 32, branch_d: 16 },
        estUnitPriceUsd: 485,
        csiDivision: '22 11 16',
        specUrl: 'https://www.ferguson.com/product/viega-49608',
      },
      mockFetch,
    )
    expect(regRes.registered).toBe(true)
    expect(regRes.record.sku).toBe('VIEGA-49608')
    expect(regRes.record.retailChannel).toBe('Ferguson Plumbing Supply')
    expect(regRes.modelUrl).toBe('http://127.0.0.1:4895/skus/sku-viega-49608.glb')
    // Runtime SKU registry is hydrated immediately after registration!
    expect(getSkuByCode('VIEGA-49608')?.retailChannel).toBe('Ferguson Plumbing Supply')
    expect(searchSkus({ query: 'VIEGA-49608' }).length).toBe(1)
    clearRuntimeSkus()
  })

  test('Carbon audit regressions: dimensional site-built math, grounding/collision refusals, BOM precision & Zod finite guards', () => {
    clearRuntimeSkus()

    // C-BUG-01: 10 ft stud wall orders 10' 2x8 studs (not 8' 2x6)
    const tallWall = computeSiteBuiltMaterials('lumber-stud-wall-bay', { wall_w: 2438, wall_h: 3048, stud_d: 184, studs: 6 }, 1)
    expect(tallWall.lines.some((l) => l.sku === 'KD-SPF-2X8-10')).toBe(true)

    // C-BUG-01: 8.2 ft x 42" guard deck railing orders 8' rail kits + 38" balusters
    const tallRail = computeSiteBuiltMaterials('outdoor-deck-railing', { rail_w: 2500, rail_h: 1067, balusters: 16 }, 1)
    expect(tallRail.lines.some((l) => l.sku === 'VER-RAIL-KIT-8' && l.quantity === 2)).toBe(true)
    expect(tallRail.lines.some((l) => l.sku === 'DKR-BAL-38-10PK')).toBe(true)

    // C-BUG-01: 8 ft privacy fence orders 10' posts + 8' pickets + >=18 pickets
    const tallFence = computeSiteBuiltMaterials('outdoor-privacy-fence', { panel_w: 2500, panel_h: 2450, pickets: 16 }, 1)
    expect(tallFence.lines.some((l) => l.sku === 'PT-4X4-10')).toBe(true)
    expect(tallFence.lines.some((l) => l.sku === 'WRC-PKT-1X6-8' && l.quantity >= 18)).toBe(true)

    // C-BUG-01: W14 steel beam splice uses W14X48 + A36 splice plates + F436 washers
    const heavyBeam = computeSiteBuiltMaterials('structural-w-beam-splice', { beam_len: 1800, beam_h: 350 }, 1)
    expect(heavyBeam.lines.some((l) => l.sku === 'AISC-W14X48-A992')).toBe(true)
    expect(heavyBeam.lines.some((l) => l.sku === 'A36-SPLICE-PLT-PR')).toBe(true)

    // C-BUG-01: 3" XPS continuous insulation includes 3" R-15 foam + wood furring + screws
    const xps3 = computeSiteBuiltMaterials('surfaces-insulation-continuous-xps', { panel_w: 1200, panel_h: 2400, xps_t: 75, furring_t: 22 }, 1)
    expect(xps3.lines.some((l) => l.sku === 'OC-FM250-3IN-4X8')).toBe(true)
    expect(xps3.lines.some((l) => l.sku === 'SPF-1X3-8-FURR')).toBe(true)

    // C-BUG-01: Pure drywall finish stack does not emit insulation batts
    const drywallOnly = computeSiteBuiltMaterials('surfaces-drywall-finish-stack', { panel_w: 1200, panel_h: 2400 }, 1)
    expect(drywallOnly.lines.some((l) => l.sku.startsWith('RW-'))).toBe(false)
    expect(drywallOnly.lines.some((l) => l.sku === 'USG-PLUS3-45GAL')).toBe(true)

    // C-BUG-02: catalog_register_real_sku refuses site-built recipes & built-in SKU collisions & placeholders
    expect(() =>
      catalogAgentOperations.catalog_register_real_sku(
        SCENE,
        {
          sku: 'SIMPSON-PERG-1',
          manufacturer: 'Simpson',
          retailChannel: 'ABC Supply',
          name: 'Pergola Kit',
          recipeId: 'outdoor-cedar-pergola',
          unitPriceOverrideUsd: 1200,
        },
        CTX,
      ),
    ).toThrow(/site-built/i)

    expect(() =>
      catalogAgentOperations.catalog_register_real_sku(
        SCENE,
        {
          sku: 'AND-400-TW3050',
          manufacturer: 'Andersen',
          retailChannel: 'Pro Dealer',
          name: 'Duplicate Built-in',
          recipeId: 'window-double-hung',
          unitPriceOverrideUsd: 500,
        },
        CTX,
      ),
    ).toThrow(/already exists/i)

    expect(() =>
      catalogAgentOperations.catalog_forge_custom_item(
        SCENE,
        {
          recipeId: 'window-double-hung',
          sku: 'TBD',
          manufacturer: 'NA',
          retailChannel: 'N/A',
        },
        CTX,
      ),
    ).toThrow(/real-world grounding/i)

    // C-BUG-02: BOM quantity: 0 skips item, price-split keeps uniqueSkuCount = 1, and sub-cent rounding stays exact
    const bomScene = {
      ...SCENE,
      catsku_zero: { id: 'catsku_zero', type: 'catalog:sku-item', sku: 'AND-400-TW3050', quantity: 0 },
      catsku_a: { id: 'catsku_a', type: 'catalog:sku-item', sku: 'AND-400-TW3050', quantity: 100, unitPriceOverrideUsd: 0.454 },
      catsku_b: { id: 'catsku_b', type: 'catalog:sku-item', sku: 'AND-400-TW3050', quantity: 100, unitPriceOverrideUsd: 0.446 },
      catsku_c: { id: 'catsku_c', type: 'catalog:sku-item', sku: 'AND-400-TW3050', quantity: 1, unitPriceOverrideUsd: 500 },
    }
    const bom = buildCatalogBom(bomScene as never)
    expect(bom.uniqueSkuCount).toBe(1)
    expect(bom.itemCount).toBe(201)
    const centLine = bom.lines.find((l) => l.unitPriceUsd === 0.45)
    expect(centLine?.quantity).toBe(200)
    expect(centLine?.extendedUsd).toBe(90)

    // C-BUG-04: Zod schema rejects Infinity & javascript: customSpecUrl; container mirrors userData
    expect(() =>
      CatalogSkuItemNode.parse({
        id: 'catsku_inf',
        sku: 'AND-400-TW3050',
        unitPriceOverrideUsd: Number.POSITIVE_INFINITY,
      }),
    ).toThrow()
    expect(() =>
      CatalogSkuItemNode.parse({
        id: 'catsku_xss',
        sku: 'AND-400-TW3050',
        customSpecUrl: 'javascript:alert(1)',
      }),
    ).toThrow()
    const validNode = CatalogSkuItemNode.parse({ id: 'catsku_ok', sku: 'AND-400-TW3050' })
    const g = buildCatalogSkuItemGeometry(validNode)
    expect(g.children[0]?.userData?.sku).toBe('AND-400-TW3050')
    clearRuntimeSkus()
  })
})
