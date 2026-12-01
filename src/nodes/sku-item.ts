/**
 * `catalog:sku-item` — Real-World Manufacturer & Home Depot 3D B-Rep SKU Node.
 *
 * Render-safe module: zero `@pascal-app/editor` or `react` imports.
 * Resolves exact real-world meter dimensions from `sku-manifest.json` immediately on frame 0
 * (preventing flicker and keeping headless/offline tests 100% deterministic), and asynchronously
 * hydrates the watertight SolidCraft `.glb` mesh via Three.js `GLTFLoader` when running in a
 * browser host with an active `assetBaseUrl` or live `solidcraft-glb-forge` HTTP bridge.
 */

import {
  BaseNode,
  type FloorplanGeometry,
  type GeometryContext,
  type NodeDefinition,
  type NodePort,
  nodeType,
  objectId,
} from '@pascal-app/core'
import {
  BoxGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  LoadingManager,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  type Texture,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { z } from 'zod'
import {
  CATALOG_TRADES,
  type CatalogAssetResolverConfig,
  DEFAULT_ASSET_BASE_URL,
  getRecipeById,
  getSkuByCode,
  isSafeAssetBaseUrl,
  isSafeBridgeUrl,
  isSafeHttpUrl,
  resolveSkuBoundsMeters,
  resolveSkuModelUrl,
  sanitizeAssetBaseUrl,
  TRADE_COLORS,
} from '../catalog'

let resolverConfig: CatalogAssetResolverConfig = {
  assetBaseUrl: DEFAULT_ASSET_BASE_URL,
}

interface GlbCacheEntry {
  promise: Promise<Group>
  activeReaders: number
  evicted: boolean
  template?: Group
  disposed: boolean
}

const MAX_GLB_CACHE = 64
const glbTemplateCache = new Map<string, GlbCacheEntry>()
let lazyGlbLoader: GLTFLoader | null = null

const MATERIAL_TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'lightMap',
  'envMap',
  'displacementMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularIntensityMap',
  'specularColorMap',
  'transmissionMap',
  'thicknessMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
] as const

function getGlbLoader(): GLTFLoader {
  if (!lazyGlbLoader) {
    const manager = new LoadingManager()
    manager.setURLModifier((url) => {
      // Allow blob: URLs produced internally by GLTFLoader for embedded GLB buffers/textures, plus safe http(s)/relative URLs
      if (url.startsWith('blob:') || isSafeAssetBaseUrl(url)) return url
      return 'invalid://blocked'
    })
    lazyGlbLoader = new GLTFLoader(manager)
  }
  return lazyGlbLoader
}

const MANAGED_CLONED_TEXTURES = new WeakSet<Texture>()

function disposeThreeSubtree(root: Object3D): void {
  const rawTextures = new Set<Texture>()
  const materials = new Set<Material>()
  root.traverse((obj) => {
    const candidate = obj as unknown as {
      geometry?: { dispose?: () => void }
      material?: Material | Material[]
      skeleton?: { boneTexture?: { dispose?: () => void } }
    }
    candidate.geometry?.dispose?.()
    candidate.skeleton?.boneTexture?.dispose?.()
    if (candidate.material) {
      const mats = Array.isArray(candidate.material) ? candidate.material : [candidate.material]
      for (const mat of mats) {
        if (!mat) continue
        materials.add(mat)
        const record = mat as unknown as Record<string, unknown>
        for (const key of MATERIAL_TEXTURE_KEYS) {
          const tex = record[key] as Texture | null | undefined
          if (tex && typeof tex.dispose === 'function' && !MANAGED_CLONED_TEXTURES.has(tex)) {
            rawTextures.add(tex)
          }
        }
      }
    }
  })
  for (const mat of materials) {
    mat.dispose()
  }
  for (const tex of rawTextures) {
    tex.dispose()
  }
}

