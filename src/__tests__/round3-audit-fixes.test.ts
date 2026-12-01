import { afterEach, describe, expect, test } from 'bun:test'
import type { AgentContext, SceneNodes } from '@pascal-app/core/agent-operations'
import { useScene } from '@pascal-app/editor'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three'
import { z } from 'zod'
import { catalogAgentOperations } from '../agent-operations'
import { catalogAgentTools } from '../agent-tools'
import {
  buildCatalogBom,
  clearRuntimeSkus,
  computeSiteBuiltMaterials,
  DEFAULT_ASSET_BASE_URL,
  DEFAULT_FORGE_BRIDGE_URL,
  estimateRecipeBoundsMm,
  findDoorwayClearanceConflict,
  forgeCustomItemOnBridge,
  getRecipeById,
  getSkuByCode,
  isSafeAssetBaseUrl,
  isSafeBridgeUrl,
  isSafeHttpUrl,
  registerRealWorldSkuOnBridge,
  registerRuntimeSku,
  resolveDefaultMountElevationM,
  resolveSkuModelUrl,
  sanitizeRecipeParams,
  searchRecipes,
  searchSkus,
  validateCustomRecipeParams,
} from '../catalog'
import { cloneIsolatedTemplate } from '../nodes/sku-item'
import {
  buildCatalogSkuItemGeometry,
  CatalogSkuItemNode,
  catalogSkuItemRenderDefinition,
  configureCatalogAssetResolver,
  getCatalogAssetResolver,
  getCatalogSkuItemPorts,
} from '../render'
import { activeLevelOf, resolveLevelWorldElevationM } from '../ui/catalog-panel'
import CatalogChatCard from '../ui/chat-card'
import CatalogInspectorCard from '../ui/inspector-card'
import CatalogScheduleView, { type CatalogScheduleViewProps } from '../ui/schedule-view'
import { useCatalogUi } from '../ui/store'

const BASE_SCENE = {
  level_1: { id: 'level_1', object: 'node', type: 'level', level: 0, parentId: null, visible: true, name: 'Main', height: 2.8 },
} as unknown as SceneNodes

const CTX = { activeLevelId: 'level_1' } as AgentContext

afterEach(() => {
  clearRuntimeSkus()
  configureCatalogAssetResolver({ assetBaseUrl: DEFAULT_ASSET_BASE_URL, forgeBridgeUrl: '' })
  useCatalogUi.setState({
    assetBaseUrl: DEFAULT_ASSET_BASE_URL,
    forgeBridgeUrl: DEFAULT_FORGE_BRIDGE_URL,
    markupPct: 0,
    salesTaxPct: 0,
  })
})

