/**
 * Framework-free parametric recipe lookup, parameter validation, and live
 * `solidcraft-glb-forge` HTTP bridge client (`POST /api/forge`, `GET /health`).
 * Zero React, Three.js, or `@pascal-app/*` imports.
 */

import { BUILTIN_RECIPE_MANIFEST } from './recipes-manifest'
import { isSafeAssetBaseUrl, isSafeHttpUrl, registerRuntimeSku } from './search'
import type {
  CatalogRecipeRecord,
  CatalogSkuRecord,
  ForgeCustomItemRequest,
  ForgeCustomItemResult,
  RegisterRealWorldSkuRequest,
  RegisterRealWorldSkuResult,
} from './types'

export const DEFAULT_FORGE_BRIDGE_URL = 'http://127.0.0.1:4895'

export { BUILTIN_RECIPE_MANIFEST }
export const BUILTIN_RECIPE_ITEMS: readonly CatalogRecipeRecord[] = BUILTIN_RECIPE_MANIFEST.recipes

const BY_RECIPE_ID = new Map<string, CatalogRecipeRecord>()
for (const r of BUILTIN_RECIPE_ITEMS) {
  BY_RECIPE_ID.set(r.id.toLowerCase(), r)
}

/**
 * Look up a parametric SolidCraft B-rep recipe by ID (e.g. `window-double-hung`).
 */
export function getRecipeById(recipeId: string): CatalogRecipeRecord | undefined {
  const needle = String(recipeId || '').trim().toLowerCase()
  if (!needle) return undefined
  return BY_RECIPE_ID.get(needle)
}

/**
 * Search all 90 parametric B-rep CAD recipes by trade, buildMode (`manufactured` | `site-built`), and/or keyword.
 */
