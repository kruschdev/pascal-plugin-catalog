import { describe, expect, test } from 'bun:test'
import type { AgentContext, SceneNodes } from '@pascal-app/core/agent-operations'
import { Box3 } from 'three'
import { catalogAgentOperations } from '../agent-operations'
import { catalogAgentTools } from '../agent-tools'
import {
  BUILTIN_SKU_ITEMS,
  buildCatalogBom,
  formatCatalogBomCsv,
  getCatalogFacets,
  getSkuByCode,
  getSkusByPascalId,
  getSwapCandidates,
  resolveSkuBoundsMeters,
  resolveSkuModelUrl,
  searchSkus,
} from '../catalog'
import {
  catalogChatExtension,
  catalogHostPanel,
  catalogPlugin,
  catalogScheduleView,
} from '../index'
import {
  buildCatalogSkuItemFloorplan,
  buildCatalogSkuItemGeometry,
  CATALOG_PLUGIN_ID,
  CatalogSkuItemNode,
  configureCatalogAssetResolver,
  getCatalogAssetResolver,
} from '../render'

const DEMO_SCENE = {
  lvl_1: { id: 'lvl_1', type: 'level', name: 'Ground Floor', parentId: null },
} as unknown as SceneNodes

const DEMO_CTX = { activeLevelId: 'lvl_1' } as AgentContext

describe('Real-World SKU Manifest & Faceted Search (606+ SKUs)', () => {
  test('ships 600+ verified SKUs across all 9 trades and 100+ real brands', () => {
    expect(BUILTIN_SKU_ITEMS.length).toBeGreaterThanOrEqual(600)
    const facets = getCatalogFacets()
    expect(facets.totalSkus).toBe(BUILTIN_SKU_ITEMS.length)
    expect(facets.manufacturersCount).toBeGreaterThanOrEqual(100)
    expect(facets.pascalLinkedCount).toBeGreaterThanOrEqual(75)
    expect(Object.keys(facets.byTrade).sort()).toEqual([
      'electrical',
      'fenestration',
      'fixtures',
      'hvac',
      'lighting',
      'outdoor',
      'plumbing',
      'structural',
      'surfaces',
    ])
  })

  test('supports lookup by SKU code, slug, pascalSkuId, trade, brand, CSI, and price cap', () => {
    const tw3050 = getSkuByCode('AND-400-TW3050')
    expect(tw3050?.manufacturer).toBe('Andersen')
    expect(tw3050?.trade).toBe('fenestration')

    const hardieLinks = getSkusByPascalId('sd-hardie-plank')
    expect(hardieLinks.length).toBeGreaterThanOrEqual(5)

    const evChargers = searchSkus({ trade: 'lighting', query: '48A EV', maxPriceUsd: 700 })
    expect(evChargers.length).toBeGreaterThanOrEqual(6)

    const siblings = getSwapCandidates('AND-400-TW3050')
    expect(siblings.length).toBeGreaterThanOrEqual(10)
  })

  test('resolves static, CDN, and forge bridge GLB URLs + real meter dimensions cleanly', () => {
    const clopay = getSkuByCode('CLO-GD40-1607')!
    const [wM, hM, dM] = resolveSkuBoundsMeters(clopay)
    expect(wM).toBeGreaterThan(4.8)
    expect(hM).toBeGreaterThan(2.1)
    expect(dM).toBeGreaterThan(0.1)

    expect(resolveSkuModelUrl(clopay)).toBe('/assets/skus/sku-clo-gd40-1607.glb')
    expect(resolveSkuModelUrl(clopay, { assetBaseUrl: 'https://cdn.example.com/skus' })).toBe(
      'https://cdn.example.com/skus/sku-clo-gd40-1607.glb',
    )
  })
})

