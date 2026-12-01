/**
 * Framework-free SKU lookup, multi-facet search, and URL/dimension resolution.
 * Zero Three.js, React, or `@pascal-app/*` imports.
 */

import { BUILTIN_SKU_MANIFEST } from './sku-manifest'
import type {
  CatalogAssetResolverConfig,
  CatalogFacets,
  CatalogSkuRecord,
  SkuSearchFilter,
} from './types'

export const DEFAULT_ASSET_BASE_URL = '/assets/skus/'

export { BUILTIN_SKU_MANIFEST }
export const BUILTIN_SKU_ITEMS: readonly CatalogSkuRecord[] = BUILTIN_SKU_MANIFEST.items

const BY_SKU = new Map<string, CatalogSkuRecord>()
const BY_SLUG = new Map<string, CatalogSkuRecord>()
const BY_PASCAL_ID = new Map<string, readonly CatalogSkuRecord[]>()
const RUNTIME_BY_SKU = new Map<string, CatalogSkuRecord>()
const RUNTIME_BY_SLUG = new Map<string, CatalogSkuRecord>()
const SEARCH_HAYSTACK_CACHE = new WeakMap<CatalogSkuRecord, string>()

function getSearchHaystack(it: CatalogSkuRecord): string {
  const cached = SEARCH_HAYSTACK_CACHE.get(it)
  if (cached !== undefined) return cached
  const hay = [
    it.sku,
    it.slug,
    it.name,
    it.manufacturer,
    it.series,
    it.recipeId,
    it.category,
    it.retailChannel,
    it.nominalCallout,
    it.retailCategory,
    it.csiDivision,
    it.pascalSkuId ?? '',
  ]
    .join(' ')
    .toLowerCase()
  SEARCH_HAYSTACK_CACHE.set(it, hay)
  return hay
}

{
  const tempByPascal = new Map<string, CatalogSkuRecord[]>()
  for (const item of BUILTIN_SKU_ITEMS) {
    BY_SKU.set(item.sku.trim().toLowerCase(), item)
    BY_SLUG.set(item.slug.trim().toLowerCase(), item)
    if (item.pascalSkuId) {
      const k = item.pascalSkuId.trim().toLowerCase()
      if (k) {
        const bucket = tempByPascal.get(k)
        if (bucket) bucket.push(item)
        else tempByPascal.set(k, [item])
      }
    }
  }
  for (const [k, bucket] of tempByPascal.entries()) {
    BY_PASCAL_ID.set(k, Object.freeze(bucket))
  }
}

/**
 * Register a runtime real-world supply-house SKU (e.g. from `POST /api/skus/register`
 * or `catalog_register_real_sku`) into the in-memory lookup & search index so it is
 * immediately discoverable via `getSkuByCode`, `searchSkus`, `getSwapCandidates`, and `getCatalogFacets`.
 */
