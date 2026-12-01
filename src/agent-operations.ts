/**
 * Pure Headless Agent Operations (`@kruschdev/pascal-plugin-catalog/agent-operations`).
 * Zero Three.js, React, viewer, or editor imports (verified by `bun run check:render`).
 */

import type { AnyNode } from '@pascal-app/core'
import type { AgentContext, AgentOperations, SceneNodes } from '@pascal-app/core/agent-operations'
import { refuse } from '@pascal-app/core/agent-tools'
import {
  CATALOG_TRADES,
  DEFAULT_ASSET_BASE_URL,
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

const VALID_TRADES_SET = new Set<string>(CATALOG_TRADES)
const CATALOG_METADATA_KEYS = new Set([
  'manufacturer',
  'csiDivision',
  'trade',
  'recipeId',
  'dimensionsMm',
  'pascalSkuId',
  'retailChannel',
  'buildMode',
  'specUrl',
])

function asRecord(nodes: SceneNodes): Readonly<Record<string, CatalogSceneNodeLike>> {
  return nodes as unknown as Readonly<Record<string, CatalogSceneNodeLike>>
}

function isLevelNode(nodes: SceneNodes, id: string | null | undefined): id is string {
  return Boolean(id && (nodes[id] as { type?: string } | undefined)?.type === 'level')
}

function resolveLevelId(nodes: SceneNodes, requested: string | undefined, ctx: AgentContext): string | null {
  if (requested !== undefined) {
    return isLevelNode(nodes, requested) ? requested : null
  }
  if (isLevelNode(nodes, ctx.activeLevelId)) return ctx.activeLevelId
  const levels = Object.values(nodes).filter(
    (n): n is AnyNode & { id: string; type: 'level'; level?: number } =>
      (n as { type?: string } | undefined)?.type === 'level',
  )
  if (levels.length === 0) return null
  levels.sort((a, b) => {
    const la = typeof a.level === 'number' && Number.isFinite(a.level) ? a.level : 0
    const lb = typeof b.level === 'number' && Number.isFinite(b.level) ? b.level : 0
    return la - lb || String(a.id).localeCompare(String(b.id))
  })
  return levels[0]?.id ?? null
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
    doorwayWarning?: string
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
  options: { allowRuntimeSkuOverwrite?: boolean } = {},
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
    refuse(
      'level_not_found',
      input.levelId !== undefined
        ? `Building level "${input.levelId}" was not found in scene.`
        : 'No building level found in scene to host item.',
    )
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
  } else if (trimmedSku && !isRealGroundingValue(trimmedSku, 3)) {
    refuse('invalid_input', 'Optional sku for site-built assembly must be a non-placeholder string of at least 3 characters.')
  }

  // Prevent colliding with an existing built-in (or conflicting runtime) catalog SKU code
  if (trimmedSku) {
    if (isBuiltinSkuCode(trimmedSku)) {
      refuse(
        'sku_already_exists',
        `SKU "${trimmedSku}" already exists in the built-in catalog. Use catalog_place_sku to place it instead of overriding it as a custom item.`,
      )
    }
    if (!options.allowRuntimeSkuOverwrite && getSkuByCode(trimmedSku)) {
      refuse(
        'sku_already_exists',
        `SKU "${trimmedSku}" already exists in the runtime catalog. Use catalog_place_sku to place it or catalog_register_real_sku to update it.`,
      )
    }
  }

  let safeSpecUrl: string | undefined
  if (input.specUrl !== undefined && input.specUrl.trim() !== '') {
    if (!isSafeHttpUrl(input.specUrl)) {
      refuse('invalid_spec_url', 'specUrl must be a valid http:// or https:// URL.')
    }
    safeSpecUrl = input.specUrl.trim()
  }

  const paramCheck = validateCustomRecipeParams(recipe, input.params === undefined ? {} : input.params)
  if (!paramCheck.ok) {
    refuse('invalid_params', paramCheck.error)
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

  let rotation = 0
  if (input.rotation !== undefined) {
    if (typeof input.rotation !== 'number' || !Number.isFinite(input.rotation)) {
      refuse('invalid_input', 'rotation must be a finite number in radians.')
    }
    rotation = input.rotation
  }

  const rawNodes = nodes as unknown as Readonly<Record<string, Record<string, unknown>>>
  const ceilingHeightM = resolveLevelCeilingHeightM(rawNodes, levelId)
  const defaultMountY = resolveDefaultMountElevationM(recipe.id, dimsMm[1] / 1000, ceilingHeightM)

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
    dimsMm[0] / 1000,
    dimsMm[2] / 1000,
    position[1],
    rotation,
  )

  let quantity = 1
  if (input.quantity !== undefined) {
    if (
      typeof input.quantity !== 'number' ||
      !Number.isInteger(input.quantity) ||
      input.quantity < 1 ||
      input.quantity > 500
    ) {
      refuse('invalid_input', 'quantity must be a finite integer between 1 and 500.')
    }
    quantity = input.quantity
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

  const id = deterministicId('catsku', nodes)
  const siteSlug = recipe.id
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .slice(0, 24)
    .replace(/-+$/g, '')
  const resolvedSku =
    buildMode === 'manufactured'
      ? trimmedSku
      : trimmedSku || `SITEBUILT-${siteSlug || 'ITEM'}-${id.replace(/^catsku_/, '')}`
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
      ...(input.csiDivision?.trim() ? { csiDivision: input.csiDivision.trim() } : {}),
      trade: recipe.trade,
      recipeId: recipe.id,
      buildMode,
      dimensionsMm: [...dimsMm],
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
    if (
      input.maxPriceUsd !== undefined &&
      (typeof input.maxPriceUsd !== 'number' || !Number.isFinite(input.maxPriceUsd) || input.maxPriceUsd < 0)
    ) {
      refuse('invalid_input', 'maxPriceUsd must be a finite non-negative number.')
    }
    if (
      input.limit !== undefined &&
      (typeof input.limit !== 'number' || !Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100)
    ) {
      refuse('invalid_input', 'limit must be an integer between 1 and 100.')
    }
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
      refuse('sku_not_found', `SKU "${input.sku}" was not found in the SKU catalog. Run catalog_search_skus first.`)
    }
    const levelId = resolveLevelId(nodes, input.levelId, ctx)
    if (!levelId) {
      refuse(
        'level_not_found',
        input.levelId !== undefined
          ? `Building level "${input.levelId}" was not found in scene.`
          : 'No building level found in scene to host catalog SKU item.',
      )
    }

    let rotation = 0
    if (input.rotation !== undefined) {
      if (typeof input.rotation !== 'number' || !Number.isFinite(input.rotation)) {
        refuse('invalid_input', 'rotation must be a finite number in radians.')
      }
      rotation = input.rotation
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
      rotation,
    )
    let quantity = 1
    if (input.quantity !== undefined) {
      if (
        typeof input.quantity !== 'number' ||
        !Number.isInteger(input.quantity) ||
        input.quantity < 1 ||
        input.quantity > 500
      ) {
        refuse('invalid_input', 'quantity must be a finite integer between 1 and 500.')
      }
      quantity = input.quantity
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
        dimensionsMm: [...rec.dimensionsMm],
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
      name?: string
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

    const resolvedName = input.name?.trim() || rec.name
    const preservedHostMeta: Record<string, unknown> = {}
    const rawExistingMeta = existing.metadata
    if (rawExistingMeta && typeof rawExistingMeta === 'object' && !Array.isArray(rawExistingMeta)) {
      for (const [k, v] of Object.entries(rawExistingMeta)) {
        if (!CATALOG_METADATA_KEYS.has(k)) {
          preservedHostMeta[k] = v
        }
      }
    }
    const patch: Record<string, unknown> = {
      sku: rec.sku,
      name: resolvedName,
      metadata: {
        ...preservedHostMeta,
        manufacturer: rec.manufacturer,
        csiDivision: rec.csiDivision,
        trade: rec.trade,
        recipeId: rec.recipeId,
        dimensionsMm: [...rec.dimensionsMm],
        ...(rec.pascalSkuId ? { pascalSkuId: rec.pascalSkuId } : {}),
      },
    }
    // Clear any stale custom/site-built fields from the prior node so BOM and 3D renderer use the new SKU cleanly
    const customFields = [
      'customModelUrl',
      'customDimensionsMm',
      'customRecipeId',
      'customTrade',
      'customParams',
      'customManufacturer',
      'customRetailChannel',
      'customCsiDivision',
      'customUnitOfMeasure',
      'customSpecUrl',
      'customBuildMode',
    ] as const
    const existingRaw = existing as unknown as Record<string, unknown>
    for (const key of customFields) {
      if (existingRaw[key] !== undefined) {
        patch[key] = undefined
      }
    }
    if (input.quantity !== undefined) {
      if (
        typeof input.quantity !== 'number' ||
        !Number.isInteger(input.quantity) ||
        input.quantity < 1 ||
        input.quantity > 500
      ) {
        refuse('invalid_input', 'quantity must be a finite integer between 1 and 500.')
      }
      patch.quantity = input.quantity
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
        name: resolvedName,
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
    if (
      input.markupPct !== undefined &&
      (typeof input.markupPct !== 'number' || !Number.isFinite(input.markupPct) || input.markupPct < 0 || input.markupPct > 200)
    ) {
      refuse('invalid_input', 'markupPct must be a finite number between 0 and 200.')
    }
    if (
      input.salesTaxPct !== undefined &&
      (typeof input.salesTaxPct !== 'number' || !Number.isFinite(input.salesTaxPct) || input.salesTaxPct < 0 || input.salesTaxPct > 30)
    ) {
      refuse('invalid_input', 'salesTaxPct must be a finite number between 0 and 30.')
    }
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
    const rawBase = typeof input.assetBaseUrl === 'string' ? input.assetBaseUrl.trim() : ''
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
      const isSiteBuiltOrDirectCustom =
        n.customBuildMode === 'site-built' || Boolean(n.customModelUrl && n.customModelUrl.trim())
      const rec = !isSiteBuiltOrDirectCustom && n.sku ? getSkuByCode(n.sku) : undefined
      if (rec && sampleUrls.length < 5) {
        sampleUrls.push({ sku: rec.sku, url: resolveSkuModelUrl(rec, { assetBaseUrl: normalizedBase }) })
      }
      if (input.applyToExistingNodes && rec && !isSiteBuiltOrDirectCustom) {
        if (normalizedBase === DEFAULT_ASSET_BASE_URL) {
          if (n.assetBaseUrlOverride !== undefined) {
            updates.push({ id: n.id, data: { assetBaseUrlOverride: undefined } as unknown as Partial<AnyNode> })
          }
        } else {
          updates.push({ id: n.id, data: { assetBaseUrlOverride: normalizedBase } as unknown as Partial<AnyNode> })
        }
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
    let normalizedTrade: string | undefined
    if (input.trade !== undefined) {
      if (typeof input.trade !== 'string' || !VALID_TRADES_SET.has(input.trade.trim())) {
        refuse('invalid_input', `trade must be one of: ${CATALOG_TRADES.join(', ')}.`)
      }
      normalizedTrade = input.trade.trim()
    }
    let normalizedBuildMode: 'manufactured' | 'site-built' | undefined
    if (input.buildMode !== undefined) {
      const bm = typeof input.buildMode === 'string' ? input.buildMode.trim() : ''
      if (bm !== 'manufactured' && bm !== 'site-built') {
        refuse('invalid_input', 'buildMode must be "manufactured" or "site-built".')
      }
      normalizedBuildMode = bm
    }
    let limit = 30
    if (input.limit !== undefined) {
      if (
        typeof input.limit !== 'number' ||
        !Number.isInteger(input.limit) ||
        input.limit < 1 ||
        input.limit > 118
      ) {
        refuse('invalid_input', 'limit must be an integer between 1 and 118.')
      }
      limit = input.limit
    }
    const recipes = searchRecipes({
      ...input,
      trade: normalizedTrade,
      buildMode: normalizedBuildMode,
      limit,
    })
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
    if (typeof input.name !== 'string' || !isRealGroundingValue(input.name, 4)) {
      refuse(
        'invalid_input',
        'name must be a descriptive real-world product name of at least 4 characters (not a placeholder).',
      )
    }
    if (typeof input.unitPriceOverrideUsd !== 'number' || !Number.isFinite(input.unitPriceOverrideUsd) || input.unitPriceOverrideUsd < 0) {
      refuse('invalid_input', 'unitPriceOverrideUsd must be a finite non-negative number.')
    }
    const normalizedCsi = input.csiDivision?.trim() || '00 00 00'
    const normalizedUom = input.unitOfMeasure?.trim() || 'ea'
    const placed = executeForgeCustomItem(
      nodes,
      {
        ...input,
        sku: input.sku,
        manufacturer: input.manufacturer,
        retailChannel: input.retailChannel,
        csiDivision: normalizedCsi,
        unitOfMeasure: normalizedUom,
      },
      ctx,
      { allowRuntimeSkuOverwrite: true },
    )

    // Register into the in-memory runtime SKU catalog so follow-up catalog_search_skus / catalog_place_sku / catalog_swap_sku find it
    const slugPart = placed.result.sku.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'custom'
    const slug = `sku-${slugPart}`.slice(0, 64).replace(/-+$/g, '')
    const directModelUrl = placed.result.modelUrl?.trim()
    const runtimeModelPath =
      directModelUrl && isSafeAssetBaseUrl(directModelUrl)
        ? directModelUrl
        : `./${slug}.glb`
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
        csiDivision: normalizedCsi,
        nominalCallout: `${placed.result.dimensionsMm.join('×')} mm`,
        ...(input.specUrl?.trim() && isSafeHttpUrl(input.specUrl) ? { specUrl: input.specUrl.trim() } : {}),
        unitOfMeasure: normalizedUom,
        estUnitPriceUsd: input.unitPriceOverrideUsd,
        dimensionsMm: placed.result.dimensionsMm,
        glbBytes: 0,
        triangles: 0,
        modelPath: runtimeModelPath,
      })
    } catch {
      // Built-in collision already refused above; ignore duplicate runtime overwrite errors
    }

    return placed
  },
} satisfies AgentOperations

export default catalogAgentOperations