describe('Three.js Render Entry & Grounded Proxy Geometry', () => {
  test('builds grounded (y = 0) dimension-accurate Three.js Group and resists NaN inputs', () => {
    configureCatalogAssetResolver({ assetBaseUrl: '/assets/skus/' })
    expect(getCatalogAssetResolver().assetBaseUrl).toBe('/assets/skus/')

    const node = CatalogSkuItemNode.parse({
      id: 'catsku_1',
      sku: 'TSL-WC-GEN3-48A',
      position: [1.5, 0, -2.0],
      rotation: Math.PI / 2,
    })
    const group = buildCatalogSkuItemGeometry(node)
    expect(group.position.toArray()).toEqual([0, 0, 0])
    expect(group.rotation.y).toBe(0)
    group.updateMatrixWorld(true)
    const box = new Box3().setFromObject(group)
    expect(Number.isFinite(box.min.y)).toBe(true)
    expect(Math.abs(box.min.y)).toBeLessThan(0.002)
    expect(box.max.y).toBeGreaterThan(0.3)

    const floorplan = buildCatalogSkuItemFloorplan(node, {} as never)
    expect(floorplan.kind).toBe('group')

    // NaN resilience check
    const badNode = { ...node, position: [Number.NaN, Number.POSITIVE_INFINITY, 0] as [number, number, number], rotation: Number.NaN }
    const badGroup = buildCatalogSkuItemGeometry(badNode)
    expect(Number.isFinite(badGroup.position.x)).toBe(true)
    expect(Number.isFinite(badGroup.rotation.y)).toBe(true)
  })
})

