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
  isSafeHttpUrl,
  resolveSkuBoundsMeters,
  resolveSkuModelUrl,
  sanitizeAssetBaseUrl,
  TRADE_COLORS,
} from '../catalog'

let resolverConfig: CatalogAssetResolverConfig = {
  assetBaseUrl: DEFAULT_ASSET_BASE_URL,
}

const MAX_GLB_CACHE = 64
const glbTemplateCache = new Map<string, Promise<Group>>()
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
      return ''
    })
    lazyGlbLoader = new GLTFLoader(manager)
  }
  return lazyGlbLoader
}

function disposeMaterial(mat: Material): void {
  const record = mat as unknown as Record<string, unknown>
  for (const key of MATERIAL_TEXTURE_KEYS) {
    const tex = record[key] as Texture | null | undefined
    if (tex && typeof tex.dispose === 'function') {
      tex.dispose()
    }
  }
  mat.dispose()
}

function disposeThreeSubtree(root: Object3D): void {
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
        if (mat) disposeMaterial(mat)
      }
    }
  })
}

function cloneMaterialWithTextures(mat: Material): Material {
  const cloned = mat.clone()
  const src = mat as unknown as Record<string, unknown>
  const dst = cloned as unknown as Record<string, unknown>
  for (const key of MATERIAL_TEXTURE_KEYS) {
    const tex = src[key] as Texture | null | undefined
    if (tex && typeof tex.clone === 'function') {
      const clonedTex = tex.clone()
      clonedTex.needsUpdate = true
      dst[key] = clonedTex
    }
  }
  return cloned
}

function cloneIsolatedTemplate(template: Group): Group {
  const clone = template.clone(true)
  clone.traverse((obj) => {
    const mesh = obj as Mesh
    if (!mesh.isMesh) return
    if (mesh.geometry) {
      mesh.geometry = mesh.geometry.clone()
    }
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => (m ? cloneMaterialWithTextures(m) : m))
    } else if (mesh.material) {
      mesh.material = cloneMaterialWithTextures(mesh.material)
    }
  })
  return clone
}

function isAttachedToActiveHierarchy(obj: Object3D, originalRoot: Object3D): boolean {
  let cur: Object3D | null = obj
  let depth = 0
  while (cur.parent) {
    cur = cur.parent
    depth += 1
  }
  if (depth === 0) return false
  // Unreparented standalone Three.js usage stays under `originalRoot`; once reparented by Pascal GeometrySystem,
  // strictly require attachment to a live Three.js Scene so removed/detached host groups never hydrate GPU buffers.
  return cur === originalRoot || Boolean((cur as { isScene?: boolean }).isScene)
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
    const trimmed = String(patch.forgeBridgeUrl ?? '').trim()
    if (!trimmed) {
      nextForgeBridgeUrl = undefined
    } else if (isSafeHttpUrl(trimmed)) {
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
 * Clear the in-memory `GLTFLoader` template cache and dispose cached GPU geometries/materials.
 */
export function clearCatalogGlbCache(): void {
  for (const pending of glbTemplateCache.values()) {
    void pending.then(disposeThreeSubtree).catch(() => {})
  }
  glbTemplateCache.clear()
}

function loadGlbTemplate(url: string): Promise<Group> {
  if (!isSafeAssetBaseUrl(url)) {
    return Promise.reject(new Error(`Unsafe GLB URL rejected: ${url}`))
  }
  const cached = glbTemplateCache.get(url)
  if (cached) {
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
        void oldest.then(disposeThreeSubtree).catch(() => {})
      }
    }
  }
  const pending = getGlbLoader()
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
      return template
    })
    .catch((err) => {
      glbTemplateCache.delete(url)
      throw err
    })
  glbTemplateCache.set(url, pending)
  return pending
}

function safeNum(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

export const CatalogSkuItemNode = BaseNode.extend({
  id: objectId('catsku'),
  type: nodeType('catalog:sku-item'),
  sku: z.string().min(3).default('AND-400-TW3050'),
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
  const pos = Array.isArray(node.position) ? node.position : [0, 0, 0]
  return [
    {
      id: 'base-center',
      position: [safeNum(pos[0]), safeNum(pos[1]), safeNum(pos[2])],
      direction: [0, 1, 0],
      diameter: 0.05,
    },
  ]
}

function resolveNodeBoundsMeters(node: CatalogSkuItemNode): readonly [number, number, number] {
  const rec = getSkuByCode(node.sku)
  if (rec) return resolveSkuBoundsMeters(rec)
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
  return [0.6, 0.6, 0.6] as const
}

/**
 * Build a grounded (`y = 0`), dimension-accurate Three.js Group for any real-world SKU
 * or custom parametric SolidCraft item. Immediately renders an architectural placeholder
 * shell matching exact `dimensionsMm`, and asynchronously swaps in the verified `.glb`
 * mesh when running inside a browser host.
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
  const posArr = Array.isArray(node.position) ? node.position : [0, 0, 0]
  const px = safeNum(posArr[0])
  const py = safeNum(posArr[1])
  const pz = safeNum(posArr[2])
  root.position.set(px, py, pz)
  root.rotation.y = safeNum(node.rotation)
  const effectiveBaseUrl =
    typeof node.assetBaseUrlOverride === 'string' && isSafeAssetBaseUrl(node.assetBaseUrlOverride)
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
  // Keep position/rotation on `root` (Pascal's host group already applies node.position/rotation) and mirror userData on `container`.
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
    void loadGlbTemplate(modelUrl)
      .then((template) => {
        // Guard against stale async hydration if GeometrySystem disposed/detached `container` or removed its host group
        if (!isAttachedToActiveHierarchy(container, root) || proxyGroup.parent !== container) {
          boxGeo.dispose()
          boxMat.dispose()
          edgesGeo.dispose()
          edgesMat.dispose()
          return
        }
        const clone = cloneIsolatedTemplate(template)
        clone.name = `sku-brep:${meshTag}`
        container.remove(proxyGroup)
        boxGeo.dispose()
        boxMat.dispose()
        edgesGeo.dispose()
        edgesMat.dispose()
        container.add(clone)
      })
      .catch(() => {
        // Keep dimension-accurate proxy envelope gracefully if .glb host is offline/unconfigured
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
  const cx = safeNum(node.position[0])
  const cz = safeNum(node.position[2])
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
    const safeOverride =
      typeof n.assetBaseUrlOverride === 'string' && isSafeAssetBaseUrl(n.assetBaseUrlOverride)
        ? sanitizeAssetBaseUrl(n.assetBaseUrlOverride)
        : resolverConfig.assetBaseUrl
    const pos = Array.isArray(n.position) ? n.position.map((v) => safeNum(v)) : [0, 0, 0]
    return JSON.stringify([
      n.sku,
      pos,
      safeNum(n.rotation),
      n.customModelUrl ?? '',
      n.customDimensionsMm ?? null,
      n.customTrade ?? '',
      n.customRecipeId ?? '',
      n.customBuildMode ?? '',
      safeOverride,
    ])
  },
  ports: getCatalogSkuItemPorts,
  floorplan: buildCatalogSkuItemFloorplan,
  presentation: {
    label: 'Real-World SKU Asset',
    description: 'Verified real-world manufacturer & Home Depot B-rep 3D asset (606+ SKUs across 9 trades).',
    icon: { kind: 'iconify', name: 'lucide:package' },
    paletteSection: 'furnish',
  },
  mcp: {
    description: 'Placed real-world manufacturer SKU backed by SolidCraft parametric B-rep .glb geometry.',
  },
}
