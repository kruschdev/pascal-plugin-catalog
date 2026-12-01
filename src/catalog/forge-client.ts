/**
 * Framework-free parametric recipe lookup, parameter validation, and live
 * `solidcraft-glb-forge` HTTP bridge client (`POST /api/forge`, `GET /health`).
 * Zero React, Three.js, or `@pascal-app/*` imports.
 */

import { BUILTIN_RECIPE_MANIFEST } from './recipes-manifest'
import { isSafeAssetBaseUrl, isSafeBridgeUrl, isSafeHttpUrl, registerRuntimeSku } from './search'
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
 * Search parametric B-rep CAD recipes by trade, buildMode (`manufactured` | `site-built`), and/or keyword.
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
  if (filter.limit !== undefined) {
    if (typeof filter.limit !== 'number' || !Number.isFinite(filter.limit) || filter.limit <= 0) {
      return []
    }
    return list.slice(0, Math.floor(filter.limit))
  }
  return list.slice()
}

/**
 * Validate and merge user parameter overrides against a recipe's `parameterSchema` bounds.
 */
export function validateCustomRecipeParams(
  recipe: CatalogRecipeRecord,
  overrides: Readonly<Record<string, number>> = {},
): { ok: true; params: Record<string, number> } | { ok: false; error: string } {
  if (overrides === null || typeof overrides !== 'object' || Array.isArray(overrides)) {
    return { ok: false, error: `Parameters for recipe "${recipe.id}" must be a plain object.` }
  }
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
 * Sanitize untrusted scene `customParams` against a recipe's `parameterSchema` using
 * `Object.hasOwn` and `[min, max]` clamping (plus integer rounding when `spec.type === 'integer'`).
 */
export function sanitizeRecipeParams(
  recipe: CatalogRecipeRecord,
  rawParams?: unknown,
): Record<string, number> {
  const merged: Record<string, number> = Object.assign(Object.create(null), recipe.defaultParams)
  if (rawParams && typeof rawParams === 'object' && !Array.isArray(rawParams)) {
    for (const [key, rawVal] of Object.entries(rawParams as Record<string, unknown>)) {
      if (!Object.hasOwn(recipe.parameterSchema, key)) continue
      if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) continue
      const spec = recipe.parameterSchema[key]!
      const clamped = Math.min(spec.max, Math.max(spec.min, rawVal))
      merged[key] = spec.type === 'integer' ? Math.round(clamped) : clamped
    }
  }
  return { ...merged }
}

const SUB_FEATURE_DEPTH_KEY_RE =
  /^(?:bolt_d|ko_d|pipe_id|branch_d|round_d|sweep_d|drum_d|shade_d|trim_d|tank_d)$/i

/**
 * Estimate fallback `[widthMm, heightMm, depthMm]` from common parametric keys
 * when placing an offline custom item before live `.glb` forging.
 */