describe('Round 3 /audit-fix regression suite (CAT-B1..B8 & CAT-O1..O6)', () => {
  test('CAT-B1: door-garage-opener and door-garage-safety-sensors share y = 0 threshold origin', () => {
    expect(resolveDefaultMountElevationM('door-garage-opener', 2.76, 2.8)).toBe(0)
    expect(resolveDefaultMountElevationM('door-garage-safety-sensors', 0.23, 2.8)).toBe(0)
    expect(resolveDefaultMountElevationM('door-garage-sectional', 2.13, 2.8)).toBe(0)

    const sensors = catalogAgentOperations.catalog_register_real_sku(
      BASE_SCENE,
      {
        sku: 'LM-41A5034',
        manufacturer: 'LiftMaster',
        retailChannel: 'Overhead Door Supply',
        recipeId: 'door-garage-safety-sensors',
        name: 'LiftMaster 41A5034 Safety Reversing Sensors',
        unitPriceOverrideUsd: 49,
      },
      CTX,
    )
    const createdPos = (sensors.changes.create![0]!.node as unknown as { position: [number, number, number] }).position
    expect(createdPos[1]).toBe(0)
  })

  test('CAT-B2: buildCatalogSkuItemGeometry returns strictly local-space Group at [0, 0, 0] with zero rotation', () => {
    const node = CatalogSkuItemNode.parse({
      id: 'catsku_local',
      sku: 'AND-400-TW3050',
      position: [4.25, 0.91, -3.5],
      rotation: Math.PI / 3,
    })
    const group = buildCatalogSkuItemGeometry(node)
    expect(group.position.toArray()).toEqual([0, 0, 0])
    expect(group.rotation.x).toBe(0)
    expect(group.rotation.y).toBe(0)
    expect(group.rotation.z).toBe(0)
  })

  test('CAT-B3: useCatalogUi marks placed catalog:sku-item nodes dirty when assetBaseUrl or forgeBridgeUrl changes', () => {
    const prevScene = useScene.getState()
    const dirtyCalls: string[] = []
    useScene.setState({
      nodes: {
        level_0: { id: 'level_0', type: 'level' },
        catsku_1: { id: 'catsku_1', type: 'catalog:sku-item', sku: 'AND-400-TW3050' },
        catsku_2: { id: 'catsku_2', type: 'catalog:sku-item', sku: 'HB-B36-SHK' },
        wall_1: { id: 'wall_1', type: 'wall' },
      } as never,
      markDirty: ((id: string) => {
        dirtyCalls.push(id)
      }) as never,
    })

    try {
      useCatalogUi.getState().setAssetBaseUrl('https://cdn.example.com/skus/')
      expect(dirtyCalls).toEqual(['catsku_1', 'catsku_2'])

      dirtyCalls.length = 0
      useCatalogUi.getState().setForgeBridgeUrl('http://127.0.0.1:4999')
      expect(dirtyCalls).toEqual(['catsku_1', 'catsku_2'])

      // Unsafe bridge URL with query string is rejected and does NOT mark nodes dirty
      dirtyCalls.length = 0
      useCatalogUi.getState().setForgeBridgeUrl('http://127.0.0.1:4999?token=leak')
      expect(dirtyCalls).toEqual([])
      expect(getCatalogAssetResolver().forgeBridgeUrl).toBe('http://127.0.0.1:4999')
    } finally {
      useScene.setState({ nodes: prevScene.nodes, markDirty: prevScene.markDirty })
    }
  })

  test('CAT-B4: isSafeBridgeUrl, ./ & same-origin resolveBridgeModelUrl, runtime forgeBridgeUrl resolution, and swapped host metadata preservation', async () => {
    expect(isSafeBridgeUrl('http://127.0.0.1:4895')).toBe(true)
    expect(isSafeBridgeUrl('https://forge.krusch.dev')).toBe(true)
    expect(isSafeBridgeUrl('http://127.0.0.1:4895?foo=1')).toBe(false)
    expect(isSafeBridgeUrl('http://127.0.0.1:4895#frag')).toBe(false)

    // Dot-relative ./ modelUrl resolves against bridgeBase
    const dotRelativeFetch = (async () =>
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            cached: true,
            slug: 'custom-pergola',
            recipeId: 'outdoor-cedar-pergola',
            trade: 'outdoor',
            category: 'Pergolas',
            codeRef: 'IRC R507',
            name: 'Pergola',
            params: {},
            modelPath: './custom/custom-pergola.glb',
            modelUrl: './custom/custom-pergola.glb',
            dimensionsMm: [3600, 2591, 3000],
            glbBytes: 1024,
            kb: 1,
            triangles: 48,
            elapsedMs: 12,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as unknown as typeof fetch

    const forged = await forgeCustomItemOnBridge(
      'http://127.0.0.1:4895',
      { recipeId: 'outdoor-cedar-pergola' },
      dotRelativeFetch,
    )
    expect(forged.modelUrl).toBe('http://127.0.0.1:4895/custom/custom-pergola.glb')

    // Cross-origin modelUrl from bridge MUST throw
    const crossOriginFetch = (async () =>
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            cached: false,
            slug: 'evil',
            recipeId: 'outdoor-cedar-pergola',
            trade: 'outdoor',
            category: 'Pergolas',
            codeRef: 'IRC R507',
            name: 'Evil',
            params: {},
            modelPath: './evil.glb',
            modelUrl: 'https://evil.attacker.example/evil.glb',
            dimensionsMm: [100, 100, 100],
            glbBytes: 100,
            kb: 0.1,
            triangles: 12,
            elapsedMs: 1,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as unknown as typeof fetch

    await expect(
      forgeCustomItemOnBridge('http://127.0.0.1:4895', { recipeId: 'outdoor-cedar-pergola' }, crossOriginFetch),
    ).rejects.toThrow(/cross-origin/i)

    // Runtime-registered SKU without explicit assetBaseUrl resolves relative modelPath against forgeBridgeUrl/skus/...
    const sample = getSkuByCode('AND-400-TW3050')!
    const runtimeRec = registerRuntimeSku({
      ...sample,
      sku: 'VIEGA-99100',
      slug: 'sku-viega-99100',
      modelPath: './sku-viega-99100.glb',
    })
    expect(resolveSkuModelUrl(runtimeRec)).toBe('/assets/skus/sku-viega-99100.glb')
    expect(resolveSkuModelUrl(runtimeRec, { forgeBridgeUrl: 'http://127.0.0.1:4895' })).toBe(
      'http://127.0.0.1:4895/skus/sku-viega-99100.glb',
    )

    configureCatalogAssetResolver({ assetBaseUrl: DEFAULT_ASSET_BASE_URL, forgeBridgeUrl: 'http://127.0.0.1:4895' })
    const rtNode = CatalogSkuItemNode.parse({ sku: 'VIEGA-99100' })
    const keyWithBridge = catalogSkuItemRenderDefinition.geometryKey!(rtNode)
    const rtGroup = buildCatalogSkuItemGeometry(rtNode)
    expect(rtGroup.userData.modelUrl).toBe('http://127.0.0.1:4895/skus/sku-viega-99100.glb')
    // Built-in SKUs continue using /assets/skus/
    expect(buildCatalogSkuItemGeometry(CatalogSkuItemNode.parse({ sku: 'AND-400-TW3050' })).userData.modelUrl).toBe(
      '/assets/skus/sku-and-400-tw3050.glb',
    )
    configureCatalogAssetResolver({ forgeBridgeUrl: '' })
    expect(catalogSkuItemRenderDefinition.geometryKey!(rtNode)).not.toBe(keyWithBridge)

    // Metadata dimensionsMm & preservation of host metadata keys on catalog_swap_sku
    const placed = catalogAgentOperations.catalog_place_sku(
      BASE_SCENE,
      { sku: 'AND-400-TW3050' },
      CTX,
    )
    const createdNode = placed.changes.create![0]!.node as unknown as {
      id: string
      metadata: Record<string, unknown>
    }
    expect(createdNode.metadata.dimensionsMm).toEqual([...sample.dimensionsMm])

    const sceneWithHostMeta = {
      ...BASE_SCENE,
      [createdNode.id]: {
        ...createdNode,
        metadata: {
          ...createdNode.metadata,
          pascalSkuId: 'stale-pascal-id',
          docsScheduleMark: 'W-104',
          bimIfcGuid: '3x9abc',
        },
      },
    } as unknown as SceneNodes

    const swapped = catalogAgentOperations.catalog_swap_sku(sceneWithHostMeta, {
      nodeId: createdNode.id,
      newSku: 'HB-B36-SHK',
    })
    const hbRec = getSkuByCode('HB-B36-SHK')!
    const nextMeta = (swapped.changes.update![0]!.data as { metadata: Record<string, unknown> }).metadata
    expect(nextMeta.docsScheduleMark).toBe('W-104')
    expect(nextMeta.bimIfcGuid).toBe('3x9abc')
    expect(nextMeta.manufacturer).toBe(hbRec.manufacturer)
    expect(nextMeta.dimensionsMm).toEqual([...hbRec.dimensionsMm])
    expect(nextMeta.pascalSkuId).toBeUndefined()
  })

  test('CAT-B5: cloneIsolatedTemplate ref-counts cloned Textures across cloned Materials and disposes on last owner', () => {
    const template = new Group()
    const srcSharedTex = new Texture()
    const srcUniqueTex = new Texture()
    // Mat A uses srcSharedTex in BOTH roughnessMap and metalnessMap (glTF packed ORM) + srcUniqueTex in map
    const matA = new MeshStandardMaterial({
      map: srcUniqueTex,
      roughnessMap: srcSharedTex,
      metalnessMap: srcSharedTex,
    })
    // Mat B shares srcSharedTex in roughnessMap
    const matB = new MeshStandardMaterial({
      roughnessMap: srcSharedTex,
    })
    template.add(new Mesh(new BoxGeometry(1, 1, 1), matA))
    template.add(new Mesh(new BoxGeometry(1, 1, 1), matB))

    const clone = cloneIsolatedTemplate(template)
    const meshA = clone.children[0] as Mesh
    const meshB = clone.children[1] as Mesh
    const clonedMatA = meshA.material as MeshStandardMaterial
    const clonedMatB = meshB.material as MeshStandardMaterial

    expect(clonedMatA).not.toBe(matA)
    expect(clonedMatB).not.toBe(matB)
    expect(clonedMatA.roughnessMap).toBe(clonedMatA.metalnessMap)
    expect(clonedMatA.roughnessMap).toBe(clonedMatB.roughnessMap)
    expect(clonedMatA.roughnessMap).not.toBe(srcSharedTex)

    let sharedDisposed = 0
    let uniqueDisposed = 0
    clonedMatA.roughnessMap!.addEventListener('dispose', () => {
      sharedDisposed += 1
    })
    clonedMatA.map!.addEventListener('dispose', () => {
      uniqueDisposed += 1
    })

    // Disposing Mat A disposes its unique map immediately, while keeping shared ORM texture alive for Mat B
    clonedMatA.dispose()
    expect(uniqueDisposed).toBe(1)
    expect(sharedDisposed).toBe(0)

    // Disposing Mat B releases the last reference and disposes shared ORM texture once
    clonedMatB.dispose()
    expect(sharedDisposed).toBe(1)

    // Repeated dispose calls do not double-fire texture disposal
    clonedMatB.dispose()
    expect(sharedDisposed).toBe(1)
  })

  test('CAT-B6: buildCatalogBom counts placed assembly units (not exploded bf/piece counts) in itemCount', () => {
    const foam = catalogAgentOperations.catalog_forge_custom_item(
      BASE_SCENE,
      { recipeId: 'surfaces-insulation-spray-foam-bay', quantity: 1 },
      CTX,
    )
    const scene1 = { ...BASE_SCENE, [foam.result.nodeId]: foam.changes.create![0]!.node } as unknown as SceneNodes
    const pergola = catalogAgentOperations.catalog_forge_custom_item(
      scene1,
      { recipeId: 'outdoor-cedar-pergola', quantity: 1 },
      CTX,
    )
    const scene2 = { ...scene1, [pergola.result.nodeId]: pergola.changes.create![0]!.node } as unknown as SceneNodes
    const win = catalogAgentOperations.catalog_place_sku(
      scene2,
      { sku: 'AND-400-TW3050', quantity: 2 },
      CTX,
    )
    const scene3 = { ...scene2, [win.result.nodeId]: win.changes.create![0]!.node } as unknown as SceneNodes

    const bom = buildCatalogBom(scene3 as never)
    // 1 foam bay + 1 pergola + 2 windows = 4 placed units (even though exploded material quantities exceed 50+)
    expect(bom.itemCount).toBe(4)
    const totalLineQty = bom.lines.reduce((s, l) => s + l.quantity, 0)
    expect(totalLineQty).toBeGreaterThan(40)
  })

  test('CAT-B7: findDoorwayClearanceConflict projects unrotated OBB onto diagonal walls, honors wallId, and walks wall ancestors', () => {
    // 45-degree diagonal wall from (0, 0) to (10, -10); door at alongT = 5 -> center (3.5355, -3.5355)
    // Normal n = (-uz, ux) = (0.7071, 0.7071)
    const invSqrt2 = Math.SQRT1_2
    const doorCx = 5 * invSqrt2
    const doorCz = -5 * invSqrt2
    const diagScene = {
      level_1: { id: 'level_1', type: 'level', parentId: null },
      level_2: { id: 'level_2', type: 'level', parentId: null },
      zone_1: { id: 'zone_1', type: 'zone', parentId: 'level_1' },
      wall_diag: {
        id: 'wall_diag',
        type: 'wall',
        parentId: 'zone_1',
        start: [0, 0] as const,
        end: [10 * invSqrt2, -10 * invSqrt2] as const,
        height: 2.8,
      },
      door_diag: {
        id: 'door_diag',
        type: 'door',
        parentId: null,
        wallId: 'wall_diag',
        name: 'Diagonal Patio Door',
        position: [5, 0, 0] as const,
        width: 0.9,
        height: 2.1,
      },
    }

    // Long thin 2.4m x 0.2m bench placed 1.25m perpendicular from diagonal door, rotated 45 deg PARALLEL to wall:
    // True halfPerp = 0.10m -> perpLimit = 0.92 + 0.10 = 1.02m < 1.25m -> CLEAR!
    // (Old pre-rotated AABB gave rotW = rotD = 1.838m -> halfPerp = 1.30m -> perpLimit = 2.22m -> FALSE CONFLICT!)
    const px = doorCx + invSqrt2 * 1.25
    const pz = doorCz + invSqrt2 * 1.25
    expect(findDoorwayClearanceConflict(diagScene, 'level_1', px, pz, 2.4, 0.2, 0, Math.PI / 4)).toBeNull()

    // Rotated perpendicular to diagonal wall (-45 deg): halfPerp = 1.20m -> perpLimit = 2.12m > 1.25m -> CONFLICT!
    const hit = findDoorwayClearanceConflict(diagScene, 'level_1', px, pz, 2.4, 0.2, 0, -Math.PI / 4)
    expect(hit?.doorId).toBe('door_diag')

    // Different level (level_2) ignores level_1's nested zone wall door
    expect(findDoorwayClearanceConflict(diagScene, 'level_2', doorCx, doorCz, 1.0, 1.0, 0, 0)).toBeNull()
  })

  test('CAT-B8: activeLevelOf validates node type & sorts levels; searchRecipes(limit<=0) returns []; catalog_list_recipes validates inputs', () => {
    const multiLevelNodes = {
      wall_sel: { id: 'wall_sel', type: 'wall', parentId: 'lvl_upper' },
      lvl_upper: { id: 'lvl_upper', type: 'level', level: 2, parentId: null },
      lvl_ground: { id: 'lvl_ground', type: 'level', level: 0, parentId: null },
      lvl_bsmt: { id: 'lvl_bsmt', type: 'level', level: -1, parentId: null },
    } as unknown as Record<string, never>

    expect(activeLevelOf(multiLevelNodes, 'wall_sel')).toBe('lvl_bsmt')
    expect(activeLevelOf(multiLevelNodes, 'lvl_upper')).toBe('lvl_upper')

    expect(searchRecipes({ limit: 0 })).toEqual([])
    expect(searchRecipes({ limit: -5 })).toEqual([])
    expect(searchRecipes({ limit: Number.NaN })).toEqual([])

    const defaultList = catalogAgentOperations.catalog_list_recipes(BASE_SCENE, {})
    expect(defaultList.result.count).toBe(30)
    expect(() => catalogAgentOperations.catalog_list_recipes(BASE_SCENE, { limit: 0 })).toThrow(/1 and 118/i)
    expect(() => catalogAgentOperations.catalog_list_recipes(BASE_SCENE, { limit: 119 })).toThrow(/1 and 118/i)
    expect(() => catalogAgentOperations.catalog_list_recipes(BASE_SCENE, { trade: 'bogus' })).toThrow(/trade/i)
    expect(() =>
      catalogAgentOperations.catalog_list_recipes(BASE_SCENE, { buildMode: 'prefab' as 'manufactured' }),
    ).toThrow(/buildMode/i)
  })

  test('CAT-O1..O6: pergola 14/16ft rafters, pooled coverage math, param clamping, proxy bounds, MEP ports, URL/Zod guards, and UI cards', async () => {
    // CAT-O1: 13.0ft (3962mm <= 4000mm schema max) and 15ft (4572mm) pergolas order 14' and 16' rafters; <=0 param falls back cleanly
    const perg14 = computeSiteBuiltMaterials('outdoor-cedar-pergola', { perg_d: 3962, perg_w: 0 }, 1)
    expect(perg14.lines.some((l) => l.sku === 'WRC-2X8-14')).toBe(true)
    const perg16 = computeSiteBuiltMaterials('outdoor-cedar-pergola', { perg_d: 4572 }, 1)
    expect(perg16.lines.some((l) => l.sku === 'WRC-2X8-16')).toBe(true)

    // Phase 4 Convergence: multi-pass encoded dot segments (%252e, %2f.%2f) rejected across URL helpers & resolveSkuModelUrl
    expect(isSafeAssetBaseUrl('/assets/%252e/skus/')).toBe(false)
    expect(isSafeAssetBaseUrl('/assets%2f.%2fskus/')).toBe(false)
    expect(isSafeHttpUrl('https://example.com/a/%252e/b')).toBe(false)
    expect(isSafeHttpUrl('https://example.com/a%2f.%2fb')).toBe(false)
    const sampleRec = searchSkus({ limit: 1 })[0]!
    expect(() => resolveSkuModelUrl({ ...sampleRec, modelPath: './%2e/evil.glb' })).toThrow(/unsafe/i)

    // Phase 4 Convergence: catalog_configure_source with DEFAULT_ASSET_BASE_URL clears assetBaseUrlOverride to undefined
    const placedForReset = catalogAgentOperations.catalog_place_sku(
      BASE_SCENE,
      {
        sku: sampleRec.sku,
        assetBaseUrlOverride: 'https://cdn.example.com/skus/',
      },
      { activeLevelId: null },
    )
    const sceneWithOverride = {
      ...BASE_SCENE,
      [placedForReset.result.nodeId]: placedForReset.changes.create![0]!.node,
    }
    const resetRes = catalogAgentOperations.catalog_configure_source(sceneWithOverride, {
      assetBaseUrl: '/assets/skus/',
      applyToExistingNodes: true,
    })
    expect(resetRes.changes.update).toHaveLength(1)
    expect((resetRes.changes.update![0]!.data as Record<string, unknown>).assetBaseUrlOverride).toBeUndefined()

    // Pooled coverage across mult: 10 small 600x600mm drywall bays (~50 sq ft total) need 1 pail of mud (400 sq ft), not 10
    const pooledDrywall = computeSiteBuiltMaterials('surfaces-drywall-finish-stack', { panel_w: 600, panel_h: 600 }, 10)
    const mudLine = pooledDrywall.lines.find((l) => l.sku === 'USG-PLUS3-45GAL')!
    expect(mudLine.quantity).toBe(1)

    // sanitizeRecipeParams rejects prototype keys & clamps out-of-range values
    const pergRecipe = getRecipeById('outdoor-cedar-pergola')!
    const sanitized = sanitizeRecipeParams(pergRecipe, {
      perg_w: 999999,
      rafters: -20,
      evil_extra: 42,
    })
    expect(sanitized.perg_w).toBe(pergRecipe.parameterSchema.perg_w!.max)
    expect(sanitized.rafters).toBe(pergRecipe.parameterSchema.rafters!.min)
    expect('evil_extra' in sanitized).toBe(false)

    // CAT-O2: estimateRecipeBoundsMm accurate proxy bounds
    expect(estimateRecipeBoundsMm(getRecipeById('door-garage-opener')!, getRecipeById('door-garage-opener')!.defaultParams)[2]).toBeGreaterThan(3000)
    expect(estimateRecipeBoundsMm(getRecipeById('door-garage-safety-sensors')!, getRecipeById('door-garage-safety-sensors')!.defaultParams)).toEqual([3590, 232, 120])
    expect(estimateRecipeBoundsMm(getRecipeById('door-sliding-barn')!, { door_w: 965, door_h: 2134, track_w: 1830 })).toEqual([1830, 2284, 78])
    expect(estimateRecipeBoundsMm(getRecipeById('plumbing-pex-manifold')!, { ports: 6, port_pitch: 38, trunk_d: 32, branch_d: 16 })).toEqual([260, 80, 64])
    expect(estimateRecipeBoundsMm(getRecipeById('structural-base-plate')!, getRecipeById('structural-base-plate')!.defaultParams)).toEqual([200, 154, 200])
    expect(estimateRecipeBoundsMm(getRecipeById('plumbing-ansi-flange')!, getRecipeById('plumbing-ansi-flange')!.defaultParams)[2]).toBe(152)
    expect(estimateRecipeBoundsMm(getRecipeById('surfaces-chevron-flooring')!, getRecipeById('surfaces-chevron-flooring')!.defaultParams)).toEqual([600, 28, 600])
    expect(estimateRecipeBoundsMm(getRecipeById('surfaces-standing-seam-roof')!, getRecipeById('surfaces-standing-seam-roof')!.defaultParams)).toEqual([600, 54, 600])

    // CAT-O3: MEP-only ports (diameter: 2 inches + system), customDimensionsMm priority, snapProfile: 'item'
    expect(catalogSkuItemRenderDefinition.snapProfile).toBe('item')
    expect(getCatalogSkuItemPorts(CatalogSkuItemNode.parse({ sku: 'AND-400-TW3050' }))).toEqual([])
    const whPorts = getCatalogSkuItemPorts(CatalogSkuItemNode.parse({ sku: 'AOS-GCR50' }))
    expect(whPorts.length).toBe(1)
    expect(whPorts[0]?.diameter).toBe(2)
    expect(whPorts[0]?.system).toBe('plumbing')

    const customSizedNode = CatalogSkuItemNode.parse({
      sku: 'AND-400-TW3050',
      customDimensionsMm: [1500, 1800, 220],
    })
    expect(buildCatalogSkuItemGeometry(customSizedNode).userData.dimensionsMeters).toEqual([1.5, 1.8, 0.22])

    // CAT-O4: >3-pass nested % encoding, dot segments, whitespace, null overrides, Zod trim + annotations + name grounding
    expect(isSafeAssetBaseUrl('/assets/%2525252e%2525252e/etc/')).toBe(false)
    expect(isSafeAssetBaseUrl('/assets/./skus/')).toBe(false)
    expect(isSafeAssetBaseUrl('./')).toBe(false)
    expect(isSafeAssetBaseUrl('/assets/my skus/')).toBe(false)
    expect(validateCustomRecipeParams(pergRecipe, null as never).ok).toBe(false)
    expect(validateCustomRecipeParams(pergRecipe, [] as never).ok).toBe(false)

    for (const tool of catalogAgentTools.tools) {
      expect(tool.annotations).toBeDefined()
      expect(typeof tool.annotations?.readOnlyHint).toBe('boolean')
      expect(typeof tool.annotations?.destructiveHint).toBe('boolean')
      expect(typeof tool.annotations?.idempotentHint).toBe('boolean')
      expect(typeof tool.annotations?.openWorldHint).toBe('boolean')
    }
    const placeTool = catalogAgentTools.tools.find((t) => t.name === 'catalog_place_sku')!
    const placeSchema = z.object(placeTool.input as Record<string, z.ZodTypeAny>)
    expect(() => placeSchema.parse({ sku: '     ' })).toThrow()

    expect(() =>
      catalogAgentOperations.catalog_register_real_sku(
        BASE_SCENE,
        {
          sku: 'VIEGA-777',
          manufacturer: 'Viega',
          retailChannel: 'Ferguson Plumbing Supply',
          recipeId: 'plumbing-pex-manifold',
          name: 'TBD',
          unitPriceOverrideUsd: 250,
        },
        CTX,
      ),
    ).toThrow(/name/i)

    // CAT-O5: UI SSR checks for ChatCard error/code, Inspector 'On-demand', ScheduleView unknownNodeIds & markup/tax, and world elevation
    const errHtml = renderToStaticMarkup(
      createElement(CatalogChatCard, {
        toolName: 'catalog_forge_custom_item',
        input: {},
        state: 'error',
        output: { error: 'Real SKU required', code: 'manufactured_sku_required' },
        actions: { openView: () => {}, select: () => {}, send: () => {} },
      }),
    )
    expect(errHtml).toContain('manufactured_sku_required')
    expect(errHtml).toContain('Real SKU required')

    const rtZeroBytes = registerRuntimeSku({
      ...getSkuByCode('AND-400-TW3050')!,
      sku: 'ZERO-BYTES-SKU',
      slug: 'sku-zero-bytes',
      glbBytes: 0,
      triangles: 0,
      modelPath: './sku-zero-bytes.glb',
    })
    const inspHtml = renderToStaticMarkup(
      createElement(CatalogInspectorCard, {
        node: { id: 'catsku_z', type: 'catalog:sku-item', sku: rtZeroBytes.sku } as never,
      }),
    )
    expect(inspHtml).toContain('On-demand')
    expect(inspHtml).not.toContain('0.0 KB')

    const schedHtml = renderToStaticMarkup(
      createElement<CatalogScheduleViewProps>(CatalogScheduleView, {
        nodesOverride: {
          catsku_ok: { id: 'catsku_ok', type: 'catalog:sku-item', sku: 'AND-400-TW3050', quantity: 1 },
          catsku_bad: { id: 'catsku_bad', type: 'catalog:sku-item', sku: 'MISSING-SKU-999', quantity: 1 },
        },
        markupPctOverride: 15,
        salesTaxPctOverride: 8,
      }),
    )
    expect(schedHtml).toContain('catsku_bad')
    expect(schedHtml).toContain('Markup (15%)')
    expect(schedHtml).toContain('Sales Tax (8%)')

    const stackedNodes = {
      bldg_1: { id: 'bldg_1', type: 'building', position: [0, 1.2, 0], children: ['lvl_0', 'lvl_1'] },
      lvl_0: { id: 'lvl_0', type: 'level', parentId: 'bldg_1', level: 0, baseElevation: 0, height: 3.0 },
      lvl_1: { id: 'lvl_1', type: 'level', parentId: 'bldg_1', level: 1, baseElevation: 0.2, height: 2.8 },
    } as unknown as Record<string, never>
    expect(resolveLevelWorldElevationM(stackedNodes, 'lvl_0')).toBeCloseTo(1.2, 3)
    expect(resolveLevelWorldElevationM(stackedNodes, 'lvl_1')).toBeCloseTo(4.4, 3)

    // Ensure registerRealWorldSkuOnBridge also blocks cross-origin modelUrl
    await expect(
      registerRealWorldSkuOnBridge(
        'http://127.0.0.1:4895',
        {
          sku: 'VIEGA-888',
          manufacturer: 'Viega',
          retailChannel: 'Ferguson Plumbing Supply',
          recipeId: 'plumbing-pex-manifold',
        },
        (async () =>
          new Response(
            JSON.stringify({
              ok: true,
              data: {
                registered: true,
                updated: false,
                record: { sku: 'VIEGA-888', slug: 'sku-viega-888' },
                modelPath: './sku-viega-888.glb',
                modelUrl: 'https://evil.example/sku.glb',
                dimensionsMm: [260, 80, 64],
                glbBytes: 500,
                kb: 0.5,
                triangles: 20,
                elapsedMs: 5,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )) as unknown as typeof fetch,
      ),
    ).rejects.toThrow(/cross-origin/i)
  })
})
