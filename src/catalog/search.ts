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
const BY_PASCAL_ID = new Map<string, CatalogSkuRecord[]>()
const RUNTIME_BY_SKU = new Map<string, CatalogSkuRecord>()
const RUNTIME_BY_SLUG = new Map<string, CatalogSkuRecord>()

for (const item of BUILTIN_SKU_ITEMS) {
  BY_SKU.set(item.sku.toLowerCase(), item)
  BY_SLUG.set(item.slug.toLowerCase(), item)
  if (item.pascalSkuId) {
    const k = item.pascalSkuId.toLowerCase()
    const bucket = BY_PASCAL_ID.get(k)
    if (bucket) bucket.push(item)
    else BY_PASCAL_ID.set(k, [item])
  }
}

/**
 * Register a runtime real-world supply-house SKU (e.g. from `POST /api/skus/register`
 * or `catalog_register_real_sku`) into the in-memory lookup & search index so it is
 * immediately discoverable via `getSkuByCode`, `searchSkus`, `getSwapCandidates`, and `getCatalogFacets`.
 */
export function registerRuntimeSku(record: CatalogSkuRecord): CatalogSkuRecord {
  const skuKey = String(record.sku || '').trim().toLowerCase()
  const slugKey = String(record.slug || '').trim().toLowerCase()
  if (!skuKey || !slugKey) {
    throw new Error('Runtime SKU registration requires non-empty sku and slug.')
  }
  if (BY_SKU.has(skuKey) || BY_SLUG.has(slugKey)) {
    throw new Error(`SKU "${record.sku}" collides with a built-in catalog SKU.`)
  }
  const prev = RUNTIME_BY_SKU.get(skuKey)
  if (prev && prev.slug.toLowerCase() !== slugKey) {
    RUNTIME_BY_SLUG.delete(prev.slug.toLowerCase())
  }
  const frozen = Object.freeze({ ...record })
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
  const builtIn = BY_PASCAL_ID.get(needle) ?? []
  if (RUNTIME_BY_SKU.size === 0) return builtIn
  const runtimeHits = [...RUNTIME_BY_SKU.values()].filter((r) => r.pascalSkuId?.toLowerCase() === needle)
  return runtimeHits.length > 0 ? [...runtimeHits, ...builtIn] : builtIn
}

/**
 * Search and filter all 606+ real-world manufacturer SKUs (including runtime supply-house SKUs)
 * across trade, brand, aisle, CSI, and price.
 */
export function searchSkus(filter: SkuSearchFilter = {}): CatalogSkuRecord[] {
  let list: readonly CatalogSkuRecord[] = filter.pascalSkuId
    ? getSkusByPascalId(filter.pascalSkuId)
    : getAllCatalogSkus()

  if (filter.trade) {
    const t = String(filter.trade).toLowerCase()
    list = list.filter((it) => it.trade === t)
  }
  if (filter.manufacturer) {
    const m = String(filter.manufacturer).toLowerCase()
    list = list.filter((it) => it.manufacturer.toLowerCase().includes(m))
  }
  if (filter.recipeId) {
    list = list.filter((it) => it.recipeId === filter.recipeId)
  }
  if (filter.department) {
    const d = String(filter.department).toLowerCase()
    list = list.filter((it) => it.retailCategory.toLowerCase().includes(d))
  }
  if (filter.csiPrefix) {
    const pfx = String(filter.csiPrefix).trim()
    list = list.filter((it) => it.csiDivision.startsWith(pfx))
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
        const hay = [
          it.sku,
          it.slug,
          it.name,
          it.manufacturer,
          it.series,
          it.nominalCallout,
          it.retailCategory,
          it.csiDivision,
          it.pascalSkuId ?? '',
        ]
          .join(' ')
          .toLowerCase()
        return tokens.every((tok) => hay.includes(tok))
      })
    }
  }

  const limit =
    typeof filter.limit === 'number' && Number.isFinite(filter.limit) && filter.limit > 0
      ? Math.floor(filter.limit)
      : list.length
  return list.slice(0, limit)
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
    byManufacturer[it.manufacturer] = (byManufacturer[it.manufacturer] ?? 0) + 1
    const dept = it.retailCategory.split('>').slice(0, 2).join('>').trim()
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
  const [wMm, hMm, dMm] = sku.dimensionsMm
  return [
    Math.max(0.02, Number((wMm / 1000).toFixed(4))),
    Math.max(0.02, Number((hMm / 1000).toFixed(4))),
    Math.max(0.02, Number((dMm / 1000).toFixed(4))),
  ]
}

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/
const SCHEME_PREFIX_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/

/**
 * Validate an `http:` or `https:` URL with no control characters, traversal segments, or embedded credentials.
 */
export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = String(raw ?? '').trim()
  if (!trimmed || CONTROL_CHAR_RE.test(trimmed) || trimmed.includes('\\') || trimmed.includes('..')) {
    return false
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    if (parsed.username || parsed.password) return false
    return true
  } catch {
    return false
  }
}

/**
 * Validate an `assetBaseUrl`: permits only safe root-relative (`/assets/...`),
 * dot-relative (`./skus/...`), or `http:`/`https:` URLs (blocks `javascript:`, `data:`,
 * `file:`, protocol-relative `//`, backslashes, control chars, and `..` traversal).
 */
export function isSafeAssetBaseUrl(raw: string): boolean {
  const trimmed = String(raw ?? '').trim()
  if (!trimmed || CONTROL_CHAR_RE.test(trimmed) || trimmed.includes('\\') || trimmed.includes('..')) {
    return false
  }
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//')
  }
  if (trimmed.startsWith('./')) {
    return true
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
  const rel = String(sku.modelPath ?? '')
    .trim()
    .replace(/^\.\//, '')
    .replace(/^\/+/, '')
  if (!rel || CONTROL_CHAR_RE.test(rel) || rel.includes('..') || rel.includes('\\') || SCHEME_PREFIX_RE.test(rel)) {
    throw new Error(`Unsafe SKU modelPath "${String(sku.modelPath)}"`)
  }
  const normalizedBase = sanitizeAssetBaseUrl(config.assetBaseUrl)
  return `${normalizedBase}${rel}`
}