export function registerRuntimeSku(record: CatalogSkuRecord): CatalogSkuRecord {
  const trimmedSku = String(record.sku || '').trim()
  const trimmedSlug = String(record.slug || '').trim()
  const skuKey = trimmedSku.toLowerCase()
  const slugKey = trimmedSlug.toLowerCase()
  if (!skuKey || !slugKey) {
    throw new Error('Runtime SKU registration requires non-empty sku and slug.')
  }
  if (isBuiltinSkuCode(skuKey) || isBuiltinSkuCode(slugKey)) {
    throw new Error(`SKU "${trimmedSku}" collides with a built-in catalog SKU.`)
  }
  const existingSlugOwner = RUNTIME_BY_SLUG.get(slugKey)
  if (existingSlugOwner && existingSlugOwner.sku.toLowerCase() !== skuKey) {
    throw new Error(`Slug "${trimmedSlug}" collides with existing runtime SKU "${existingSlugOwner.sku}".`)
  }
  const existingSkuAsSlugOwner = RUNTIME_BY_SLUG.get(skuKey)
  if (existingSkuAsSlugOwner && existingSkuAsSlugOwner.sku.toLowerCase() !== skuKey) {
    throw new Error(`SKU "${trimmedSku}" collides with existing runtime slug "${existingSkuAsSlugOwner.slug}".`)
  }
  const existingSlugAsSkuOwner = RUNTIME_BY_SKU.get(slugKey)
  if (existingSlugAsSkuOwner && existingSlugAsSkuOwner.sku.toLowerCase() !== skuKey) {
    throw new Error(`Slug "${trimmedSlug}" collides with existing runtime SKU "${existingSlugAsSkuOwner.sku}".`)
  }
  if (record.specUrl !== undefined && record.specUrl.trim() !== '' && !isSafeHttpUrl(record.specUrl)) {
    throw new Error(`Unsafe runtime SKU specUrl "${String(record.specUrl)}"`)
  }

  const normalizedDims: readonly [number, number, number] =
    Array.isArray(record.dimensionsMm) &&
    record.dimensionsMm.length === 3 &&
    record.dimensionsMm.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)
      ? Object.freeze([record.dimensionsMm[0], record.dimensionsMm[1], record.dimensionsMm[2]] as const)
      : Object.freeze([400, 400, 200] as const)

  const normalized: CatalogSkuRecord = {
    ...record,
    sku: trimmedSku,
    slug: trimmedSlug,
    ...(record.specUrl?.trim() ? { specUrl: record.specUrl.trim() } : { specUrl: undefined }),
    ...(record.dimensionsImperial ? { dimensionsImperial: Object.freeze({ ...record.dimensionsImperial }) } : {}),
    dimensionsMm: normalizedDims,
  }
  // Validate modelPath immediately at registration time so corrupt paths never enter the live index
  resolveSkuModelUrl(normalized)

  const prev = RUNTIME_BY_SKU.get(skuKey)
  if (prev && prev.slug.trim().toLowerCase() !== slugKey) {
    RUNTIME_BY_SLUG.delete(prev.slug.trim().toLowerCase())
  }
  const frozen = Object.freeze(normalized)
  RUNTIME_BY_SKU.set(skuKey, frozen)
  RUNTIME_BY_SLUG.set(slugKey, frozen)
  return frozen
}

/**
 * Return all runtime-registered supply-house SKUs added during this session.
 */
export function getRuntimeSkus(): readonly CatalogSkuRecord[] {
  return [...RUNTIME_BY_SKU.values()]
}

/**
 * Clear all runtime-registered supply-house SKUs (useful for test isolation).
 */
export function clearRuntimeSkus(): void {
  RUNTIME_BY_SKU.clear()
  RUNTIME_BY_SLUG.clear()
}

/**
 * Return combined built-in + runtime-registered real-world SKUs.
 */
export function getAllCatalogSkus(): readonly CatalogSkuRecord[] {
  if (RUNTIME_BY_SKU.size === 0) return BUILTIN_SKU_ITEMS
  return [...RUNTIME_BY_SKU.values(), ...BUILTIN_SKU_ITEMS]
}

/**
 * Check if a SKU code or slug belongs to the built-in manifest.
 */
export function isBuiltinSkuCode(skuOrSlug: string): boolean {
  const needle = String(skuOrSlug || '').trim().toLowerCase()
  if (!needle) return false
  return BY_SKU.has(needle) || BY_SLUG.has(needle)
}

/**
 * Look up a real-world SKU record by manufacturer SKU code (e.g. `AND-400-TW3050`) or slug.
 */
export function getSkuByCode(skuOrSlug: string): CatalogSkuRecord | undefined {
  const needle = String(skuOrSlug || '').trim().toLowerCase()
  if (!needle) return undefined
  return RUNTIME_BY_SKU.get(needle) ?? RUNTIME_BY_SLUG.get(needle) ?? BY_SKU.get(needle) ?? BY_SLUG.get(needle)
}

/**
 * Return all 3D B-rep SKUs linked 1:1 to a `@kruschdev/pascal-plugin-surfaces` `MaterialSku.id`.
 */
