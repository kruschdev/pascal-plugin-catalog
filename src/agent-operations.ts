/**
 * Pure Headless Agent Operations (`@kruschdev/pascal-plugin-catalog/agent-operations`).
 * Zero Three.js, React, viewer, or editor imports (verified by `bun run check:render`).
 */

import type { AnyNode } from '@pascal-app/core'
import type { AgentContext, AgentOperations, SceneNodes } from '@pascal-app/core/agent-operations'
import { refuse } from '@pascal-app/core/agent-tools'
import {
  type CatalogBomResult,
  type CatalogRecipeRecord,
  type CatalogSceneNodeLike,
  type CatalogSkuRecord,
  type SiteBuiltMaterialTakeoff,
  buildCatalogBom,
  computeSiteBuiltMaterials,
  estimateRecipeBoundsMm,
  findDoorwayClearanceConflict,
  formatCatalogBomCsv,
  getCatalogFacets,
  getRecipeById,
  getSkuByCode,
  isBuiltinSkuCode,
  isSafeAssetBaseUrl,
  isSafeHttpUrl,
  registerRuntimeSku,
  resolveDefaultMountElevationM,
  resolveLevelCeilingHeightM,
  resolveSkuBoundsMeters,
  resolveSkuModelUrl,
  sanitizeAssetBaseUrl,
  searchRecipes,
  searchSkus,
  validateCustomRecipeParams,
} from './catalog'

function asRecord(nodes: SceneNodes): Readonly<Record<string, CatalogSceneNodeLike>> {
  return nodes as unknown as Readonly<Record<string, CatalogSceneNodeLike>>
}

function resolveLevelId(nodes: SceneNodes, requested: string | undefined, ctx: AgentContext): string | null {
  if (requested && nodes[requested]) return requested
  if (ctx.activeLevelId && nodes[ctx.activeLevelId]) return ctx.activeLevelId
  for (const n of Object.values(nodes)) {
    if ((n as { type?: string }).type === 'level') return (n as { id: string }).id
  }
  return null
}

function deterministicId(prefix: string, nodes: SceneNodes): string {
  let idx = 1
  while (nodes[`${prefix}_${idx}`]) idx += 1
  return `${prefix}_${idx}`
}

export type CatalogOpChanges = {
  create?: Array<{ node: AnyNode; parentId: string }>
  update?: Array<{ id: string; data: Partial<AnyNode> }>
  delete?: string[]
}

interface ForgeCustomItemInput {
  recipeId: string
  name?: string
  sku?: string
  manufacturer?: string
  retailChannel?: string
  csiDivision?: string
  unitOfMeasure?: string
  specUrl?: string
  params?: Record<string, number>
  customModelUrl?: string
  customDimensionsMm?: [number, number, number]
  levelId?: string
  position?: [number, number, number]
  rotation?: number
  quantity?: number
  roomName?: string
  unitPriceOverrideUsd?: number
  notes?: string
}

interface ForgeCustomItemOutput {
  result: {
    nodeId: string
    levelId: string
    sku: string
    recipeId: string
    buildMode: 'manufactured' | 'site-built'
    manufacturer: string
    retailChannel: string
    trade: string
    name: string
    params: Record<string, number>
    dimensionsMm: readonly [number, number, number]
    modelUrl: string | null
    materialTakeoff?: SiteBuiltMaterialTakeoff
  }
  changes: CatalogOpChanges
}

const PLACEHOLDER_GROUNDING_RE = /^(?:tbd|n\/a|na|none|null|unknown|generic|custom|placeholder|test)$/i

function isRealGroundingValue(val: string, minLen: number): boolean {
  const trimmed = val.trim()
  return trimmed.length >= minLen && !PLACEHOLDER_GROUNDING_RE.test(trimmed)
}