function cloneMaterialWithTextures(
  mat: Material,
  matMap: Map<Material, Material>,
  texMap: Map<Texture, Texture>,
  texOwners: Map<Texture, Set<Material>>,
): Material {
  const existing = matMap.get(mat)
  if (existing) return existing
  const cloned = mat.clone()
  matMap.set(mat, cloned)
  const src = mat as unknown as Record<string, unknown>
  const dst = cloned as unknown as Record<string, unknown>
  const ownedTextures = new Set<Texture>()
  for (const key of MATERIAL_TEXTURE_KEYS) {
    const tex = src[key] as Texture | null | undefined
    if (tex && typeof tex.clone === 'function') {
      let clonedTex = texMap.get(tex)
      if (!clonedTex) {
        clonedTex = tex.clone()
        clonedTex.needsUpdate = true
        MANAGED_CLONED_TEXTURES.add(clonedTex)
        texMap.set(tex, clonedTex)
      }
      dst[key] = clonedTex
      ownedTextures.add(clonedTex)
      let owners = texOwners.get(clonedTex)
      if (!owners) {
        owners = new Set<Material>()
        texOwners.set(clonedTex, owners)
      }
      owners.add(cloned)
    }
  }
  if (ownedTextures.size > 0) {
    const onDispose = () => {
      cloned.removeEventListener('dispose', onDispose)
      for (const clonedTex of ownedTextures) {
        const owners = texOwners.get(clonedTex)
        if (owners) {
          owners.delete(cloned)
          if (owners.size === 0) {
            texOwners.delete(clonedTex)
            clonedTex.dispose()
          }
        }
      }
    }
    cloned.addEventListener('dispose', onDispose)
  }
  return cloned
}

export function cloneIsolatedTemplate(template: Group): Group {
  const clone = template.clone(true)
  const matMap = new Map<Material, Material>()
  const texMap = new Map<Texture, Texture>()
  const texOwners = new Map<Texture, Set<Material>>()
  clone.traverse((obj) => {
    const candidate = obj as unknown as {
      geometry?: { clone?: () => unknown }
      material?: Material | Material[]
    }
    if (candidate.geometry && typeof candidate.geometry.clone === 'function') {
      candidate.geometry = candidate.geometry.clone() as { clone?: () => unknown }
    }
    if (Array.isArray(candidate.material)) {
      candidate.material = candidate.material.map((m) =>
        m ? cloneMaterialWithTextures(m, matMap, texMap, texOwners) : m,
      )
    } else if (candidate.material) {
      candidate.material = cloneMaterialWithTextures(candidate.material, matMap, texMap, texOwners)
    }
  })
  return clone
}

function isAttachedToActiveHierarchy(obj: Object3D, originalRoot: Object3D): boolean {
  let cur: Object3D | null = obj
  let depth = 0
  while (cur.parent && depth < 256) {
    cur = cur.parent
    depth += 1
  }
  if (depth === 0 || depth >= 256) return false
  // Unreparented standalone Three.js usage stays under `originalRoot`; once reparented by Pascal GeometrySystem,
  // strictly require attachment to a live Three.js Scene so removed/detached host groups never hydrate GPU buffers.
  return cur === originalRoot || Boolean((cur as { isScene?: boolean }).isScene)
}

function disposeCacheEntryIfIdle(entry: GlbCacheEntry): void {
  if (!entry.evicted || entry.disposed || entry.activeReaders > 0 || !entry.template) return
  entry.disposed = true
  const tpl = entry.template
  entry.template = undefined
  tpl.userData.__disposed = true
  disposeThreeSubtree(tpl)
}

function evictCacheEntry(entry: GlbCacheEntry): void {
  entry.evicted = true
  if (entry.template) {
    disposeCacheEntryIfIdle(entry)
  } else {
    void entry.promise.then(() => disposeCacheEntryIfIdle(entry)).catch(() => {})
  }
}

/**
 * Configure how `@kruschdev/pascal-plugin-catalog/render` resolves verified `.glb` meshes
 * (e.g. local `/assets/skus/`, a Cloudflare R2/S3 CDN URL, or an optional local forge HTTP bridge).
 * Invalid or unsafe URL schemes (`javascript:`, `data:`, `file:`, `//`, `..`) are rejected.
 */
