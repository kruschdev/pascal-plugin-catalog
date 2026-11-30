/**
 * Syncs the compact verified SKU manifest from `../solidcraft-glb-forge/out/skus/catalog.json`
 * into `src/catalog/sku-manifest.ts` and all verified parametric recipe schemas into
 * `src/catalog/recipes-manifest.ts` so `@kruschdev/pascal-plugin-catalog/catalog` ships
 * lightweight typed metadata (zero `.glb` binaries bloated into npm).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isSafeAssetBaseUrl, isSafeHttpUrl } from '../src/catalog/search'
import { getRecipeBuildMode } from '../src/catalog/site-built-materials'

const root = fileURLToPath(new URL('..', import.meta.url))
const forgeRoot = process.env.SOLIDCRAFT_FORGE_ROOT
  ? path.resolve(process.env.SOLIDCRAFT_FORGE_ROOT)
  : path.resolve(root, '..', 'solidcraft-glb-forge')
const srcCatalog = path.join(forgeRoot, 'out', 'skus', 'catalog.json')
const srcRecipesJs = path.join(forgeRoot, 'src', 'recipes', 'index.js')
const dstManifest = path.join(root, 'src', 'catalog', 'sku-manifest.ts')
const dstRecipesManifest = path.join(root, 'src', 'catalog', 'recipes-manifest.ts')
const legacyJson = path.join(root, 'src', 'catalog', 'sku-manifest.json')

if (!fs.existsSync(srcCatalog)) {
  console.error(`Source SKU catalog not found at ${srcCatalog}. Run "npm run build:skus" in solidcraft-glb-forge first.`)
  process.exit(1)
}
if (!fs.existsSync(srcRecipesJs)) {
  console.error(`Source recipes module not found at ${srcRecipesJs}.`)
  process.exit(1)
}

// Validate & build both manifests in memory BEFORE mutating any output files on disk
const raw = JSON.parse(fs.readFileSync(srcCatalog, 'utf8'))
const seenSkus = new Set<string>()
const verified = (raw.items || [])
  .filter((it: { verified?: boolean }) => it.verified === true)
  .map((it: Record<string, unknown>) => {
    const sku = String(it.sku || '').trim()
    if (!sku || seenSkus.has(sku.toLowerCase())) {
      throw new Error(`Invalid or duplicate SKU "${sku}" in ${srcCatalog}`)
    }
    seenSkus.add(sku.toLowerCase())
    if (
      !Array.isArray(it.dimensionsMm) ||
      it.dimensionsMm.length !== 3 ||
      !it.dimensionsMm.every((d: unknown) => typeof d === 'number' && Number.isFinite(d) && d > 0)
    ) {
      throw new Error(`SKU "${sku}" is missing valid 3-element positive finite dimensionsMm`)
    }
    if (typeof it.estUnitPriceUsd !== 'number' || !Number.isFinite(it.estUnitPriceUsd) || it.estUnitPriceUsd < 0) {
      throw new Error(`SKU "${sku}" has invalid estUnitPriceUsd (${String(it.estUnitPriceUsd)})`)
    }
    const modelPath = String(it.modelPath ?? '').trim()
    if (!modelPath || !isSafeAssetBaseUrl(modelPath) || modelPath.startsWith('http://') || modelPath.startsWith('https://')) {
      throw new Error(`SKU "${sku}" has unsafe modelPath "${modelPath}"`)
    }
    const spec = typeof it.specUrl === 'string' ? it.specUrl.trim() : ''
    if (spec && !isSafeHttpUrl(spec)) {
      throw new Error(`SKU "${sku}" has unsafe specUrl "${spec}"`)
    }
    return {
      sku,
      slug: it.slug,
      manufacturer: it.manufacturer,
      series: it.series,
      name: it.name,
      trade: it.trade,
      recipeId: it.recipeId,
      category: it.category,
      retailCategory: it.retailCategory,
      retailChannel: it.retailChannel,
      csiDivision: it.csiDivision,
      nominalCallout: it.nominalCallout,
      ...(it.pascalSkuId ? { pascalSkuId: it.pascalSkuId } : {}),
      ...(spec ? { specUrl: spec } : {}),
      unitOfMeasure: it.unitOfMeasure,
      estUnitPriceUsd: it.estUnitPriceUsd,
      ...(it.dimensionsImperial ? { dimensionsImperial: it.dimensionsImperial } : {}),
      dimensionsMm: it.dimensionsMm,
      glbBytes: it.glbBytes,
      triangles: it.triangles,
      modelPath,
    }
  })
  .sort((a: { sku: string }, b: { sku: string }) => a.sku.localeCompare(b.sku))

const recipesModuleUrl = pathToFileURL(srcRecipesJs).href
const { listRecipes } = (await import(recipesModuleUrl)) as {
  listRecipes: () => Array<{
    id: string
    trade: string
    category: string
    codeRef: string
    description?: string
    defaultChordMm?: number
    parameterSchema: Record<string, { type: string; min: number; max: number; unit?: string }>
    variants?: Array<{ slug: string; name: string; params: Record<string, number> }>
  }>
}
const recipeItems = listRecipes()
  .map((r) => {
    const v0 = Array.isArray(r.variants) && r.variants[0] ? r.variants[0] : null
    const fallbackParams: Record<string, number> = {}
    for (const [k, spec] of Object.entries(r.parameterSchema || {})) {
      const mid = (spec.min + spec.max) / 2
      fallbackParams[k] = spec.type === 'integer' ? Math.round(mid) : Number(mid.toFixed(1))
    }
    return {
      id: r.id,
      trade: r.trade,
      buildMode: getRecipeBuildMode(r.id),
      category: r.category,
      codeRef: r.codeRef,
      description: r.description || v0?.name || r.id,
      defaultChordMm: r.defaultChordMm ?? 0.6,
      parameterSchema: r.parameterSchema,
      defaultName: v0?.name || r.id,
      defaultParams: { ...fallbackParams, ...(v0?.params ?? {}) },
    }
  })
  .sort((a, b) => a.id.localeCompare(b.id))

const payload = {
  version: 1,
  license: 'MIT',
  generator: raw.generator || 'solidcraft-glb-forge',
  count: verified.length,
  items: verified,
}
const tsSource = [
  '/* Auto-generated by scripts/sync-sku-manifest.ts — do not hand-edit. */',
  "import type { CatalogManifest } from './types'",
  '',
  `const RAW_MANIFEST_JSON = ${JSON.stringify(JSON.stringify(payload))}`,
  '',
  'export const BUILTIN_SKU_MANIFEST: CatalogManifest = /*#__PURE__*/ JSON.parse(RAW_MANIFEST_JSON) as CatalogManifest',
  '',
].join('\n')