function executeForgeCustomItem(
  nodes: SceneNodes,
  input: ForgeCustomItemInput,
  ctx: AgentContext,
): ForgeCustomItemOutput {
  const recipe = getRecipeById(input.recipeId)
  if (!recipe) {
    refuse(
      'recipe_not_found',
      `Parametric recipe "${input.recipeId}" was not found. Run catalog_list_recipes first.`,
    )
  }
  const levelId = resolveLevelId(nodes, input.levelId, ctx)
  if (!levelId) {
    refuse('level_not_found', 'No building level found in scene to host item.')
  }

  const buildMode = recipe.buildMode
  const trimmedSku = input.sku?.trim() || ''
  const trimmedMfr = input.manufacturer?.trim() || ''
  const trimmedChannel = input.retailChannel?.trim() || ''

  // Enforce real-world grounding: manufactured templates MUST carry real Brand + SKU + Supply House
  if (buildMode === 'manufactured') {
    if (
      !isRealGroundingValue(trimmedSku, 3) ||
      !isRealGroundingValue(trimmedMfr, 2) ||
      !isRealGroundingValue(trimmedChannel, 3)
    ) {
      refuse(
        'manufactured_sku_required',
        `Recipe "${recipe.id}" is a manufactured product and requires real-world grounding: provide a real sku (MPN/part #), manufacturer (brand), and retailChannel (e.g. "Ferguson Plumbing Supply", "Graybar", "ABC Supply"), or use catalog_register_real_sku.`,
      )
    }
  }

  // Prevent colliding with an existing built-in catalog SKU code (which would hijack BOM resolution)
  if (trimmedSku && isBuiltinSkuCode(trimmedSku)) {
    refuse(
      'sku_already_exists',
      `SKU "${trimmedSku}" already exists in the built-in catalog. Use catalog_place_sku to place it instead of overriding it as a custom item.`,
    )
  }

  let safeSpecUrl: string | undefined
  if (input.specUrl !== undefined && input.specUrl.trim() !== '') {
    if (!isSafeHttpUrl(input.specUrl)) {
      refuse('invalid_spec_url', 'specUrl must be a valid http:// or https:// URL.')
    }
    safeSpecUrl = input.specUrl.trim()
  }

  const paramCheck = validateCustomRecipeParams(recipe, input.params ?? {})
  if (!paramCheck.ok) {
    refuse('invalid_params', paramCheck.error)
  }

  let position: [number, number, number] = [0, 0, 0]
  if (input.position !== undefined) {
    if (
      !Array.isArray(input.position) ||
      input.position.length !== 3 ||
      !input.position.every((n) => typeof n === 'number' && Number.isFinite(n))
    ) {
      refuse('invalid_input', 'position must be a 3-tuple of finite numbers [x, y, z].')
    }
    position = [input.position[0], input.position[1], input.position[2]]
  }
  let rotation = 0
  if (input.rotation !== undefined) {
    if (typeof input.rotation !== 'number' || !Number.isFinite(input.rotation)) {
      refuse('invalid_input', 'rotation must be a finite number in radians.')
    }
    rotation = input.rotation
  }
  let quantity = 1
  if (input.quantity !== undefined) {
    if (typeof input.quantity !== 'number' || !Number.isFinite(input.quantity) || input.quantity < 1 || input.quantity > 500) {
      refuse('invalid_input', 'quantity must be a finite integer between 1 and 500.')
    }
    quantity = Math.round(input.quantity)
  }
  let unitPriceOverrideUsd: number | undefined
  if (input.unitPriceOverrideUsd !== undefined) {
    if (
      typeof input.unitPriceOverrideUsd !== 'number' ||
      !Number.isFinite(input.unitPriceOverrideUsd) ||
      input.unitPriceOverrideUsd < 0
    ) {
      refuse('invalid_input', 'unitPriceOverrideUsd must be a finite non-negative number.')
    }
    unitPriceOverrideUsd = input.unitPriceOverrideUsd
  }
  let customModelUrl: string | undefined
  if (input.customModelUrl !== undefined && input.customModelUrl.trim() !== '') {
    if (!isSafeAssetBaseUrl(input.customModelUrl)) {
      refuse(
        'invalid_asset_base_url',
        'customModelUrl must be a safe relative path or http(s) URL without traversal.',
      )
    }
    customModelUrl = input.customModelUrl.trim()
  }

  let dimsMm: readonly [number, number, number]
  if (input.customDimensionsMm !== undefined) {
    if (
      !Array.isArray(input.customDimensionsMm) ||
      input.customDimensionsMm.length !== 3 ||
      !input.customDimensionsMm.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)
    ) {
      refuse('invalid_input', 'customDimensionsMm must be 3 positive finite numbers [w, h, d] in mm.')
    }
    dimsMm = [
      Math.round(input.customDimensionsMm[0]),
      Math.round(input.customDimensionsMm[1]),
      Math.round(input.customDimensionsMm[2]),
    ]
  } else {
    dimsMm = estimateRecipeBoundsMm(recipe, paramCheck.params)
  }

  const id = deterministicId('catsku', nodes)
  const resolvedSku =
    buildMode === 'manufactured'
      ? trimmedSku
      : trimmedSku || `SITEBUILT-${recipe.id.toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 24)}-${id.replace(/^catsku_/, '')}`
  const resolvedMfr = buildMode === 'manufactured' ? trimmedMfr : 'Site-Built Assembly'
  const resolvedChannel = buildMode === 'manufactured' ? trimmedChannel : 'Raw Materials Takeoff'
  const displayName =
    input.name?.trim() ||
    (buildMode === 'manufactured'
      ? `${resolvedMfr} ${resolvedSku} (${recipe.defaultName})`
      : `${recipe.defaultName} (Site-Built)`)
  const roomName = input.roomName?.trim() || 'Unassigned'
  const materialTakeoff =
    buildMode === 'site-built' ? computeSiteBuiltMaterials(recipe.id, paramCheck.params, quantity) : undefined

  const node = {
    object: 'node',
    id,
    type: 'catalog:sku-item',
    parentId: levelId,
    visible: true,
    metadata: {
      manufacturer: resolvedMfr,
      retailChannel: resolvedChannel,
      trade: recipe.trade,
      recipeId: recipe.id,
      buildMode,
      ...(safeSpecUrl ? { specUrl: safeSpecUrl } : {}),
    },
    name: displayName,
    sku: resolvedSku,
    position,
    rotation,
    quantity,
    roomName,
    ...(unitPriceOverrideUsd !== undefined ? { unitPriceOverrideUsd } : {}),
    ...(customModelUrl ? { customModelUrl } : {}),
    customDimensionsMm: [...dimsMm],
    customRecipeId: recipe.id,
    customTrade: recipe.trade,
    customParams: paramCheck.params,
    customManufacturer: resolvedMfr,
    customRetailChannel: resolvedChannel,
    ...(input.csiDivision?.trim() ? { customCsiDivision: input.csiDivision.trim() } : {}),
    ...(input.unitOfMeasure?.trim() ? { customUnitOfMeasure: input.unitOfMeasure.trim() } : {}),
    ...(safeSpecUrl ? { customSpecUrl: safeSpecUrl } : {}),
    customBuildMode: buildMode,
    notes: input.notes ?? '',
  }

  return {
    result: {
      nodeId: id,
      levelId,
      sku: resolvedSku,
      recipeId: recipe.id,
      buildMode,
      manufacturer: resolvedMfr,
      retailChannel: resolvedChannel,
      trade: recipe.trade,
      name: displayName,
      params: paramCheck.params,
      dimensionsMm: dimsMm,
      modelUrl: customModelUrl ?? null,
      ...(materialTakeoff ? { materialTakeoff } : {}),
    },
    changes: {
      create: [{ node: node as unknown as AnyNode, parentId: levelId }],
    },
  }
}