export function configureCatalogAssetResolver(patch: Partial<CatalogAssetResolverConfig>): CatalogAssetResolverConfig {
  const nextAssetBaseUrl =
    typeof patch.assetBaseUrl === 'string' && isSafeAssetBaseUrl(patch.assetBaseUrl)
      ? sanitizeAssetBaseUrl(patch.assetBaseUrl)
      : resolverConfig.assetBaseUrl

  let nextForgeBridgeUrl = resolverConfig.forgeBridgeUrl
  if (patch.forgeBridgeUrl !== undefined) {
    const trimmed = String(patch.forgeBridgeUrl ?? '').trim().replace(/\/+$/, '')
    if (!trimmed) {
      nextForgeBridgeUrl = undefined
    } else if (isSafeBridgeUrl(trimmed)) {
      nextForgeBridgeUrl = trimmed
    }
  }

  resolverConfig = {
    assetBaseUrl: nextAssetBaseUrl,
    ...(nextForgeBridgeUrl ? { forgeBridgeUrl: nextForgeBridgeUrl } : {}),
  }
  return { ...resolverConfig }
}

/**
 * Return the active `.glb` asset resolver configuration.
 */
export function getCatalogAssetResolver(): Readonly<CatalogAssetResolverConfig> {
  return { ...resolverConfig }
}

/**
 * Clear the in-memory `GLTFLoader` template cache and dispose cached GPU geometries/materials
 * safely once any active in-flight hydration readers complete.
 */
export function clearCatalogGlbCache(): void {
  const entries = [...glbTemplateCache.values()]
  glbTemplateCache.clear()
  for (const entry of entries) {
    evictCacheEntry(entry)
  }
}

function acquireGlbTemplateEntry(url: string): GlbCacheEntry {
  const cached = glbTemplateCache.get(url)
  if (cached && !cached.evicted && !cached.disposed) {
    // Refresh LRU recency
    glbTemplateCache.delete(url)
    glbTemplateCache.set(url, cached)
    return cached
  }
  if (glbTemplateCache.size >= MAX_GLB_CACHE) {
    const oldestKey = glbTemplateCache.keys().next().value
    if (oldestKey !== undefined) {
      const oldest = glbTemplateCache.get(oldestKey)
      glbTemplateCache.delete(oldestKey)
      if (oldest) {
        evictCacheEntry(oldest)
      }
    }
  }
  const entry: GlbCacheEntry = {
    promise: Promise.resolve(new Group()),
    activeReaders: 0,
    evicted: false,
    disposed: false,
  }
  entry.promise = getGlbLoader()
    .loadAsync(url)
    .then((gltf) => {
      const template = new Group()
      template.name = `sku-glb:${url}`
      gltf.scene.traverse((obj) => {
        if ((obj as Mesh).isMesh) {
          const mesh = obj as Mesh
          mesh.castShadow = true
          mesh.receiveShadow = true
        }
      })
      template.add(gltf.scene)
      entry.template = template
      if (entry.evicted) {
        disposeCacheEntryIfIdle(entry)
      }
      return template
    })
    .catch((err) => {
      if (glbTemplateCache.get(url) === entry) {
        glbTemplateCache.delete(url)
      }
      throw err
    })
  glbTemplateCache.set(url, entry)
  return entry
}

async function loadIsolatedGlbClone(url: string): Promise<Group> {
  if (!isSafeAssetBaseUrl(url)) {
    throw new Error(`Unsafe GLB URL rejected: ${url}`)
  }
  const entry = acquireGlbTemplateEntry(url)
  entry.activeReaders += 1
  try {
    const template = await entry.promise
    if (entry.disposed || template.userData.__disposed) {
      throw new Error(`GLB template was disposed before cloning: ${url}`)
    }
    return cloneIsolatedTemplate(template)
  } finally {
    entry.activeReaders -= 1
    disposeCacheEntryIfIdle(entry)
  }
}

function safeNum(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

export const CatalogSkuItemNode = BaseNode.extend({
  id: objectId('catsku'),
  type: nodeType('catalog:sku-item'),
  sku: z.string().trim().min(3).default('AND-400-TW3050'),
  position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]).default([0, 0, 0]),
  rotation: z.number().finite().default(0),
  quantity: z.number().int().min(1).max(500).default(1),
  roomName: z.string().default('Unassigned'),
  unitPriceOverrideUsd: z.number().finite().min(0).optional(),
  assetBaseUrlOverride: z.string().refine((v) => v.trim() === '' || isSafeAssetBaseUrl(v), 'Unsafe assetBaseUrlOverride').optional(),
  customModelUrl: z.string().refine((v) => v.trim() === '' || isSafeAssetBaseUrl(v), 'Unsafe customModelUrl').optional(),
  customDimensionsMm: z.tuple([z.number().finite().positive(), z.number().finite().positive(), z.number().finite().positive()]).optional(),
  customRecipeId: z.string().optional(),
  customTrade: z.enum(CATALOG_TRADES).optional(),
  customParams: z.record(z.string(), z.number().finite()).optional(),
  customManufacturer: z.string().optional(),
  customRetailChannel: z.string().optional(),
  customCsiDivision: z.string().optional(),
  customUnitOfMeasure: z.string().optional(),
  customSpecUrl: z.string().refine((v) => v.trim() === '' || isSafeHttpUrl(v), 'customSpecUrl must be an http:// or https:// URL').optional(),
  customBuildMode: z.enum(['manufactured', 'site-built']).optional(),
  notes: z.string().default(''),
})