describe('Pascal Plugin API v1 Contract & Headless Agent Operations', () => {
  test('manifest, UI extensions, and 8 agent tools/operations align 1:1', () => {
    expect(catalogPlugin.id).toBe(CATALOG_PLUGIN_ID)
    expect(catalogPlugin.apiVersion).toBe(1)
    expect(catalogPlugin.nodes?.length).toBe(1)
    expect(catalogHostPanel.pluginId).toBe(CATALOG_PLUGIN_ID)
    expect(catalogScheduleView.pluginId).toBe(CATALOG_PLUGIN_ID)
    expect(catalogChatExtension.pluginId).toBe(CATALOG_PLUGIN_ID)

    const toolNames = catalogAgentTools.tools.map((t) => t.name).sort()
    const opNames = Object.keys(catalogAgentOperations).sort()
    const cardNames = Object.keys(catalogChatExtension.cards ?? {}).sort()
    expect(toolNames).toEqual(opNames)
    expect(toolNames).toEqual(cardNames)
    expect(toolNames.length).toBe(8)
  })

  test('executes end-to-end place -> swap -> schedule BOM -> formula-safe CSV pipeline', () => {
    // 1. Place Andersen TW3050 window + Hampton Bay B36 cabinet + Tesla EV charger
    const p1 = catalogAgentOperations.catalog_place_sku(
      DEMO_SCENE,
      { sku: 'AND-400-TW3050', position: [0, 0, 0], quantity: 4, roomName: '=SUM(A1:A5) Living' },
      DEMO_CTX,
    )
    expect(p1.changes.create?.length).toBe(1)

    const scene1 = {
      ...DEMO_SCENE,
      [p1.result.nodeId]: p1.changes.create![0]!.node,
    } as unknown as SceneNodes

    const p2 = catalogAgentOperations.catalog_place_sku(
      scene1,
      { sku: 'HB-B36-SHK', position: [2, 0, 0], quantity: 2, roomName: 'Kitchen' },
      DEMO_CTX,
    )
    const scene2 = {
      ...scene1,
      [p2.result.nodeId]: p2.changes.create![0]!.node,
    } as unknown as SceneNodes

    // 2. Swap window SKU to JELD-WEN V-2500
    const swap = catalogAgentOperations.catalog_swap_sku(scene2, {
      nodeId: p1.result.nodeId,
      newSku: 'JW-V2500-DH-3660',
    })
    expect(swap.result.previousSku).toBe('AND-400-TW3050')
    expect(swap.result.newSku).toBe('JW-V2500-DH-3660')

    const scene3 = {
      ...scene2,
      [p1.result.nodeId]: { ...(scene2[p1.result.nodeId] as object), ...swap.changes.update![0]!.data },
    } as unknown as SceneNodes

    // 3. Build consolidated BOM & verify formula injection neutralization in CSV
    const bomRes = catalogAgentOperations.catalog_schedule_bom(scene3, {
      markupPct: 10,
      salesTaxPct: 8,
      includeCsv: true,
    })
    expect(bomRes.result.bom.itemCount).toBe(6)
    expect(bomRes.result.bom.uniqueSkuCount).toBe(2)
    expect(bomRes.result.bom.grandTotalUsd).toBeGreaterThan(bomRes.result.bom.materialSubtotalUsd)
    expect(bomRes.result.csv).toContain("'=SUM(A1:A5) Living")
    expect(bomRes.result.csv).toContain('JW-V2500-DH-3660')
    expect(bomRes.result.csv).toContain('HB-B36-SHK')

    // 4. Configure custom CDN assetBaseUrl across placed nodes
    const cfg = catalogAgentOperations.catalog_configure_source(scene3, {
      assetBaseUrl: 'https://assets.krusch.dev/skus/',
      applyToExistingNodes: true,
    })
    expect(cfg.result.updatedNodes).toBe(2)
    expect(cfg.result.sampleUrls[0]!.url.startsWith('https://assets.krusch.dev/skus/')).toBe(true)

    // Sanity check standalone BOM helper
    const directBom = buildCatalogBom(scene3 as never)
    expect(formatCatalogBomCsv(directBom)).toContain('Grand Total')
  })

  test('mounts lighting & upper cabinetry at realistic ceiling/wall elevations and flags doorway conflicts', () => {
    const houseScene = {
      level_1: { id: 'level_1', object: 'node', type: 'level', parentId: null, visible: true, name: 'Main', height: 2.8 },
      wall_rear: { id: 'wall_rear', object: 'node', type: 'wall', parentId: 'level_1', start: [-6.5, 6.5], end: [6.5, 6.5], height: 2.8 },
      door_french: { id: 'door_french', object: 'node', type: 'door', parentId: 'wall_rear', name: 'Rear Garden French Door', position: [3.2, 1.065, 0], width: 1.8, height: 2.13 },
    } as unknown as SceneNodes

    // Ceiling chandelier hangs cleanly from ceiling (2.8 - 0.61 = 2.19m), not buried at y = 0
    const chd = catalogAgentOperations.catalog_place_sku(houseScene, { sku: 'KCH-43997BK', roomName: 'Kitchen' }, DEMO_CTX)
    const chdPos = (chd.changes.create![0]!.node as unknown as { position: [number, number, number] }).position
    expect(chdPos[1]).toBeGreaterThan(2.0)
    expect(chdPos[1]).toBeLessThan(2.8)

    // Under-cabinet bar mounts at 1.38m AFF
    const uc = catalogAgentOperations.catalog_place_sku(houseScene, { sku: 'CE-UC24-5CCT', roomName: 'Kitchen' }, DEMO_CTX)
    const ucPos = (uc.changes.create![0]!.node as unknown as { position: [number, number, number] }).position
    expect(ucPos[1]).toBeCloseTo(1.38, 2)

    // Base cabinet placed right in front of the French door (-3.3, 6.5) emits doorwayWarning
    const blocked = catalogAgentOperations.catalog_place_sku(
      houseScene,
      { sku: 'AW-SB36-RDG', position: [-3.5, 0, 5.95], roomName: 'Kitchen' },
      DEMO_CTX,
    )
    expect(blocked.result.doorwayWarning).toContain('Rear Garden French Door')

    // Base cabinet placed on the solid west wall (-6.1, 3.2) clears all doors
    const clear = catalogAgentOperations.catalog_place_sku(
      houseScene,
      { sku: 'AW-SB36-RDG', position: [-6.1, 0, 3.2], roomName: 'Kitchen' },
      DEMO_CTX,
    )
    expect(clear.result.doorwayWarning).toBeUndefined()
  })
})