export function estimateRecipeBoundsMm(
  recipe: CatalogRecipeRecord,
  params: Readonly<Record<string, number>>,
): readonly [number, number, number] {
  const id = String(recipe.id || '').trim().toLowerCase()
  const safeParams = params && typeof params === 'object' && !Array.isArray(params) ? params : {}
  const p = (key: string): number | undefined => {
    const val = Object.hasOwn(safeParams, key) ? safeParams[key] : undefined
    return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : undefined
  }
  const clamp = (val: number | undefined, fallback: number): number =>
    Math.max(20, Math.round(typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : fallback))

  // Multi-step stair flight total rise & total run
  if (id === 'millwork-stair-flight') {
    const risers = Math.max(3, Math.round(p('risers') ?? 10))
    const riseMm = p('rise_mm') ?? 184
    const runMm = p('run_mm') ?? 267
    return [clamp(p('stair_w'), 1067), clamp(risers * riseMm, 1840), clamp(Math.max(1, risers - 1) * runMm, 2403)]
  }

  // Garage door opener & safety reversing sensors (threshold-grounded at y = 0)
  if (id === 'door-garage-opener') {
    const doorW = p('door_w') ?? 3450
    const mountH = Math.max(p('mount_h') ?? 2580, p('door_h') ?? 2400) + 180
    const totalDepth = (p('rail_len') ?? 3050) + 360
    return [clamp(doorW, 3450), clamp(mountH, 2760), clamp(totalDepth, 3410)]
  }
  if (id === 'door-garage-safety-sensors') {
    const openingW = p('opening_w') ?? 3450
    const jambOffset = p('jamb_offset') ?? 70
    const mountH = p('mount_h') ?? 152
    return [clamp(openingW + jambOffset * 2, 3590), clamp(mountH + 80, 232), clamp(Math.max(95, jambOffset + 50), 120)]
  }

  // Sliding barn door spans full overhead track_w and door_h + roller hanger clearance
  if (id === 'door-sliding-barn') {
    const spanW = Math.max(p('track_w') ?? 0, p('door_w') ?? 0)
    const totalH = (p('door_h') ?? 2134) + 150
    return [clamp(spanW || undefined, 1830), clamp(totalH, 2284), clamp(p('frame_d') ?? p('jamb_d'), 78)]
  }

  // Multi-port PEX distribution manifold
  if (id === 'plumbing-pex-manifold') {
    const ports = Math.max(2, Math.round(p('ports') ?? 6))
    const pitch = p('port_pitch') ?? 38
    const trunkD = p('trunk_d') ?? 32
    const branchD = p('branch_d') ?? 16
    return [clamp(ports * pitch + trunkD, 260), clamp(trunkD + branchD * 3, 80), clamp(trunkD * 2, 64)]
  }

  // Square structural base plate
  if (id === 'structural-base-plate') {
    const plateW = p('plate_w') ?? 200
    const totalH = (p('plate_t') ?? 14) + (p('post_h') ?? 140)
    return [clamp(plateW, 200), clamp(totalH, 154), clamp(p('plate_d') ?? plateW, 200)]
  }

  // Countertop slab with splash & apron height
  if (id === 'surfaces-counter-slab') {
    const totalH = (p('slab_t') ?? 30) + (p('splash_h') ?? 100) + (p('apron_h') ?? 70)
    return [clamp(p('slab_w'), 900), clamp(totalH, 200), clamp(p('slab_d'), 650)]
  }

  // Attic insulation stack
  if (id === 'surfaces-insulation-attic-stack') {
    const modW = p('module_w') ?? 600
    const totalH = Math.max(p('joist_h') ?? 184, p('blown_h') ?? 340) + 16
    return [clamp(modW, 600), clamp(totalH, 356), clamp(p('module_d') ?? modW, 600)]
  }

  const entries = Object.entries(safeParams).filter(
    (e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]) && e[1] > 0,
  )
  const findKey = (re: RegExp, exclude?: RegExp) =>
    entries.find(([k]) => re.test(k) && (!exclude || !exclude.test(k)))?.[1]
  const sumKeys = (re: RegExp) => entries.reduce((acc, [k, v]) => (re.test(k) ? acc + v : acc), 0)

  // Horizontal roof panel assemblies (panel_w × deck_t/rib_h × panel_l)
  if (p('panel_l') !== undefined || id.includes('-roof')) {
    const panelW = p('panel_w') ?? 600
    const panelL = p('panel_l') ?? panelW
    const deckT = p('deck_t') ?? 16
    const profileH = p('rib_h') ?? (id === 'surfaces-roof-clay-barrel' ? 70 : 20)
    return [clamp(panelW, 600), clamp(deckT + profileH, 36), clamp(panelL, 600)]
  }

  // Horizontal flooring slab modules (module_w × sum(*_t) × module_d/module_w)
  if (p('module_w') !== undefined && p('panel_h') === undefined) {
    const modW = p('module_w')!
    const modD = p('module_d') ?? modW
    const layerThickness = sumKeys(/(?:^|_)t$/i)
    return [clamp(modW, 600), clamp(layerThickness > 0 ? layerThickness : undefined, 28), clamp(modD, 600)]
  }

  // Round / circular diameter-based fixtures & windows
  const circularDia = findKey(
    /(?:^|_)(?:diameter|diam|dia|od|duct_d|sweep_d|drum_d|shade_d|trim_d|tank_d)(?:_|$)/i,
    SUB_FEATURE_DEPTH_KEY_RE.source ? /^(?:bolt_d|ko_d|pipe_id|branch_d)$/i : undefined,
  )
  const explicitDepth = findKey(/(?:^|_)(?:d|depth|thick|jamb|proj)(?:_|$)/i, SUB_FEATURE_DEPTH_KEY_RE)
  if (id === 'window-round-accent' && circularDia !== undefined) {
    return [clamp(circularDia, 914), clamp(circularDia, 914), clamp(explicitDepth, 125)]
  }

  const w = findKey(/(?:^|_)(?:w|width|span|len|length)(?:_|$)/i) ?? circularDia ?? 600
  const h = findKey(/(?:^|_)(?:h|height|rise|tall)(?:_|$)/i) ?? circularDia ?? 600

  let dFallback: number | undefined = explicitDepth ?? p('panel_l') ?? p('flange_w')
  if (dFallback === undefined && p('panel_w') !== undefined && p('panel_h') !== undefined) {
    const wallLayerT = sumKeys(/(?:_t|_relief)$/i)
    if (wallLayerT > 0) dFallback = wallLayerT
  }
  if (dFallback === undefined) {
    dFallback = p('plate_w') ?? p('module_w') ?? (circularDia !== undefined ? circularDia : 200)
  }

  return [clamp(w, 600), clamp(h, 600), clamp(dFallback, 200)]
}

export interface ForgeBridgeHealth {
  readonly ok: boolean
  readonly url: string
  readonly recipesCount?: number
  readonly customForgedCount?: number
  readonly error?: string
}