export type CatalogSkuItemNode = z.infer<typeof CatalogSkuItemNode>

export function getCatalogSkuItemPorts(node: CatalogSkuItemNode): NodePort[] {
  const rec = getSkuByCode(node.sku)
  const customRecipe = !rec && node.customRecipeId ? getRecipeById(node.customRecipeId) : undefined
  const rawTrade = rec?.trade ?? node.customTrade ?? customRecipe?.trade
  const recipeId = (rec?.recipeId ?? node.customRecipeId ?? customRecipe?.id ?? '').trim().toLowerCase()
  const activeTrade =
    rawTrade === 'plumbing' || rawTrade === 'hvac' || rawTrade === 'electrical'
      ? rawTrade
      : recipeId.startsWith('electrical-')
        ? 'electrical'
        : /^fixture-(?:water-heater|toilet-|kitchen-sink|alcove-bathtub|walkin-shower)|^cabinet-(?:vanity-sink|sink-base)/.test(
              recipeId,
            )
          ? 'plumbing'
          : null
  if (!activeTrade) return []

  const pos = Array.isArray(node.position) ? node.position : [0, 0, 0]
  return [
    {
      id: 'base-center',
      position: [safeNum(pos[0]), safeNum(pos[1]), safeNum(pos[2])],
      direction: [0, 1, 0],
      diameter: 2,
      system: activeTrade,
    },
  ]
}

function resolveNodeBoundsMeters(node: CatalogSkuItemNode): readonly [number, number, number] {
  if (
    Array.isArray(node.customDimensionsMm) &&
    node.customDimensionsMm.length === 3 &&
    node.customDimensionsMm.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)
  ) {
    const [wMm, hMm, dMm] = node.customDimensionsMm
    return [
      Math.max(0.02, Number((wMm / 1000).toFixed(4))),
      Math.max(0.02, Number((hMm / 1000).toFixed(4))),
      Math.max(0.02, Number((dMm / 1000).toFixed(4))),
    ]
  }
  const rec = getSkuByCode(node.sku)
  if (rec) return resolveSkuBoundsMeters(rec)
  return [0.6, 0.6, 0.6] as const
}

/**
 * Build a grounded (`y = 0`), local-space (`[0, 0, 0]`), dimension-accurate Three.js Group
 * for any real-world SKU or custom parametric SolidCraft item.
 *
 * Hierarchy: `root -> container (sku-container:<sku>) -> (sku-proxy-envelope | sku-brep:<sku>)`.
 * Immediately renders an architectural placeholder shell matching exact `dimensionsMm`, and
 * asynchronously swaps in an isolated cloned `.glb` mesh when running inside a browser host.
 */