export function getSkusByPascalId(pascalSkuId: string): readonly CatalogSkuRecord[] {
  const needle = String(pascalSkuId || '').trim().toLowerCase()
  if (!needle) return []
  const builtIn = BY_PASCAL_ID.get(needle) ?? []
  if (RUNTIME_BY_SKU.size === 0) return builtIn
  const runtimeHits = [...RUNTIME_BY_SKU.values()].filter((r) => r.pascalSkuId?.trim().toLowerCase() === needle)
  return runtimeHits.length > 0 ? [...runtimeHits, ...builtIn] : builtIn
}

/**
 * Search and filter all 678+ real-world manufacturer SKUs (including runtime supply-house SKUs)
 * across trade, brand, aisle, CSI, and price.
 */
export function searchSkus(filter: SkuSearchFilter = {}): CatalogSkuRecord[] {
  let list: readonly CatalogSkuRecord[] = filter.pascalSkuId
    ? getSkusByPascalId(filter.pascalSkuId)
    : getAllCatalogSkus()

  if (filter.trade) {
    const t = String(filter.trade).trim().toLowerCase()
    if (t) list = list.filter((it) => it.trade === t)
  }
  if (filter.manufacturer) {
    const m = String(filter.manufacturer).trim().toLowerCase()
    if (m) list = list.filter((it) => it.manufacturer.toLowerCase().includes(m))
  }
  if (filter.recipeId) {
    const r = String(filter.recipeId).trim().toLowerCase()
    if (r) list = list.filter((it) => it.recipeId.toLowerCase() === r)
  }
  if (filter.department) {
    const d = String(filter.department).trim().toLowerCase()
    if (d) list = list.filter((it) => it.retailCategory.toLowerCase().includes(d))
  }
  if (filter.csiPrefix) {
    const pfx = String(filter.csiPrefix).trim()
    if (pfx) list = list.filter((it) => it.csiDivision.startsWith(pfx))
  }
  if (typeof filter.maxPriceUsd === 'number' && Number.isFinite(filter.maxPriceUsd)) {
    const maxPrice = filter.maxPriceUsd
    list = list.filter((it) => it.estUnitPriceUsd <= maxPrice)
  }
  if (filter.query) {
    const tokens = String(filter.query)
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
    if (tokens.length > 0) {
      list = list.filter((it) => {
        const hay = getSearchHaystack(it)
        return tokens.every((tok) => hay.includes(tok))
      })
    }
  }

  if (typeof filter.limit === 'number' && Number.isFinite(filter.limit)) {
    if (filter.limit <= 0) return []
    return list.slice(0, Math.floor(filter.limit))
  }
  return list.slice()
}

/**
 * Return sibling SKUs sharing the same parametric recipe (ideal for Inspector live size/brand swaps).
 * Always guarantees `current` is included at index 0 so controlled `<select>` pickers never desync.
 */
export function getSwapCandidates(skuOrSlug: string, limit = 24): CatalogSkuRecord[] {
  const current = getSkuByCode(skuOrSlug)
  if (!current) return []
  const safeLimit = Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : 24
  const others = getAllCatalogSkus().filter(
    (it) => it.recipeId === current.recipeId && it.sku.toLowerCase() !== current.sku.toLowerCase(),
  )
  return [current, ...others.slice(0, Math.max(0, safeLimit - 1))]
}

/**
 * Compute aggregate facet counts across the entire SKU catalog (built-in + runtime SKUs).
 */
export function getCatalogFacets(items: readonly CatalogSkuRecord[] = getAllCatalogSkus()): CatalogFacets {
  const byTrade: Record<string, number> = Object.create(null)
  const byManufacturer: Record<string, number> = Object.create(null)
  const byDepartment: Record<string, number> = Object.create(null)
  let totalBytes = 0
  let pascalLinkedCount = 0

  for (const it of items) {
    byTrade[it.trade] = (byTrade[it.trade] ?? 0) + 1
    const mfr = it.manufacturer.trim() || 'Unknown'
    byManufacturer[mfr] = (byManufacturer[mfr] ?? 0) + 1
    const dept =
      it.retailCategory
        .split('>')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 2)
        .join(' > ') || 'Uncategorized'
    byDepartment[dept] = (byDepartment[dept] ?? 0) + 1
    totalBytes += Number.isFinite(it.glbBytes) ? it.glbBytes : 0
    if (it.pascalSkuId) pascalLinkedCount += 1
  }

  return {
    totalSkus: items.length,
    manufacturersCount: Object.keys(byManufacturer).length,
    pascalLinkedCount,
    totalKb: Number((totalBytes / 1024).toFixed(1)),
    byTrade: { ...byTrade },
    byManufacturer: { ...byManufacturer },
    byDepartment: { ...byDepartment },
  }
}