function resolveBridgeModelUrl(bridgeBase: string, rawModelUrl: string): string {
  const cleanBase = String(bridgeBase ?? '').trim().replace(/\/+$/, '')
  if (!isSafeBridgeUrl(cleanBase)) {
    throw new Error(`Invalid forge bridge base URL: "${String(bridgeBase)}"`)
  }
  const trimmed = String(rawModelUrl ?? '').trim()
  if (!isSafeAssetBaseUrl(trimmed)) {
    throw new Error(`Forge bridge returned unsafe modelUrl: "${String(rawModelUrl)}"`)
  }
  let resolved: string
  if (trimmed.startsWith('./')) {
    const rel = trimmed.replace(/^\.\/+/, '')
    if (!rel) {
      throw new Error(`Forge bridge returned unsafe modelUrl: "${String(rawModelUrl)}"`)
    }
    resolved = `${cleanBase}/${rel}`
  } else if (trimmed.startsWith('/')) {
    resolved = `${cleanBase}${trimmed}`
  } else {
    resolved = trimmed
  }
  if (!isSafeAssetBaseUrl(resolved)) {
    throw new Error(`Forge bridge returned unsafe modelUrl: "${String(rawModelUrl)}"`)
  }
  const expectedOrigin = new URL(cleanBase).origin
  const actualOrigin = new URL(resolved).origin
  if (actualOrigin !== expectedOrigin) {
    throw new Error(
      `Forge bridge returned cross-origin modelUrl "${resolved}" (expected origin "${expectedOrigin}").`,
    )
  }
  return resolved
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
  if (!isSafeBridgeUrl(trimmed)) {
    return {
      ok: false,
      url: trimmed,
      error: 'Forge bridge URL must be a valid http:// or https:// URL without query/fragment.',
    }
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

function isValidDimensionsMm(val: unknown): val is readonly [number, number, number] {
  return (
    Array.isArray(val) &&
    val.length === 3 &&
    val.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)
  )
}

function normalizeBridgeSkuModelPath(rawModelPath: unknown, slug: string): string {
  const candidate = String(rawModelPath ?? '').trim()
  if (candidate && isSafeAssetBaseUrl(candidate)) {
    // Strip leading ./, /, or /skus/ prefix so modelPath aligns with built-in `./sku-*.glb` relative convention
    const stripped = candidate
      .replace(/^\.\//, '')
      .replace(/^\/+/, '')
      .replace(/^skus\/+/i, '')
    if (
      stripped &&
      isSafeAssetBaseUrl(`./${stripped}`) &&
      !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(stripped) &&
      !stripped.split('/').some((seg) => !seg || seg === '.' || seg === '..')
    ) {
      return `./${stripped}`
    }
  }
  const safeSlug = String(slug || '').trim().replace(/[^a-zA-Z0-9._-]/g, '-') || 'custom'
  return `./${safeSlug}.glb`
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
  if (!isSafeBridgeUrl(trimmed)) {
    throw new Error('Forge bridge URL must be a valid http:// or https:// URL without credentials, query, fragment, or traversal.')
  }
  const recipe = getRecipeById(request.recipeId)
  if (recipe) {
    const check = validateCustomRecipeParams(recipe, request.params === undefined ? {} : request.params)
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
  const dims: readonly [number, number, number] = isValidDimensionsMm(data.dimensionsMm)
    ? [data.dimensionsMm[0], data.dimensionsMm[1], data.dimensionsMm[2]]
    : recipe
      ? estimateRecipeBoundsMm(recipe, request.params ?? recipe.defaultParams)
      : [400, 400, 200]
  return { ...data, modelUrl: resolvedUrl, dimensionsMm: dims }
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
  if (!isSafeBridgeUrl(trimmed)) {
    throw new Error('Forge bridge URL must be a valid http:// or https:// URL without credentials, query, fragment, or traversal.')
  }
  if (request.specUrl && !isSafeHttpUrl(request.specUrl)) {
    throw new Error('specUrl must be a valid http:// or https:// URL.')
  }
  const recipe = getRecipeById(request.recipeId)
  if (recipe?.buildMode === 'site-built') {
    throw new Error(
      `Recipe "${recipe.id}" is a site-built assembly that explodes into raw materials. Use forgeCustomItemOnBridge instead.`,
    )
  }
  if (recipe) {
    const check = validateCustomRecipeParams(recipe, request.params === undefined ? {} : request.params)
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
  const dims: readonly [number, number, number] = isValidDimensionsMm(json.data.dimensionsMm)
    ? [json.data.dimensionsMm[0], json.data.dimensionsMm[1], json.data.dimensionsMm[2]]
    : [400, 400, 200]

  // Hydrate runtime SKU catalog so Catalog search, swap, and follow-up placements see it immediately
  if (json.data.record?.sku && json.data.record?.slug) {
    const rawRecSpec = json.data.record.specUrl
    const safeSpecUrl =
      typeof rawRecSpec === 'string' && rawRecSpec.trim() !== '' && isSafeHttpUrl(rawRecSpec)
        ? rawRecSpec.trim()
        : undefined
    const safeModelPath = normalizeBridgeSkuModelPath(json.data.modelPath, json.data.record.slug)
    const hydratedRecord: CatalogSkuRecord = {
      ...json.data.record,
      ...(safeSpecUrl ? { specUrl: safeSpecUrl } : { specUrl: undefined }),
      modelPath: safeModelPath,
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