export function searchRecipes(
  filter: { trade?: string; buildMode?: 'manufactured' | 'site-built' | string; query?: string; limit?: number } = {},
): CatalogRecipeRecord[] {
  let list: readonly CatalogRecipeRecord[] = BUILTIN_RECIPE_ITEMS
  if (filter.trade) {
    const t = String(filter.trade).trim().toLowerCase()
    list = list.filter((r) => r.trade === t)
  }
  if (filter.buildMode) {
    const bm = String(filter.buildMode).trim().toLowerCase()
    list = list.filter((r) => r.buildMode === bm)
  }
  if (filter.query) {
    const tokens = String(filter.query)
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
    if (tokens.length > 0) {
      list = list.filter((r) => {
        const hay = `${r.id} ${r.trade} ${r.category} ${r.defaultName} ${r.description} ${r.codeRef}`.toLowerCase()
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
 * Validate and merge user parameter overrides against a recipe's `parameterSchema` bounds.
 */
export function validateCustomRecipeParams(
  recipe: CatalogRecipeRecord,
  overrides: Readonly<Record<string, number>> = {},
): { ok: true; params: Record<string, number> } | { ok: false; error: string } {
  const merged: Record<string, number> = { ...recipe.defaultParams }
  for (const [key, rawVal] of Object.entries(overrides)) {
    if (!Object.hasOwn(recipe.parameterSchema, key)) {
      return { ok: false, error: `Unknown parameter "${key}" for recipe "${recipe.id}".` }
    }
    if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) {
      return { ok: false, error: `Parameter "${key}" must be a finite number.` }
    }
    merged[key] = rawVal
  }

  for (const [key, spec] of Object.entries(recipe.parameterSchema)) {
    const val = merged[key]
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      return { ok: false, error: `Missing numeric parameter "${key}" for recipe "${recipe.id}".` }
    }
    if (spec.type === 'integer' && !Number.isInteger(val)) {
      return { ok: false, error: `Parameter "${key}" must be an integer (${spec.min}..${spec.max}).` }
    }
    if (val < spec.min || val > spec.max) {
      return {
        ok: false,
        error: `Parameter "${key}"=${val} out of bounds [${spec.min}, ${spec.max}]${spec.unit ? ` ${spec.unit}` : ''}.`,
      }
    }
  }

  return { ok: true, params: merged }
}

/**
 * Estimate fallback `[widthMm, heightMm, depthMm]` from common parametric keys
 * when placing an offline custom item before live `.glb` forging.
 */
export function estimateRecipeBoundsMm(
  _recipe: CatalogRecipeRecord,
  params: Readonly<Record<string, number>>,
): readonly [number, number, number] {
  const entries = Object.entries(params)
  const findKey = (re: RegExp) => entries.find(([k]) => re.test(k))?.[1]
  const w = findKey(/(?:^|_)(?:w|width|span|len|length|diam|dia|od)(?:_|$)/i) ?? 600
  const h = findKey(/(?:^|_)(?:h|height|rise|tall)(?:_|$)/i) ?? 600
  const d = findKey(/(?:^|_)(?:d|depth|thick|jamb|proj)(?:_|$)/i) ?? 200
  return [
    Math.max(20, Math.round(Number.isFinite(w) ? w : 600)),
    Math.max(20, Math.round(Number.isFinite(h) ? h : 600)),
    Math.max(20, Math.round(Number.isFinite(d) ? d : 200)),
  ]
}

export interface ForgeBridgeHealth {
  readonly ok: boolean
  readonly url: string
  readonly recipesCount?: number
  readonly customForgedCount?: number
  readonly error?: string
}

function resolveBridgeModelUrl(bridgeBase: string, rawModelUrl: string): string {
  const trimmed = String(rawModelUrl ?? '').trim()
  if (!isSafeAssetBaseUrl(trimmed)) {
    throw new Error(`Forge bridge returned unsafe modelUrl: "${String(rawModelUrl)}"`)
  }
  if (trimmed.startsWith('/')) {
    return `${bridgeBase}${trimmed}`
  }
  return trimmed
}

function buildRequestSignal(timeoutMs: number, externalSignal?: AbortSignal): AbortSignal {
  const timeoutSig = AbortSignal.timeout(timeoutMs)
  if (!externalSignal) return timeoutSig
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([externalSignal, timeoutSig])
  }
  return externalSignal
}

/**
 * Probe a live `solidcraft-glb-forge` HTTP bridge (`GET /health`).
 */
export async function checkForgeBridgeHealth(
  bridgeUrl: string = DEFAULT_FORGE_BRIDGE_URL,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<ForgeBridgeHealth> {
  const trimmed = String(bridgeUrl ?? '').trim().replace(/\/+$/, '')
  if (!isSafeHttpUrl(trimmed)) {
    return { ok: false, url: trimmed, error: 'Forge bridge URL must be a valid http:// or https:// URL.' }
  }
  try {
    const res = await fetchImpl(`${trimmed}/health`, {
      method: 'GET',
      signal: buildRequestSignal(5_000, signal),
    })
    if (!res.ok) {
      return { ok: false, url: trimmed, error: `Bridge returned HTTP ${res.status}` }
    }
    const json = (await res.json()) as {
      ok?: boolean
      data?: { recipesCount?: number; customForgedCount?: number }
    }
    return {
      ok: Boolean(json?.ok),
      url: trimmed,
      recipesCount: json?.data?.recipesCount,
      customForgedCount: json?.data?.customForgedCount,
    }
  } catch (err) {
    return {
      ok: false,
      url: trimmed,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

/**
 * Request on-demand B-rep CAD forging from a live `solidcraft-glb-forge` HTTP bridge (`POST /api/forge`).
 */
export async function forgeCustomItemOnBridge(
  bridgeUrl: string,
  request: ForgeCustomItemRequest,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<ForgeCustomItemResult> {
  const trimmed = String(bridgeUrl ?? '').trim().replace(/\/+$/, '')
  if (!isSafeHttpUrl(trimmed)) {
    throw new Error('Forge bridge URL must be a valid http:// or https:// URL without credentials or traversal.')
  }
  const recipe = getRecipeById(request.recipeId)
  if (recipe && request.params) {
    const check = validateCustomRecipeParams(recipe, request.params)
    if (!check.ok) throw new Error(check.error)
  }

  const res = await fetchImpl(`${trimmed}/api/forge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal: buildRequestSignal(90_000, signal),
  })

  const json = (await res.json().catch(() => null)) as {
    ok?: boolean
    summary?: string
    error?: { message?: string }
    data?: ForgeCustomItemResult
  } | null

  if (!res.ok || !json?.ok || !json.data) {
    const msg = json?.error?.message || json?.summary || `Forge bridge failed with HTTP ${res.status}`
    throw new Error(msg)
  }

  const data = json.data
  const resolvedUrl = resolveBridgeModelUrl(trimmed, data.modelUrl)
  return { ...data, modelUrl: resolvedUrl }
}

/**
 * Register a brand-new real-world product SKU from ANY brand or supply house
 * (Ferguson Plumbing Supply, Hajoca, Graybar, CED, ABC Supply, Marvin Pro Dealer, etc.)
 * on the live `solidcraft-glb-forge` HTTP bridge (`POST /api/skus/register`),
 * persisting it into `data/skus/user-skus.json`, forging its verified `.glb`,
 * and hydrating the in-memory SKU lookup registry immediately.
 */
export async function registerRealWorldSkuOnBridge(
  bridgeUrl: string,
  request: RegisterRealWorldSkuRequest,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<RegisterRealWorldSkuResult> {
  const trimmed = String(bridgeUrl ?? '').trim().replace(/\/+$/, '')
  if (!isSafeHttpUrl(trimmed)) {
    throw new Error('Forge bridge URL must be a valid http:// or https:// URL without credentials or traversal.')
  }
  if (request.specUrl && !isSafeHttpUrl(request.specUrl)) {
    throw new Error('specUrl must be a valid http:// or https:// URL.')
  }
  const recipe = getRecipeById(request.recipeId)
  if (recipe && request.params) {
    const check = validateCustomRecipeParams(recipe, request.params)
    if (!check.ok) throw new Error(check.error)
  }

  const res = await fetchImpl(`${trimmed}/api/skus/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal: buildRequestSignal(90_000, signal),
  })

  const json = (await res.json().catch(() => null)) as {
    ok?: boolean
    summary?: string
    error?: { message?: string }
    data?: RegisterRealWorldSkuResult
  } | null

  if (!res.ok || !json?.ok || !json.data) {
    const msg = json?.error?.message || json?.summary || `SKU registration failed with HTTP ${res.status}`
    throw new Error(msg)
  }
  const resolvedUrl = resolveBridgeModelUrl(trimmed, json.data.modelUrl)
  const dims: readonly [number, number, number] =
    Array.isArray(json.data.dimensionsMm) && json.data.dimensionsMm.length === 3
      ? json.data.dimensionsMm
      : [400, 400, 200]

  // Hydrate runtime SKU catalog so Catalog search, swap, and follow-up placements see it immediately
  if (json.data.record?.sku && json.data.record?.slug) {
    const hydratedRecord: CatalogSkuRecord = {
      ...json.data.record,
      modelPath: json.data.modelPath || `/skus/${json.data.record.slug}.glb`,
      dimensionsMm: dims,
      glbBytes: Number.isFinite(json.data.glbBytes) ? json.data.glbBytes : (json.data.record.glbBytes ?? 0),
      triangles: Number.isFinite(json.data.triangles) ? json.data.triangles : (json.data.record.triangles ?? 0),
    }
    try {
      registerRuntimeSku(hydratedRecord)
    } catch {
      // Do not fail bridge registration if a built-in SKU collision occurs locally
    }
  }

  return { ...json.data, modelUrl: resolvedUrl, dimensionsMm: dims }
}