const recipesPayload = {
  version: 1,
  count: recipeItems.length,
  recipes: recipeItems,
}
const recipesTsSource = [
  '/* Auto-generated by scripts/sync-sku-manifest.ts — do not hand-edit. */',
  "import type { CatalogRecipeManifest } from './types'",
  '',
  `const RAW_RECIPES_JSON = ${JSON.stringify(JSON.stringify(recipesPayload))}`,
  '',
  'export const BUILTIN_RECIPE_MANIFEST: CatalogRecipeManifest = /*#__PURE__*/ JSON.parse(RAW_RECIPES_JSON) as CatalogRecipeManifest',
  '',
].join('\n')

fs.mkdirSync(path.dirname(dstManifest), { recursive: true })
if (fs.existsSync(legacyJson)) fs.rmSync(legacyJson)
fs.writeFileSync(dstManifest, tsSource)
fs.writeFileSync(dstRecipesManifest, recipesTsSource)

const kb = (Buffer.byteLength(tsSource) / 1024).toFixed(1)
const recipesKb = (Buffer.byteLength(recipesTsSource) / 1024).toFixed(1)
console.log(`Synced ${verified.length} verified SKUs (${kb} KB) -> ${path.relative(root, dstManifest)}`)
console.log(`Synced ${recipeItems.length} parametric recipes (${recipesKb} KB) -> ${path.relative(root, dstRecipesManifest)}`)