export function buildCatalogSkuItemGeometry(
  node: CatalogSkuItemNode,
  _ctx?: GeometryContext,
): Group {
  const rec = getSkuByCode(node.sku)
  const customRecipe = !rec && node.customRecipeId ? getRecipeById(node.customRecipeId) : undefined
  const [wM, hM, dM] = resolveNodeBoundsMeters(node)
  const activeTrade = rec?.trade ?? node.customTrade ?? customRecipe?.trade
  const accentHex = activeTrade ? TRADE_COLORS[activeTrade] : '#38bdf8'

  const root = new Group()
  root.name = `catalog-sku:${node.sku}`
  // Keep `root` strictly in local space [0, 0, 0] with 0 rotation:
  // Pascal's GeometrySystem / ParametricNodeRenderer applies `node.position` and `node.rotation` on the outer host group.

  const hasNodeBaseOverride =
    typeof node.assetBaseUrlOverride === 'string' && isSafeAssetBaseUrl(node.assetBaseUrlOverride)
  const effectiveBaseUrl = hasNodeBaseOverride
    ? sanitizeAssetBaseUrl(node.assetBaseUrlOverride)
    : resolverConfig.assetBaseUrl

  const directCustomUrl =
    typeof node.customModelUrl === 'string' && isSafeAssetBaseUrl(node.customModelUrl)
      ? node.customModelUrl.trim()
      : null

  const resolvedModelUrl =
    directCustomUrl ??
    (rec
      ? resolveSkuModelUrl(rec, {
          assetBaseUrl: effectiveBaseUrl,
          ...(hasNodeBaseOverride ? {} : { forgeBridgeUrl: resolverConfig.forgeBridgeUrl }),
        })
      : null)

  const metadataPayload = {
    sku: node.sku,
    manufacturer: rec?.manufacturer ?? node.customManufacturer ?? (customRecipe ? 'Site-Built Assembly' : 'Unknown'),
    retailChannel: rec?.retailChannel ?? node.customRetailChannel ?? null,
    buildMode: rec ? 'manufactured' : (node.customBuildMode ?? (customRecipe ? customRecipe.buildMode : 'manufactured')),
    trade: activeTrade ?? 'unknown',
    recipeId: rec?.recipeId ?? customRecipe?.id ?? null,
    dimensionsMeters: [wM, hM, dM],
    modelUrl: resolvedModelUrl,
  }
  root.userData = { ...metadataPayload }

  // Inner container survives Pascal GeometrySystem child-reparenting (`for (const child of [...built.children]) group.add(child)`)
  // and mirrors userData in local coordinates.
  const container = new Group()
  container.name = `sku-container:${node.sku}`
  container.userData = { ...metadataPayload }
  root.add(container)

  // Immediate dimension-accurate architectural proxy box (rests cleanly on y = 0)
  const proxyGroup = new Group()
  proxyGroup.name = 'sku-proxy-envelope'
  const boxGeo = new BoxGeometry(wM, hM, dM)
  const boxMat = new MeshStandardMaterial({
    color: accentHex,
    roughness: 0.55,
    metalness: 0.15,
    transparent: true,
    opacity: 0.35,
  })
  const boxMesh = new Mesh(boxGeo, boxMat)
  boxMesh.position.set(0, hM / 2, 0)
  boxMesh.castShadow = true
  boxMesh.receiveShadow = true
  proxyGroup.add(boxMesh)

  const edgesGeo = new EdgesGeometry(boxGeo)
  const edgesMat = new LineBasicMaterial({ color: accentHex })
  const wireframe = new LineSegments(edgesGeo, edgesMat)
  wireframe.position.set(0, hM / 2, 0)
  proxyGroup.add(wireframe)
  container.add(proxyGroup)

  // In browser runtimes, asynchronously fetch & hydrate the real SolidCraft B-rep `.glb`
  const canFetchGlb =
    typeof window !== 'undefined' &&
    typeof fetch === 'function' &&
    typeof root.userData.modelUrl === 'string' &&
    root.userData.modelUrl.length > 0

  if (canFetchGlb && typeof root.userData.modelUrl === 'string') {
    const modelUrl = root.userData.modelUrl
    const meshTag = rec?.sku ?? node.sku
    const disposeProxy = () => {
      boxGeo.dispose()
      boxMat.dispose()
      edgesGeo.dispose()
      edgesMat.dispose()
    }
    void loadIsolatedGlbClone(modelUrl)
      .then((clone) => {
        // Guard against stale async hydration if GeometrySystem disposed/detached `container` or removed its host group
        if (!isAttachedToActiveHierarchy(container, root) || proxyGroup.parent !== container) {
          disposeThreeSubtree(clone)
          disposeProxy()
          return
        }
        clone.name = `sku-brep:${meshTag}`
        container.remove(proxyGroup)
        disposeProxy()
        container.add(clone)
      })
      .catch(() => {
        // Dispose orphaned proxy buffers if detached before failure; otherwise keep proxy envelope gracefully
        if (!isAttachedToActiveHierarchy(container, root) || proxyGroup.parent !== container) {
          disposeProxy()
        }
      })
  }

  return root
}

