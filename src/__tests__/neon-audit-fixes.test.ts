import { describe, expect, test } from 'bun:test'
import type { AgentContext, SceneNodes } from '@pascal-app/core/agent-operations'
import { catalogAgentOperations } from '../agent-operations'
import {
  buildCatalogBom,
  DEFAULT_ASSET_BASE_URL,
  formatCatalogBomCsv,
  getSkuByCode,
  getSwapCandidates,
  isSafeAssetBaseUrl,
  isSafeHttpUrl,
  resolveSkuModelUrl,
  sanitizeAssetBaseUrl,
} from '../catalog'
import { catalogChatExtension } from '../index'
import {
  buildCatalogSkuItemGeometry,
  CatalogSkuItemNode,
  clearCatalogGlbCache,
  configureCatalogAssetResolver,
  getCatalogAssetResolver,
} from '../render'

const baseScene = (): SceneNodes =>
  ({
    level_1: { id: 'level_1', object: 'node', type: 'level', parentId: null, visible: true, name: 'Main' },
  }) as unknown as SceneNodes

const ctx = { activeLevelId: 'level_1' } as AgentContext

describe('Neon /audit-fix regression suite (@kruschdev/pascal-plugin-catalog)', () => {
  test('BUG-03 & CON-03: rejects unsafe URI schemes, protocol-relative URLs, and path traversal', () => {
    expect(isSafeAssetBaseUrl('/assets/skus/')).toBe(true)
    expect(isSafeAssetBaseUrl('./skus/')).toBe(true)
    expect(isSafeAssetBaseUrl('https://cdn.krusch.dev/skus/')).toBe(true)
    expect(isSafeAssetBaseUrl('http://127.0.0.1:4895/skus/')).toBe(true)

    expect(isSafeAssetBaseUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeAssetBaseUrl('data:text/html,<script>alert(1)</script>')).toBe(false)
    expect(isSafeAssetBaseUrl('file:///etc/passwd')).toBe(false)
    expect(isSafeAssetBaseUrl('//evil.example/skus/')).toBe(false)
    expect(isSafeAssetBaseUrl('/assets/../../etc/')).toBe(false)
    expect(isSafeAssetBaseUrl('https://user:pass@cdn.example.com/skus/')).toBe(false)
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false)

    expect(sanitizeAssetBaseUrl('javascript:alert(1)')).toBe(DEFAULT_ASSET_BASE_URL)
    expect(sanitizeAssetBaseUrl('/assets/skus')).toBe('/assets/skus/')

    const rec = getSkuByCode('AND-400-TW3050')!
    expect(resolveSkuModelUrl(rec, { assetBaseUrl: 'javascript:alert(1)' })).toStartWith('/assets/skus/')
    expect(() =>
      resolveSkuModelUrl({ ...rec, modelPath: '../../etc/passwd' }, { assetBaseUrl: '/assets/skus/' }),
    ).toThrow()

    // Resolver rejects unsafe updates and trims valid ones consistently
    configureCatalogAssetResolver({ assetBaseUrl: '/assets/skus/', forgeBridgeUrl: '' })
    configureCatalogAssetResolver({ assetBaseUrl: 'javascript:alert(1)', forgeBridgeUrl: 'file:///tmp/x' })
    expect(getCatalogAssetResolver().assetBaseUrl).toBe('/assets/skus/')
    expect(getCatalogAssetResolver().forgeBridgeUrl).toBeUndefined()

    configureCatalogAssetResolver({
      assetBaseUrl: '  https://cdn.krusch.dev/skus  ',
      forgeBridgeUrl: '  http://127.0.0.1:4895  ',
    })
    expect(getCatalogAssetResolver().assetBaseUrl).toBe('https://cdn.krusch.dev/skus/')
    expect(getCatalogAssetResolver().forgeBridgeUrl).toBe('http://127.0.0.1:4895')

    // Reset to default
    configureCatalogAssetResolver({ assetBaseUrl: DEFAULT_ASSET_BASE_URL, forgeBridgeUrl: '' })
  })

  test('BUG-03: catalog_configure_source and catalog_place_sku refuse unsafe URLs', () => {
    expect(() =>
      catalogAgentOperations.catalog_configure_source(baseScene(), {
        assetBaseUrl: 'javascript:alert(1)',
      }),
    ).toThrow()

    expect(() =>
      catalogAgentOperations.catalog_configure_source(baseScene(), {
        assetBaseUrl: '//evil.com/skus/',
      }),
    ).toThrow()

    expect(() =>
      catalogAgentOperations.catalog_place_sku(
        baseScene(),
        { sku: 'AND-400-TW3050', assetBaseUrlOverride: 'data:text/html,boom' },
        ctx,
      ),
    ).toThrow()
  })

  test('BUG-04 & OPT-04: CSV formula injection neutralized for whitespace/newline/pipe & empty skuCode handled', () => {
    const nodes = {
      n1: { id: 'n1', type: 'catalog:sku-item', sku: 'AND-400-TW3050', quantity: 1, roomName: "  =CMD|' /C calc'!A0" },
      n2: { id: 'n2', type: 'catalog:sku-item', sku: 'CLO-GD40-1607', quantity: 1, roomName: '|rm -rf /' },
      n3: { id: 'n3', type: 'catalog:sku-item', sku: '   ', quantity: 1 },
      n4: { id: 'n4', type: 'catalog:sku-item', sku: 'TSL-WC-GEN3-48A', quantity: 1, roomName: '\n=SUM(A1:A2)' },
    }
    const bom = buildCatalogBom(nodes)
    expect(bom.unknownNodeIds).toEqual(['n3'])
    const csv = formatCatalogBomCsv(bom)
    expect(csv).toContain(",'  =CMD|' /C calc'!A0")
    expect(csv).toContain(",'|rm -rf /")
    expect(csv).toContain("\"\'\n=SUM(A1:A2)\"")
  })

  test('BUG-05: getSwapCandidates always preserves current SKU even beyond limit', () => {
    // Pick a family with many SKUs (e.g. window-double-hung) and test an item past index 5
    const allDh = getSwapCandidates('AND-400-TW3050', 100)
    expect(allDh.length).toBeGreaterThan(10)
    const deepSku = allDh[allDh.length - 1]!
    const limited = getSwapCandidates(deepSku.sku, 5)
    expect(limited.length).toBe(5)
    expect(limited[0]?.sku).toBe(deepSku.sku)
  })

  test('BUG-06 & OPT-03: refuses non-finite inputs and clears stale unitPriceOverrideUsd on swap', () => {
    expect(() =>
      catalogAgentOperations.catalog_place_sku(baseScene(), { sku: 'AND-400-TW3050', quantity: Number.POSITIVE_INFINITY }, ctx),
    ).toThrow()
    expect(() =>
      catalogAgentOperations.catalog_place_sku(baseScene(), { sku: 'AND-400-TW3050', unitPriceOverrideUsd: -10 }, ctx),
    ).toThrow()
    expect(() =>
      catalogAgentOperations.catalog_place_sku(baseScene(), { sku: 'AND-400-TW3050', position: [Number.NaN, 0, 0] }, ctx),
    ).toThrow()

    const placed = catalogAgentOperations.catalog_place_sku(
      baseScene(),
      { sku: 'AND-400-TW3050', quantity: 2, unitPriceOverrideUsd: 250 },
      ctx,
    )
    const createdNode = placed.changes.create![0]!.node
    const sceneWithNode = { ...baseScene(), [createdNode.id]: createdNode } as unknown as SceneNodes

    const swapped = catalogAgentOperations.catalog_swap_sku(sceneWithNode, {
      nodeId: createdNode.id,
      newSku: 'CLO-GD40-1607',
    })
    const patch = swapped.changes.update![0]!.data as Record<string, unknown>
    expect('unitPriceOverrideUsd' in patch).toBe(true)
    expect(patch.unitPriceOverrideUsd).toBeUndefined()

    expect(() =>
      catalogAgentOperations.catalog_swap_sku(sceneWithNode, {
        nodeId: createdNode.id,
        newSku: 'CLO-GD40-1607',
        unitPriceOverrideUsd: Number.POSITIVE_INFINITY,
      }),
    ).toThrow()
  })

  test('BUG-02 & CON-01: safe GLB cache clear, unsafe override rejected at schema & ignored in geometry, and chat card registered', () => {
    expect(() =>
      CatalogSkuItemNode.parse({
        sku: 'AND-400-TW3050',
        assetBaseUrlOverride: 'javascript:alert(1)',
      }),
    ).toThrow()
    const valid = CatalogSkuItemNode.parse({ sku: 'AND-400-TW3050' })
    const rawUnsafe = { ...valid, assetBaseUrlOverride: 'javascript:alert(1)' }
    const group = buildCatalogSkuItemGeometry(rawUnsafe)
    expect(group.userData.modelUrl).toStartWith('/assets/skus/')
    expect(() => clearCatalogGlbCache()).not.toThrow()
    expect(typeof catalogChatExtension.cards?.catalog_configure_source).toBe('function')
  })
})
