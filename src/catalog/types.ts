/**
 * Framework-free types for `@kruschdev/pascal-plugin-catalog/catalog`.
 */

export const CATALOG_TRADES = [
  'fenestration',
  'outdoor',
  'lighting',
  'surfaces',
  'fixtures',
  'plumbing',
  'electrical',
  'hvac',
  'structural',
] as const

export type CatalogTrade = (typeof CATALOG_TRADES)[number]

export const TRADE_LABELS: Readonly<Record<CatalogTrade, string>> = {
  fenestration: 'Windows & Doors',
  outdoor: 'Lumber, Decking & Outdoor',
  lighting: 'Lighting, Fans & EV',
  surfaces: 'Surfaces, Roofing & Masonry',
  fixtures: 'Kitchen, Bath & Appliances',
  plumbing: 'Plumbing & DWV',
  electrical: 'Electrical & Panels',
  hvac: 'HVAC & Ductwork',
  structural: 'Structural Hardware',
}

export const TRADE_COLORS: Readonly<Record<CatalogTrade, string>> = {
  fenestration: '#2dd4bf',
  outdoor: '#84cc16',
  lighting: '#facc15',
  surfaces: '#c084fc',
  fixtures: '#fb923c',
  plumbing: '#38bdf8',
  electrical: '#fbbf24',
  hvac: '#34d399',
  structural: '#f87171',
}

export interface ImperialDimensions {
  readonly widthIn: number
  readonly heightIn: number
  readonly depthIn: number
}

export interface CatalogSkuRecord {
  readonly sku: string
  readonly slug: string
  readonly manufacturer: string
  readonly series: string
  readonly name: string
  readonly trade: CatalogTrade
  readonly recipeId: string
  readonly category: string
  readonly retailCategory: string
  readonly retailChannel: string
  readonly csiDivision: string
  readonly nominalCallout: string
  readonly pascalSkuId?: string
  readonly specUrl?: string
  readonly unitOfMeasure: string
  readonly estUnitPriceUsd: number
  readonly dimensionsImperial?: ImperialDimensions
  readonly dimensionsMm: readonly [number, number, number]
  readonly glbBytes: number
  readonly triangles: number
  readonly modelPath: string
}

export interface CatalogManifest {
  readonly version: number
  readonly license: string
  readonly generator: string
  readonly count: number
  readonly items: readonly CatalogSkuRecord[]
}

export interface CatalogAssetResolverConfig {
  /** Base URL or path prefix for pre-built static `.glb` assets (default `'/assets/skus/'`). */
  assetBaseUrl: string
  /** Optional live `solidcraft-glb-forge` HTTP bridge URL for custom on-demand forging. */
  forgeBridgeUrl?: string
}

export interface SkuSearchFilter {
  query?: string
  trade?: CatalogTrade | string
  manufacturer?: string
  department?: string
  recipeId?: string
  csiPrefix?: string
  pascalSkuId?: string
  maxPriceUsd?: number
  limit?: number
}

export interface CatalogFacets {
  readonly totalSkus: number
  readonly manufacturersCount: number
  readonly pascalLinkedCount: number
  readonly totalKb: number
  readonly byTrade: Readonly<Record<string, number>>
  readonly byManufacturer: Readonly<Record<string, number>>
  readonly byDepartment: Readonly<Record<string, number>>
}

export interface RecipeParamSpec {
  readonly type: 'number' | 'integer'
  readonly min: number
  readonly max: number
  readonly unit?: string
}

export interface CatalogRecipeRecord {
  readonly id: string
  readonly trade: CatalogTrade
  readonly buildMode: 'manufactured' | 'site-built'
  readonly category: string
  readonly codeRef: string
  readonly description: string
  readonly defaultChordMm: number
  readonly parameterSchema: Readonly<Record<string, RecipeParamSpec>>
  readonly defaultName: string
  readonly defaultParams: Readonly<Record<string, number>>
}

export interface CatalogRecipeManifest {
  readonly version: number
  readonly count: number
  readonly recipes: readonly CatalogRecipeRecord[]
}

export interface ForgeCustomItemRequest {
  readonly recipeId: string
  readonly name?: string
  readonly params?: Readonly<Record<string, number>>
  readonly chordMm?: number
  readonly slug?: string
  readonly force?: boolean
}

export interface ForgeCustomItemResult {
  readonly cached: boolean
  readonly slug: string
  readonly recipeId: string
  readonly trade: CatalogTrade
  readonly category: string
  readonly codeRef: string
  readonly name: string
  readonly params: Readonly<Record<string, number>>
  readonly modelPath: string
  readonly modelUrl: string
  readonly dimensionsMm: readonly [number, number, number]
  readonly glbBytes: number
  readonly kb: number
  readonly triangles: number
  readonly elapsedMs: number
}

export interface RegisterRealWorldSkuRequest {
  readonly sku: string
  readonly manufacturer: string
  readonly retailChannel: string
  readonly recipeId: string
  readonly name?: string
  readonly series?: string
  readonly retailCategory?: string
  readonly csiDivision?: string
  readonly nominalCallout?: string
  readonly unitOfMeasure?: string
  readonly estUnitPriceUsd?: number
  readonly specUrl?: string
  readonly params?: Readonly<Record<string, number>>
  readonly overwrite?: boolean
}

export interface RegisterRealWorldSkuResult {
  readonly registered: boolean
  readonly updated: boolean
  readonly record: CatalogSkuRecord & { readonly specUrl?: string }
  readonly modelPath: string
  readonly modelUrl: string
  readonly dimensionsMm: readonly [number, number, number]
  readonly glbBytes: number
  readonly kb: number
  readonly triangles: number
  readonly elapsedMs: number
}

export interface CatalogSceneNodeLike {
  readonly id: string
  readonly type: string
  readonly name?: string
  readonly parentId?: string | null
  readonly metadata?: Readonly<Record<string, unknown>>
  readonly sku?: string
  readonly quantity?: number
  readonly roomName?: string
  readonly unitPriceOverrideUsd?: number
  readonly assetBaseUrlOverride?: string
  readonly customModelUrl?: string
  readonly customDimensionsMm?: readonly [number, number, number]
  readonly customRecipeId?: string
  readonly customTrade?: CatalogTrade
  readonly customParams?: Readonly<Record<string, number>>
  readonly customManufacturer?: string
  readonly customRetailChannel?: string
  readonly customCsiDivision?: string
  readonly customUnitOfMeasure?: string
  readonly customSpecUrl?: string
  readonly customBuildMode?: 'manufactured' | 'site-built'
  readonly position?: readonly [number, number, number]
  readonly rotation?: number
}