/**
 * Resolve the Three.js world-space meter bounds `[widthM, heightM, depthM]` for a SKU.
 */
export function resolveSkuBoundsMeters(sku: CatalogSkuRecord): readonly [number, number, number] {
  const toMeters = (mm: unknown): number =>
    typeof mm === 'number' && Number.isFinite(mm) && mm > 0 ? Math.max(0.02, Number((mm / 1000).toFixed(4))) : 0.02
  const dims = Array.isArray(sku.dimensionsMm) ? sku.dimensionsMm : [20, 20, 20]
  return [toMeters(dims[0]), toMeters(dims[1]), toMeters(dims[2])]
}

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/
const SCHEME_PREFIX_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/

function safeDecodeForChecks(raw: string): string | null {
  try {
    return decodeURIComponent(raw)
  } catch {
    return null
  }
}

function hasLiteralDotSegment(pathPart: string): boolean {
  const segs = pathPart.split('/').filter(Boolean)
  return segs.some((seg) => seg === '.' || seg === '..')
}

function hasDotSegment(pathPart: string): boolean {
  if (hasLiteralDotSegment(pathPart)) return true
  let cur = pathPart
  for (let pass = 0; pass < 3; pass++) {
    const decoded = safeDecodeForChecks(cur)
    if (decoded === null) return true
    if (hasLiteralDotSegment(decoded) || decoded.includes('\\')) return true
    if (decoded === cur) return false
    cur = decoded
  }
  return safeDecodeForChecks(cur) !== cur
}

function hasUnsafePathChars(raw: string): boolean {
  if (CONTROL_CHAR_RE.test(raw) || raw.includes('\\') || raw.includes('..')) return true
  let cur = raw
  for (let pass = 0; pass < 3; pass++) {
    const decoded = safeDecodeForChecks(cur)
    if (decoded === null) return true
    if (CONTROL_CHAR_RE.test(decoded) || decoded.includes('\\') || decoded.includes('..')) return true
    if (decoded === cur) return false
    cur = decoded
  }
  // Reject >3-pass nested percent-encoding (e.g. %2525252e%2525252e)
  return safeDecodeForChecks(cur) !== cur
}

/**
 * Validate an `http:` or `https:` URL with no control characters, internal whitespace,
 * dot/traversal segments, or embedded credentials.
 */
export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = String(raw ?? '').trim()
  if (!trimmed || /\s/.test(trimmed) || hasUnsafePathChars(trimmed)) {
    return false
  }
  const schemeEnd = trimmed.indexOf('://')
  if (schemeEnd > 0) {
    const afterAuth = trimmed.slice(schemeEnd + 3)
    const slashIdx = afterAuth.indexOf('/')
    if (slashIdx >= 0) {
      const rawPathOnly = afterAuth.slice(slashIdx).split(/[?#]/, 1)[0] ?? ''
      if (hasDotSegment(rawPathOnly)) return false
    }
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    if (parsed.username || parsed.password) return false
    if (hasUnsafePathChars(parsed.pathname) || hasDotSegment(parsed.pathname)) return false
    return true
  } catch {
    return false
  }
}

/**
 * Validate a `solidcraft-glb-forge` HTTP bridge base URL: must be a safe `http:` or `https:` URL
 * with no query string (`?`) or fragment (`#`).
 */
export function isSafeBridgeUrl(raw: string): boolean {
  const trimmed = String(raw ?? '').trim()
  return isSafeHttpUrl(trimmed) && !trimmed.includes('?') && !trimmed.includes('#')
}

/**
 * Validate an `assetBaseUrl`: permits only safe root-relative (`/assets/...`),
 * dot-relative (`./skus/...`), or `http:`/`https:` URLs (blocks `javascript:`, `data:`,
 * `file:`, protocol-relative `//`, query/fragment `?`/`#`, internal whitespace,
 * backslashes, control chars, `.` segments, and `..` traversal).
 */
export function isSafeAssetBaseUrl(raw: string): boolean {
  const trimmed = String(raw ?? '').trim()
  if (
    !trimmed ||
    /\s/.test(trimmed) ||
    trimmed.includes('?') ||
    trimmed.includes('#') ||
    hasUnsafePathChars(trimmed)
  ) {
    return false
  }
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !hasDotSegment(trimmed)
  }
  if (trimmed.startsWith('./')) {
    const rest = trimmed.slice(2)
    return rest.replace(/\/+$/, '').length > 0 && !hasDotSegment(rest)
  }
  return isSafeHttpUrl(trimmed)
}