export const catalogAgentOperations = {
  catalog_search_skus: (
    _nodes: SceneNodes,
    input: {
      query?: string
      trade?: string
      manufacturer?: string
      department?: string
      recipeId?: string
      csiPrefix?: string
      pascalSkuId?: string
      maxPriceUsd?: number
      limit?: number
    },
  ): {
    result: {
      count: number
      facets: ReturnType<typeof getCatalogFacets>
      skus: CatalogSkuRecord[]
    }
    changes: CatalogOpChanges
  } => {
    const skus = searchSkus(input)
    return {
      result: {
        count: skus.length,
        facets: getCatalogFacets(),
        skus,
      },
      changes: {},
    }
  },

  catalog_place_sku: (
    nodes: SceneNodes,
    input: {
      sku: string
      levelId?: string
      position?: [number, number, number]
      rotation?: number
      quantity?: number
      roomName?: string
      name?: string
      unitPriceOverrideUsd?: number
      assetBaseUrlOverride?: string
      notes?: string
    },
    ctx: AgentContext,
  ): {
    result: {
      nodeId: string
      levelId: string
      sku: string
      manufacturer: string
      name: string
      dimensionsMeters: readonly [number, number, number]
      modelUrl: string
      estUnitPriceUsd: number
      doorwayWarning?: string
    }
    changes: CatalogOpChanges
  } => {
    const rec = getSkuByCode(input.sku)
    if (!rec) {
      refuse('sku_not_found', `SKU "${input.sku}" was not found in the 606-SKU catalog. Run catalog_search_skus first.`)
    }
    const levelId = resolveLevelId(nodes, input.levelId, ctx)
    if (!levelId) {
      refuse('level_not_found', 'No building level found in scene to host catalog SKU item.')
    }

    const id = deterministicId('catsku', nodes)
    const boundsMeters = resolveSkuBoundsMeters(rec)
    const rawNodes = nodes as unknown as Readonly<Record<string, Record<string, unknown>>>
    const ceilingHeightM = resolveLevelCeilingHeightM(rawNodes, levelId)
    const defaultMountY = resolveDefaultMountElevationM(rec.recipeId, boundsMeters[1], ceilingHeightM)
    let position: [number, number, number] = [0, defaultMountY, 0]
    if (input.position !== undefined) {
      if (
        !Array.isArray(input.position) ||
        input.position.length !== 3 ||
        !input.position.every((n) => typeof n === 'number' && Number.isFinite(n))
      ) {
        refuse('invalid_input', 'position must be a 3-tuple of finite numbers [x, y, z].')
      }
      position = [input.position[0], input.position[1], input.position[2]]
    }
    const doorwayConflict = findDoorwayClearanceConflict(
      rawNodes,
      levelId,
      position[0],
      position[2],
      boundsMeters[0],
      boundsMeters[2],
      position[1],
    )
    let rotation = 0
    if (input.rotation !== undefined) {
      if (typeof input.rotation !== 'number' || !Number.isFinite(input.rotation)) {
        refuse('invalid_input', 'rotation must be a finite number in radians.')
      }
      rotation = input.rotation
    }
    let quantity = 1
    if (input.quantity !== undefined) {
      if (typeof input.quantity !== 'number' || !Number.isFinite(input.quantity) || input.quantity < 1 || input.quantity > 500) {
        refuse('invalid_input', 'quantity must be a finite integer between 1 and 500.')
      }
      quantity = Math.round(input.quantity)
    }
    let unitPriceOverrideUsd: number | undefined
    if (input.unitPriceOverrideUsd !== undefined) {
      if (
        typeof input.unitPriceOverrideUsd !== 'number' ||
        !Number.isFinite(input.unitPriceOverrideUsd) ||
        input.unitPriceOverrideUsd < 0
      ) {
        refuse('invalid_input', 'unitPriceOverrideUsd must be a finite non-negative number.')
      }
      unitPriceOverrideUsd = input.unitPriceOverrideUsd
    }
    let assetBaseUrlOverride: string | undefined
    if (input.assetBaseUrlOverride !== undefined && input.assetBaseUrlOverride.trim() !== '') {
      if (!isSafeAssetBaseUrl(input.assetBaseUrlOverride)) {
        refuse(
          'invalid_asset_base_url',
          'assetBaseUrlOverride must be a safe relative path (/assets/...) or http(s) URL without traversal.',
        )
      }
      assetBaseUrlOverride = sanitizeAssetBaseUrl(input.assetBaseUrlOverride)
    }
    const roomName = input.roomName?.trim() || 'Unassigned'
    const name = input.name?.trim() || rec.name

    const node = {
      object: 'node',
      id,
      type: 'catalog:sku-item',
      parentId: levelId,
      visible: true,
      metadata: {
        manufacturer: rec.manufacturer,
        csiDivision: rec.csiDivision,
        trade: rec.trade,
        recipeId: rec.recipeId,
        ...(rec.pascalSkuId ? { pascalSkuId: rec.pascalSkuId } : {}),
      },
      name,
      sku: rec.sku,
      position,
      rotation,
      quantity,
      roomName,
      ...(unitPriceOverrideUsd !== undefined ? { unitPriceOverrideUsd } : {}),
      ...(assetBaseUrlOverride ? { assetBaseUrlOverride } : {}),
      notes: input.notes ?? '',
    }

    return {
      result: {
        nodeId: id,
        levelId,
        sku: rec.sku,
        manufacturer: rec.manufacturer,
        name,
        dimensionsMeters: boundsMeters,
        modelUrl: resolveSkuModelUrl(rec, { assetBaseUrl: assetBaseUrlOverride }),
        estUnitPriceUsd: unitPriceOverrideUsd ?? rec.estUnitPriceUsd,
        ...(doorwayConflict
          ? {
              doorwayWarning: `Placed within ${doorwayConflict.distanceM}m of "${doorwayConflict.doorName}" doorway swing.`,
            }
          : {}),
      },
      changes: {
        create: [{ node: node as unknown as AnyNode, parentId: levelId }],
      },
    }
  },

  catalog_swap_sku: (
    nodes: SceneNodes,
    input: {
      nodeId: string
      newSku: string
      quantity?: number
      unitPriceOverrideUsd?: number
      roomName?: string
    },
  ): {
    result: {
      nodeId: string
      previousSku: string
      newSku: string
      manufacturer: string
      name: string
      dimensionsMeters: readonly [number, number, number]
    }
    changes: CatalogOpChanges
  } => {
    const existing = asRecord(nodes)[input.nodeId]
    if (!existing || existing.type !== 'catalog:sku-item') {
      refuse('node_not_found', `Placed catalog:sku-item node "${input.nodeId}" was not found.`)
    }
    const rec = getSkuByCode(input.newSku)
    if (!rec) {
      refuse('sku_not_found', `Replacement SKU "${input.newSku}" was not found in the catalog.`)
    }

    const patch: Record<string, unknown> = {
      sku: rec.sku,
      name: rec.name,
      metadata: {
        manufacturer: rec.manufacturer,
        csiDivision: rec.csiDivision,
        trade: rec.trade,
        recipeId: rec.recipeId,
        ...(rec.pascalSkuId ? { pascalSkuId: rec.pascalSkuId } : {}),
      },
    }
    if (input.quantity !== undefined) {
      if (typeof input.quantity !== 'number' || !Number.isFinite(input.quantity) || input.quantity < 1 || input.quantity > 500) {
        refuse('invalid_input', 'quantity must be a finite integer between 1 and 500.')
      }
      patch.quantity = Math.round(input.quantity)
    }
    if (input.unitPriceOverrideUsd !== undefined) {
      if (
        typeof input.unitPriceOverrideUsd !== 'number' ||
        !Number.isFinite(input.unitPriceOverrideUsd) ||
        input.unitPriceOverrideUsd < 0
      ) {
        refuse('invalid_input', 'unitPriceOverrideUsd must be a finite non-negative number.')
      }
      patch.unitPriceOverrideUsd = input.unitPriceOverrideUsd
    } else if (existing.unitPriceOverrideUsd !== undefined) {
      // Clear stale price override from previous SKU when swapping brands/sizes
      patch.unitPriceOverrideUsd = undefined
    }
    if (typeof input.roomName === 'string' && input.roomName.trim()) {
      patch.roomName = input.roomName.trim()
    }

    return {
      result: {
        nodeId: input.nodeId,
        previousSku: String(existing.sku ?? ''),
        newSku: rec.sku,
        manufacturer: rec.manufacturer,
        name: rec.name,
        dimensionsMeters: resolveSkuBoundsMeters(rec),
      },
      changes: {
        update: [{ id: input.nodeId, data: patch as Partial<AnyNode> }],
      },
    }
  },

  catalog_schedule_bom: (
    nodes: SceneNodes,
    input: { markupPct?: number; salesTaxPct?: number; includeCsv?: boolean },
  ): {
    result: {
      bom: CatalogBomResult
      csv?: string
    }
    changes: CatalogOpChanges
  } => {
    const bom = buildCatalogBom(asRecord(nodes), {
      markupPct: input.markupPct ?? 0,
      salesTaxPct: input.salesTaxPct ?? 0,
    })
    return {
      result: {
        bom,
        ...(input.includeCsv !== false ? { csv: formatCatalogBomCsv(bom) } : {}),
      },
      changes: {},
    }
  },

  catalog_configure_source: (
    nodes: SceneNodes,
    input: { assetBaseUrl: string; applyToExistingNodes?: boolean },
  ): {
    result: {
      assetBaseUrl: string
      updatedNodes: number
      sampleUrls: Array<{ sku: string; url: string }>
    }
    changes: CatalogOpChanges
  } => {
    const rawBase = input.assetBaseUrl.trim()
    if (!rawBase || !isSafeAssetBaseUrl(rawBase)) {
      refuse(
        'invalid_asset_base_url',
        'assetBaseUrl must be a safe relative path (/assets/...) or http(s) URL without traversal.',
      )
    }
    const normalizedBase = sanitizeAssetBaseUrl(rawBase)
    const placed = Object.values(asRecord(nodes)).filter((n) => n.type === 'catalog:sku-item')
    const sampleUrls: Array<{ sku: string; url: string }> = []
    const updates: Array<{ id: string; data: Partial<AnyNode> }> = []

    for (const n of placed) {
      const rec = n.sku ? getSkuByCode(n.sku) : undefined
      if (rec && sampleUrls.length < 5) {
        sampleUrls.push({ sku: rec.sku, url: resolveSkuModelUrl(rec, { assetBaseUrl: normalizedBase }) })
      }
      if (input.applyToExistingNodes) {
        updates.push({ id: n.id, data: { assetBaseUrlOverride: normalizedBase } as unknown as Partial<AnyNode> })
      }
    }

    return {
      result: {
        assetBaseUrl: normalizedBase,
        updatedNodes: updates.length,
        sampleUrls,
      },
      changes: updates.length > 0 ? { update: updates } : {},
    }
  },

  catalog_list_recipes: (
    _nodes: SceneNodes,
    input: { trade?: string; buildMode?: 'manufactured' | 'site-built'; query?: string; limit?: number },
  ): {
    result: {
      count: number
      recipes: CatalogRecipeRecord[]
    }
    changes: CatalogOpChanges
  } => {
    const recipes = searchRecipes(input)
    return {
      result: {
        count: recipes.length,
        recipes,
      },
      changes: {},
    }
  },

  catalog_forge_custom_item: (
    nodes: SceneNodes,
    input: ForgeCustomItemInput,
    ctx: AgentContext,
  ): ForgeCustomItemOutput => executeForgeCustomItem(nodes, input, ctx),

  catalog_register_real_sku: (
    nodes: SceneNodes,
    input: {
      sku: string
      manufacturer: string
      retailChannel: string
      recipeId: string
      name: string
      csiDivision?: string
      unitOfMeasure?: string
      unitPriceOverrideUsd: number
      specUrl?: string
      params?: Record<string, number>
      customModelUrl?: string
      customDimensionsMm?: [number, number, number]
      levelId?: string
      position?: [number, number, number]
      rotation?: number
      quantity?: number
      roomName?: string
      notes?: string
    },
    ctx: AgentContext,
  ): ForgeCustomItemOutput => {
    const recipe = getRecipeById(input.recipeId)
    if (!recipe) {
      refuse('recipe_not_found', `Geometry template "${input.recipeId}" was not found. Run catalog_list_recipes first.`)
    }
    if (recipe.buildMode === 'site-built') {
      refuse(
        'site_built_not_manufactured',
        `Recipe "${recipe.id}" is a site-built assembly that explodes into raw materials. Use catalog_forge_custom_item instead of catalog_register_real_sku.`,
      )
    }
    if (typeof input.unitPriceOverrideUsd !== 'number' || !Number.isFinite(input.unitPriceOverrideUsd) || input.unitPriceOverrideUsd < 0) {
      refuse('invalid_input', 'unitPriceOverrideUsd must be a finite non-negative number.')
    }
    const placed = executeForgeCustomItem(
      nodes,
      {
        ...input,
        sku: input.sku,
        manufacturer: input.manufacturer,
        retailChannel: input.retailChannel,
        csiDivision: input.csiDivision || '00 00 00',
        unitOfMeasure: input.unitOfMeasure || 'ea',
      },
      ctx,
    )

    // Register into the in-memory runtime SKU catalog so follow-up catalog_search_skus / catalog_place_sku / catalog_swap_sku find it
    const slugPart = placed.result.sku.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'custom'
    const slug = `sku-${slugPart}`.slice(0, 64).replace(/-+$/g, '')
    try {
      registerRuntimeSku({
        sku: placed.result.sku,
        slug,
        manufacturer: placed.result.manufacturer,
        series: placed.result.retailChannel,
        name: placed.result.name,
        trade: recipe.trade,
        recipeId: recipe.id,
        category: recipe.category,
        retailCategory: `${placed.result.retailChannel} > ${recipe.category}`,
        retailChannel: placed.result.retailChannel,
        csiDivision: input.csiDivision?.trim() || '00 00 00',
        nominalCallout: `${placed.result.dimensionsMm.join('×')} mm`,
        ...(input.specUrl?.trim() && isSafeHttpUrl(input.specUrl) ? { specUrl: input.specUrl.trim() } : {}),
        unitOfMeasure: input.unitOfMeasure?.trim() || 'ea',
        estUnitPriceUsd: input.unitPriceOverrideUsd,
        dimensionsMm: placed.result.dimensionsMm,
        glbBytes: 0,
        triangles: 0,
        modelPath: `${slug}.glb`,
      })
    } catch {
      // Built-in collision already refused above; ignore duplicate runtime overwrite errors
    }

    return placed
  },
} satisfies AgentOperations

export default catalogAgentOperations