/**
 * Crisp 2D architectural floorplan footprint matching the SKU's real-world width × depth in meters.
 */
export function buildCatalogSkuItemFloorplan(
  node: CatalogSkuItemNode,
  _ctx: GeometryContext,
): FloorplanGeometry {
  const rec = getSkuByCode(node.sku)
  const customRecipe = !rec && node.customRecipeId ? getRecipeById(node.customRecipeId) : undefined
  const [wM, , dM] = resolveNodeBoundsMeters(node)
  const activeTrade = rec?.trade ?? node.customTrade ?? customRecipe?.trade
  const stroke = activeTrade ? TRADE_COLORS[activeTrade] : '#38bdf8'
  const pos = Array.isArray(node.position) ? node.position : [0, 0, 0]
  const cx = safeNum(pos[0])
  const cz = safeNum(pos[2])
  const cos = Math.cos(safeNum(node.rotation))
  const sin = Math.sin(safeNum(node.rotation))
  const hw = wM / 2
  const hd = dM / 2
  const localCorners: readonly (readonly [number, number])[] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ]
  const corners: [number, number][] = localCorners.map(([lx, lz]) => [
    cx + lx * cos + lz * sin,
    cz - lx * sin + lz * cos,
  ])

  return {
    kind: 'group',
    children: [
      {
        kind: 'polygon',
        points: corners,
        stroke,
        strokeWidth: 0.025,
        fill: `${stroke}26`,
      },
    ],
  }
}

export const catalogSkuItemRenderDefinition: NodeDefinition<typeof CatalogSkuItemNode> = {
  kind: 'catalog:sku-item',
  schemaVersion: 1,
  schema: CatalogSkuItemNode,
  category: 'furnish',
  snapProfile: 'item',
  defaults: () => ({
    object: 'node',
    parentId: null,
    visible: true,
    metadata: {},
    name: 'Andersen 400 Series 36" × 60" Double-Hung Window (TW3050)',
    sku: 'AND-400-TW3050',
    position: [0, 0, 0],
    rotation: 0,
    quantity: 1,
    roomName: 'Unassigned',
    notes: '',
  }),
  capabilities: {
    selectable: { hitVolume: 'bbox' },
    movable: { axes: ['x', 'y', 'z'], gridSnap: true },
    rotatable: { axes: ['y'], snapAngles: [Math.PI / 2] },
    duplicable: true,
    deletable: true,
    snappable: {},
  },
  geometry: buildCatalogSkuItemGeometry,
  geometryKey: (n) => {
    const rec = getSkuByCode(n.sku)
    const hasNodeBaseOverride =
      typeof n.assetBaseUrlOverride === 'string' && isSafeAssetBaseUrl(n.assetBaseUrlOverride)
    const safeOverride = hasNodeBaseOverride
      ? sanitizeAssetBaseUrl(n.assetBaseUrlOverride)
      : resolverConfig.assetBaseUrl
    const effectiveBridge = hasNodeBaseOverride ? '' : (resolverConfig.forgeBridgeUrl ?? '')
    const safeCustomModelUrl =
      typeof n.customModelUrl === 'string' && isSafeAssetBaseUrl(n.customModelUrl)
        ? n.customModelUrl.trim()
        : ''
    // Omit position/rotation: Pascal's GeometrySystem binds host transforms via ParametricNodeRenderer,
    // so moving/rotating an item never tears down or re-clones the hydrated .glb mesh.
    return JSON.stringify([
      n.sku,
      rec?.modelPath ?? '',
      rec?.dimensionsMm ?? null,
      safeCustomModelUrl,
      n.customDimensionsMm ?? null,
      n.customTrade ?? '',
      n.customRecipeId ?? '',
      n.customBuildMode ?? '',
      safeOverride,
      effectiveBridge,
    ])
  },
  ports: getCatalogSkuItemPorts,
  floorplan: buildCatalogSkuItemFloorplan,
  presentation: {
    label: 'Real-World SKU Asset',
    description: 'Verified real-world manufacturer & Home Depot B-rep 3D asset (678+ SKUs across 9 trades).',
    icon: { kind: 'iconify', name: 'lucide:package' },
    paletteSection: 'furnish',
  },
  mcp: {
    description: 'Placed real-world manufacturer SKU backed by SolidCraft parametric B-rep .glb geometry.',
  },
}