/**
 * Normalize a validated `assetBaseUrl` with a trailing slash, falling back to `DEFAULT_ASSET_BASE_URL`.
 */
export function sanitizeAssetBaseUrl(raw?: string): string {
  if (typeof raw !== 'string' || !isSafeAssetBaseUrl(raw)) {
    return DEFAULT_ASSET_BASE_URL
  }
  const trimmed = raw.trim()
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`
}

/**
 * Resolve the `.glb` fetch URL for a SKU given an `assetBaseUrl` (local `/assets/skus/`,
 * R2/S3 CDN URL, or optional live `solidcraft-glb-forge` bridge endpoint).
 */
export function resolveSkuModelUrl(
  sku: CatalogSkuRecord,
  config: Partial<CatalogAssetResolverConfig> = {},
): string {
  const rawPath = String(sku.modelPath ?? '').trim()
  if (!rawPath) {
    throw new Error(`Unsafe SKU modelPath "${String(sku.modelPath)}"`)
  }
  // Allow pre-resolved safe http(s) URLs (e.g. runtime-registered custom bridge GLBs)
  if ((rawPath.startsWith('http://') || rawPath.startsWith('https://')) && isSafeAssetBaseUrl(rawPath)) {
    return rawPath
  }
  const isRootRelative = rawPath.startsWith('/') && !rawPath.startsWith('//')
  const rel = rawPath.replace(/^\.\//, '').replace(/^\/+/, '')
  const segments = rel.split('/')
  if (
    !rel ||
    /\s/.test(rel) ||
    rel.includes('?') ||
    rel.includes('#') ||
    hasUnsafePathChars(rel) ||
    hasDotSegment(rel) ||
    SCHEME_PREFIX_RE.test(rel) ||
    segments.some((seg) => !seg || seg === '.' || seg === '..')
  ) {
    throw new Error(`Unsafe SKU modelPath "${String(sku.modelPath)}"`)
  }
  if (isRootRelative) {
    return `/${rel}`
  }
  const hasExplicitCustomBase =
    typeof config.assetBaseUrl === 'string' &&
    isSafeAssetBaseUrl(config.assetBaseUrl) &&
    sanitizeAssetBaseUrl(config.assetBaseUrl) !== DEFAULT_ASSET_BASE_URL
  if (
    !hasExplicitCustomBase &&
    !isBuiltinSkuCode(sku.sku) &&
    typeof config.forgeBridgeUrl === 'string' &&
    isSafeBridgeUrl(config.forgeBridgeUrl)
  ) {
    const cleanBridge = config.forgeBridgeUrl.trim().replace(/\/+$/, '')
    const bridgeRel = rel.replace(/^skus\/+/i, '')
    return `${cleanBridge}/skus/${bridgeRel}`
  }
  const normalizedBase = sanitizeAssetBaseUrl(config.assetBaseUrl)
  return `${normalizedBase}${rel}`
}

const CEILING_MOUNTED_RECIPES = new Set([
  'lighting-chandelier-linear',
  'lighting-island-pendant',
  'lighting-flush-mount',
  'lighting-recessed-can',
  'lighting-ceiling-fan',
  'lighting-track-bar',
])

const UNDER_CABINET_OR_UPPER_RECIPES = new Set([
  'lighting-under-cabinet-bar',
  'cabinet-wall-shaker',
  'cabinet-wall-upper',
])

const WALL_SCONCE_RECIPES = new Set([
  'lighting-wall-sconce',
  'lighting-vanity-sconce',
])

/**
 * Resolve realistic architectural Y mount elevation (meters AFF) for a catalog SKU recipe
 * so ceiling chandeliers/pendants/fans hang flush from the ceiling (without punching through
 * low ceilings), under-cabinet LED bars and upper wall cabinets mount at 1.38 m AFF, sconces
 * mount at eye level, EVSE/breaker panels mount at 1.22 m AFF, and threshold-grounded garage
 * door assemblies (`door-garage-sectional`, `door-garage-opener`, `door-garage-safety-sensors`)
 * share `y = 0`.
 */
export function resolveDefaultMountElevationM(
  recipeId: string | undefined,
  boundsHeightM = 0,
  ceilingHeightM = 2.8,
): number {
  const id = String(recipeId ?? '').trim().toLowerCase()
  const ceilH = Number.isFinite(ceilingHeightM) && ceilingHeightM >= 2.1 && ceilingHeightM <= 8 ? ceilingHeightM : 2.8
  const h = Number.isFinite(boundsHeightM) && boundsHeightM > 0 ? boundsHeightM : 0

  if (CEILING_MOUNTED_RECIPES.has(id)) {
    const drop = h > 0 ? h : 0.04
    const flushY = Math.max(0, ceilH - drop)
    return Number(flushY.toFixed(3))
  }
  if (UNDER_CABINET_OR_UPPER_RECIPES.has(id) || id.startsWith('cabinet-wall-')) {
    return 1.38
  }
  if (WALL_SCONCE_RECIPES.has(id)) {
    return 1.75
  }
  if (id === 'lighting-exterior-lantern') {
    return 1.85
  }
  if (
    id === 'electrical-ev-charger' ||
    id.startsWith('electrical-breaker-panel') ||
    id.startsWith('electrical-panel')
  ) {
    return 1.22
  }
  if (id.startsWith('window-')) {
    return 0.91
  }
  return 0
}

export type SceneNodeLikeMinimal = {
  readonly id?: string
  readonly type?: string
  readonly name?: string
  readonly parentId?: string | null
  readonly wallId?: string | null
  readonly level?: number
  readonly height?: number
  readonly width?: number
  readonly start?: readonly [number, number]
  readonly end?: readonly [number, number]
  readonly position?: readonly [number, number, number]
}

function resolveWallLevelId(
  nodes: Readonly<Record<string, SceneNodeLikeMinimal>>,
  wall: SceneNodeLikeMinimal,
): string | null {
  let curId: string | null | undefined = wall.parentId
  const visited = new Set<string>()
  let depth = 0
  while (curId && !visited.has(curId) && depth < 32) {
    visited.add(curId)
    const ancestor = nodes[curId]
    if (!ancestor) return curId
    if (ancestor.type === 'level') return ancestor.id ?? curId
    curId = ancestor.parentId
    depth += 1
  }
  return null
}

/**
 * Resolve the active level's ceiling height (meters) from wall heights or level height.
 */
export function resolveLevelCeilingHeightM(
  nodes: Readonly<Record<string, SceneNodeLikeMinimal>>,
  levelId?: string | null,
): number {
  const wallHeights: number[] = []
  for (const n of Object.values(nodes)) {
    if (n.type === 'wall' && (!levelId || resolveWallLevelId(nodes, n) === levelId)) {
      const h = Number(n.height)
      if (Number.isFinite(h) && h >= 2.1 && h <= 8) wallHeights.push(h)
    }
  }
  if (wallHeights.length > 0) {
    wallHeights.sort((a, b) => a - b)
    return wallHeights[Math.floor(wallHeights.length / 2)]!
  }
  if (levelId) {
    const lvl = nodes[levelId]
    const lh = Number(lvl?.height)
    if (Number.isFinite(lh) && lh >= 2.1 && lh <= 8) return lh
  }
  return 2.8
}

export type DoorwayClearanceConflict = {
  doorId: string
  doorName: string
  doorCenter: readonly [number, number]
  distanceM: number
}

/**
 * Check whether placing an unrotated object footprint `(x, z, widthM, depthM)` with yaw `rotationRad`
 * at elevation `mountY` intrudes into any door opening's egress/swing clearance zone on `levelId`.
 * Overhead fixtures clearing the door's head height (`mountY >= doorH`) are exempt.
 */
export function findDoorwayClearanceConflict(
  nodes: Readonly<Record<string, SceneNodeLikeMinimal>>,
  levelId: string | null | undefined,
  x: number,
  z: number,
  widthM = 0.6,
  depthM = 0.6,
  mountY = 0,
  rotationRad = 0,
): DoorwayClearanceConflict | null {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null

  const safeW = Number.isFinite(widthM) && widthM > 0 ? widthM : 0.6
  const safeD = Number.isFinite(depthM) && depthM > 0 ? depthM : 0.6
  const safeMountY = Number.isFinite(mountY) ? mountY : 0
  const safeRot = Number.isFinite(rotationRad) ? rotationRad : 0
  const cosR = Math.cos(safeRot)
  const sinR = Math.sin(safeRot)
  // Item local +X (width) & +Z (depth) unit vectors in world XZ (matching Three.js Y-up rotation)
  const wxX = cosR
  const wxZ = -sinR
  const wzX = sinR
  const wzZ = cosR

  for (const n of Object.values(nodes)) {
    if (n.type !== 'door') continue
    const doorH = Number.isFinite(Number(n.height)) && Number(n.height) > 0.5 ? Number(n.height) : 2.05
    if (safeMountY >= doorH) continue

    const hostWallId = n.wallId ?? n.parentId
    const wall = hostWallId ? nodes[hostWallId] : undefined
    if (!wall || wall.type !== 'wall') continue
    if (levelId && resolveWallLevelId(nodes, wall) !== levelId) continue
    if (
      !Array.isArray(wall.start) ||
      wall.start.length < 2 ||
      !Array.isArray(wall.end) ||
      wall.end.length < 2 ||
      !Array.isArray(n.position) ||
      n.position.length < 1
    ) {
      continue
    }

    const sx = Number(wall.start[0])
    const sz = Number(wall.start[1])
    const ex = Number(wall.end[0])
    const ez = Number(wall.end[1])
    const alongT = Number(n.position[0])
    if (!Number.isFinite(sx) || !Number.isFinite(sz) || !Number.isFinite(ex) || !Number.isFinite(ez) || !Number.isFinite(alongT)) {
      continue
    }

    const dx = ex - sx
    const dz = ez - sz
    const len = Math.hypot(dx, dz)
    if (!Number.isFinite(len) || len < 1e-4) continue
    const ux = dx / len
    const uz = dz / len
    const nx = -uz
    const nz = ux

    const doorW = Number.isFinite(Number(n.width)) && Number(n.width) > 0.3 ? Number(n.width) : 0.92
    const doorCx = sx + ux * alongT
    const doorCz = sz + uz * alongT

    const relX = x - doorCx
    const relZ = z - doorCz
    const projAlong = Math.abs(relX * ux + relZ * uz)
    const projPerp = Math.abs(relX * nx + relZ * nz)

    const halfAlong = (safeW * Math.abs(wxX * ux + wxZ * uz) + safeD * Math.abs(wzX * ux + wzZ * uz)) * 0.5
    const halfPerp = (safeW * Math.abs(wxX * nx + wxZ * nz) + safeD * Math.abs(wzX * nx + wzZ * nz)) * 0.5
    const alongLimit = doorW * 0.5 + halfAlong + 0.12
    const perpLimit = 0.92 + halfPerp
    if (projAlong < alongLimit && projPerp < perpLimit) {
      return {
        doorId: String(n.id ?? 'door'),
        doorName: String(n.name ?? 'Door'),
        doorCenter: [Number(doorCx.toFixed(2)), Number(doorCz.toFixed(2))],
        distanceM: Number(Math.hypot(relX, relZ).toFixed(2)),
      }
    }
  }
  return null
}
