'use client'

/**
 * Left-rail EditorHostPanel for `krusch:catalog`.
 * Three grounded workflows enforcing real-world procurement discipline:
 * 1. "Catalog (678+)": Search & place built-in real-world manufacturer SKUs.
 * 2. "Add Real SKU": Register any outside brand/part # from any supply house
 *    (Ferguson, Hajoca, Graybar, CED, ABC Supply, Lowe's, Direct Spec Sheet),
 *    forge its verified B-rep .glb via `POST /api/skus/register`, and place it in 3D.
 * 3. "Site-Built": Build custom site-framed assemblies (pergola, deck, stud wall,
 *    fence, railing, stairs, insulated wall) with live raw Material Takeoff preview
 *    that automatically explodes into real purchasable lumber & hardware in the BOM.
 */

import { type AnyNode, emitter, runAsSingleSceneHistoryStep } from '@pascal-app/core'
import { openEditorView, useScene, useViewer } from '@pascal-app/editor'
import { useEffect, useMemo, useRef, useState } from 'react'
import { catalogAgentOperations } from '../agent-operations'
import {
  buildCatalogBom,
  CATALOG_TRADES,
  type CatalogSceneNodeLike,
  type CatalogSkuRecord,
  type CatalogTrade,
  checkForgeBridgeHealth,
  computeSiteBuiltMaterials,
  DEFAULT_ASSET_BASE_URL,
  estimateRecipeBoundsMm,
  findDoorwayClearanceConflict,
  forgeCustomItemOnBridge,
  getCatalogFacets,
  getRecipeById,
  isSafeAssetBaseUrl,
  isSafeBridgeUrl,
  isSafeHttpUrl,
  type RecipeParamSpec,
  registerRealWorldSkuOnBridge,
  resolveDefaultMountElevationM,
  resolveLevelCeilingHeightM,
  resolveSkuBoundsMeters,
  sanitizeAssetBaseUrl,
  searchRecipes,
  searchSkus,
  TRADE_COLORS,
  TRADE_LABELS,
} from '../catalog'
import { CATALOG_SCHEDULE_VIEW_ID } from '../render'
import { fmtUsd } from './format'
import { type CatalogPanelTab, useCatalogUi } from './store'

function resolveSliderStep(spec: RecipeParamSpec, defaultVal?: number): number {
  if (spec.type === 'integer') return 1
  const span = spec.max - spec.min
  const isFractional =
    !Number.isInteger(spec.min) ||
    !Number.isInteger(spec.max) ||
    (typeof defaultVal === 'number' && Number.isFinite(defaultVal) && !Number.isInteger(defaultVal))
  if (span <= 1) return 0.01
  if (span <= 20) return 0.1
  if (isFractional) return 0.1
  return span > 500 ? 10 : 1
}

const COMMON_SUPPLY_HOUSES = [
  'Ferguson Plumbing Supply',
  'Hajoca Plumbing Supply',
  'Winsupply',
  'Graybar Electrical Supply',
  'CED Electrical Supply',
  'ABC Supply Co.',
  'Beacon Building Products',
  'Pro Lumber Yard',
  'Home Depot Pro',
  "Lowe's Pro",
  'Menards',
  'Direct Manufacturer Spec Sheet',
] as const

export function activeLevelOf(
  nodes: Readonly<Record<string, AnyNode>>,
  selectedLevelId: string | null,
): string | null {
  if (selectedLevelId && nodes[selectedLevelId]?.type === 'level') {
    return selectedLevelId
  }
  const levels = Object.values(nodes).filter(
    (n): n is Extract<AnyNode, { type: 'level' }> => n?.type === 'level',
  )
  if (levels.length === 0) return null
  levels.sort((a, b) => {
    const la = typeof a.level === 'number' && Number.isFinite(a.level) ? a.level : 0
    const lb = typeof b.level === 'number' && Number.isFinite(b.level) ? b.level : 0
    return la - lb || String(a.id).localeCompare(String(b.id))
  })
  return levels[0]?.id ?? null
}

export function resolveLevelWorldTransform(
  nodes: Readonly<Record<string, AnyNode>>,
  levelId: string | null | undefined,
  localX = 0,
  localZ = 0,
): readonly [number, number, number] {
  const safeX = Number.isFinite(localX) ? localX : 0
  const safeZ = Number.isFinite(localZ) ? localZ : 0
  if (!levelId) return [Number(safeX.toFixed(3)), 0, Number(safeZ.toFixed(3))]
  const target = nodes[levelId] as
    | {
        id?: string
        type?: string
        parentId?: string | null
        level?: number
        baseElevation?: number
        elevation?: number
        height?: number
      }
    | undefined
  if (!target || target.type !== 'level') {
    return [Number(safeX.toFixed(3)), 0, Number(safeZ.toFixed(3))]
  }

  const buildings = Object.values(nodes).filter(
    (n): n is Extract<AnyNode, { type: 'building' }> => n?.type === 'building',
  )
  const findBuildingId = (lvlId: string, parentId?: string | null): string | null => {
    if (parentId && nodes[parentId]?.type === 'building') return parentId
    const owner = buildings.find((b) => Array.isArray(b.children) && b.children.includes(lvlId as never))
    return owner?.id ?? null
  }

  const targetBuildingId = findBuildingId(levelId, target.parentId)
  const siblingLevels = Object.entries(nodes)
    .filter(([, n]) => n?.type === 'level')
    .map(([key, n]) => {
      const rec = n as {
        id?: string
        parentId?: string | null
        level?: number
        baseElevation?: number
        elevation?: number
        height?: number
      }
      const id = rec.id ?? key
      return {
        id,
        buildingId: findBuildingId(id, rec.parentId),
        ordinal: typeof rec.level === 'number' && Number.isFinite(rec.level) ? rec.level : 0,
        baseElevation:
          typeof rec.baseElevation === 'number' && Number.isFinite(rec.baseElevation)
            ? rec.baseElevation
            : typeof rec.elevation === 'number' && Number.isFinite(rec.elevation)
              ? rec.elevation
              : 0,
        height: typeof rec.height === 'number' && Number.isFinite(rec.height) && rec.height > 0 ? rec.height : 2.5,
      }
    })
    .filter((entry) => entry.buildingId === targetBuildingId)
    .sort((a, b) => a.ordinal - b.ordinal || a.id.localeCompare(b.id))

  let stackedBaseY = 0
  for (const entry of siblingLevels) {
    stackedBaseY += entry.baseElevation
    if (entry.id === levelId) break
    stackedBaseY += entry.height
  }

  let worldX = safeX
  let worldZ = safeZ
  let buildingY = 0
  if (targetBuildingId) {
    const bldg = nodes[targetBuildingId] as
      | {
          position?: readonly [number, number, number]
          rotation?: number | readonly [number, number, number]
          elevation?: number
          parentId?: string | null
        }
      | undefined
    const bRot =
      typeof bldg?.rotation === 'number' && Number.isFinite(bldg.rotation)
        ? bldg.rotation
        : Array.isArray(bldg?.rotation) && Number.isFinite(bldg.rotation[1])
          ? bldg.rotation[1]
          : 0
    if (bRot !== 0) {
      const cos = Math.cos(bRot)
      const sin = Math.sin(bRot)
      const rx = worldX * cos + worldZ * sin
      const rz = -worldX * sin + worldZ * cos
      worldX = rx
      worldZ = rz
    }
    if (Array.isArray(bldg?.position)) {
      if (Number.isFinite(bldg.position[0])) worldX += bldg.position[0]
      if (Number.isFinite(bldg.position[1])) buildingY += bldg.position[1]
      if (Number.isFinite(bldg.position[2])) worldZ += bldg.position[2]
    } else if (typeof bldg?.elevation === 'number' && Number.isFinite(bldg.elevation)) {
      buildingY += bldg.elevation
    }
    if (bldg?.parentId) {
      const site = nodes[bldg.parentId] as { position?: readonly [number, number, number] } | undefined
      if (Array.isArray(site?.position)) {
        if (Number.isFinite(site.position[0])) worldX += site.position[0]
        if (Number.isFinite(site.position[1])) buildingY += site.position[1]
        if (Number.isFinite(site.position[2])) worldZ += site.position[2]
      }
    }
  }

  return [
    Number(worldX.toFixed(3)),
    Number((stackedBaseY + buildingY).toFixed(3)),
    Number(worldZ.toFixed(3)),
  ]
}

export function resolveLevelWorldElevationM(
  nodes: Readonly<Record<string, AnyNode>>,
  levelId: string | null | undefined,
): number {
  return resolveLevelWorldTransform(nodes, levelId, 0, 0)[1]
}

const inputStyle = {
  width: '100%',
  padding: '6px 8px',
  borderRadius: 6,
  background: 'var(--bg-secondary, rgba(255,255,255,0.06))',
  border: '1px solid var(--border, rgba(255,255,255,0.16))',
  color: 'inherit',
  fontSize: 12,
} as const

export default function CatalogHostPanel() {
  const nodes = useScene((s) => s.nodes)
  const createNodes = useScene((s) => s.createNodes)
  const selectedLevelId = useViewer((s) => s.selection.levelId)

  const {
    activeTab,
    query,
    activeTrade,
    manufacturer,
    defaultRoomName,
    assetBaseUrl,
    forgeBridgeUrl,
    selectedRecipeId,
    placeX,
    placeZ,
    placeRotDeg,
    setActiveTab,
    setQuery,
    setActiveTrade,
    setManufacturer,
    setDefaultRoomName,
    setAssetBaseUrl,
    setForgeBridgeUrl,
    setSelectedRecipeId,
    setPlaceX,
    setPlaceZ,
    setPlaceRotDeg,
  } = useCatalogUi()

  // Manufactured real-world SKU registration state
  const [regTradeFilter, setRegTradeFilter] = useState<string>('plumbing')
  const [regBrand, setRegBrand] = useState<string>('Viega')
  const [regSku, setRegSku] = useState<string>('VIEGA-49608')
  const [regChannel, setRegChannel] = useState<string>('Ferguson Plumbing Supply')
  const [regName, setRegName] = useState<string>('Viega 8-Port ManaBloc PEX Distribution Manifold')
  const [regPrice, setRegPrice] = useState<string>('485')
  const [regCsi, setRegCsi] = useState<string>('22 11 16')
  const [regSpecUrl, setRegSpecUrl] = useState<string>('')
  const [regRecipeId, setRegRecipeId] = useState<string>('plumbing-pex-manifold')
  const [regParams, setRegParams] = useState<Record<string, number>>(
    () => ({ ...(getRecipeById('plumbing-pex-manifold')?.defaultParams ?? {}) }),
  )

  // Site-built assembly state (lazily initialized from persisted `selectedRecipeId`)
  const resolveInitialSiteRecipe = () => {
    const cur = getRecipeById(selectedRecipeId)
    if (cur && cur.buildMode === 'site-built') return cur
    return getRecipeById('outdoor-cedar-pergola') ?? searchRecipes({ buildMode: 'site-built' })[0]
  }
  const [siteBuiltName, setSiteBuiltName] = useState<string>(
    () => `${resolveInitialSiteRecipe()?.defaultName ?? 'Site-Built Assembly'} (Site-Built)`,
  )
  const [siteBuiltParams, setSiteBuiltParams] = useState<Record<string, number>>(
    () => ({ ...(resolveInitialSiteRecipe()?.defaultParams ?? {}) }),
  )

  const [catalogVersion, setCatalogVersion] = useState<number>(0)
  const [isForging, setIsForging] = useState<boolean>(false)
  const [forgeStatus, setForgeStatus] = useState<string | null>(null)
  const [forgeError, setForgeError] = useState<string | null>(null)

  const mountedRef = useRef<boolean>(true)
  const fetchAbortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      fetchAbortRef.current?.abort()
    }
  }, [])

  const startAbortableRequest = () => {
    fetchAbortRef.current?.abort()
    const ctrl = new AbortController()
    fetchAbortRef.current = ctrl
    return ctrl.signal
  }

  const switchTab = (tab: CatalogPanelTab) => {
    if (!isForging) {
      fetchAbortRef.current?.abort()
    }
    setForgeStatus(null)
    setForgeError(null)
    setActiveTab(tab)
  }

  const facets = useMemo(() => {
    void catalogVersion
    return getCatalogFacets()
  }, [catalogVersion])
  const manufacturers = useMemo(() => Object.keys(facets.byManufacturer).sort(), [facets])
  const results = useMemo(() => {
    void catalogVersion
    return searchSkus({
      query: query || undefined,
      trade: activeTrade || undefined,
      manufacturer: manufacturer || undefined,
      limit: 40,
    })
  }, [query, activeTrade, manufacturer, catalogVersion])

  const manufacturedRecipes = useMemo(
    () => searchRecipes({ buildMode: 'manufactured', trade: regTradeFilter || undefined }),
    [regTradeFilter],
  )
  const allManufacturedCount = useMemo(() => searchRecipes({ buildMode: 'manufactured' }).length, [])
  const siteBuiltRecipes = useMemo(() => searchRecipes({ buildMode: 'site-built' }), [])

  const selectedRegRecipe = useMemo(
    () => manufacturedRecipes.find((r) => r.id === regRecipeId) ?? manufacturedRecipes[0],
    [regRecipeId, manufacturedRecipes],
  )
  const selectedSiteRecipe = useMemo(() => {
    const cur = getRecipeById(selectedRecipeId)
    if (cur && cur.buildMode === 'site-built') return cur
    return getRecipeById('outdoor-cedar-pergola') ?? siteBuiltRecipes[0]
  }, [selectedRecipeId, siteBuiltRecipes])

  const mergedSiteParams = useMemo(
    () => (selectedSiteRecipe ? { ...selectedSiteRecipe.defaultParams, ...siteBuiltParams } : {}),
    [selectedSiteRecipe, siteBuiltParams],
  )

  const liveSiteTakeoff = useMemo(() => {
    if (!selectedSiteRecipe) return null
    return computeSiteBuiltMaterials(selectedSiteRecipe.id, mergedSiteParams, 1)
  }, [selectedSiteRecipe, mergedSiteParams])

  const bom = useMemo(
    () => buildCatalogBom(nodes as unknown as Readonly<Record<string, CatalogSceneNodeLike>>),
    [nodes],
  )

  const activeLevelId = useMemo(() => activeLevelOf(nodes, selectedLevelId), [nodes, selectedLevelId])
  const assetUrlValid = isSafeAssetBaseUrl(assetBaseUrl)
  const bridgeUrlValid = isSafeBridgeUrl(forgeBridgeUrl)
  const placementRotationRad = Number((((Number.isFinite(placeRotDeg) ? placeRotDeg : 0) * Math.PI) / 180).toFixed(4))

  const computePlacementCoords = (
    liveNodes: Readonly<Record<string, AnyNode>>,
    levelId?: string | null,
    recipeId?: string,
    boundsMeters?: readonly [number, number, number],
  ): [number, number, number] => {
    const parsedX = placeX.trim() !== '' ? Number(placeX) : Number.NaN
    const parsedZ = placeZ.trim() !== '' ? Number(placeZ) : Number.NaN
    const ceilingH = resolveLevelCeilingHeightM(liveNodes as Record<string, Record<string, unknown>>, levelId)
    const mountY = resolveDefaultMountElevationM(recipeId, boundsMeters?.[1] ?? 0, ceilingH)
    if (Number.isFinite(parsedX) && Number.isFinite(parsedZ)) {
      return [Number(parsedX.toFixed(2)), mountY, Number(parsedZ.toFixed(2))]
    }
    // Auto-grid fallback: scope item count to target level and nudge past doorway swings with oriented bounds
    const count = Object.values(liveNodes).filter(
      (n) => String(n.type) === 'catalog:sku-item' && (!levelId || n.parentId === levelId),
    ).length
    const wM = boundsMeters?.[0] ?? 0.6
    const dM = boundsMeters?.[2] ?? 0.6
    const hasFixedX = Number.isFinite(parsedX)
    const hasFixedZ = Number.isFinite(parsedZ)
    for (let attempt = 0; attempt < 18; attempt++) {
      const idx = count + attempt
      const candX = hasFixedX
        ? Number(parsedX.toFixed(2))
        : Number((((hasFixedZ ? attempt : idx % 6) - 2.5) * 1.4).toFixed(2))
      const candZ = hasFixedZ
        ? Number(parsedZ.toFixed(2))
        : Number(((hasFixedX ? Math.floor(count / 6) + attempt : Math.floor(idx / 6)) * 1.4).toFixed(2))
      const conflict = findDoorwayClearanceConflict(
        liveNodes as Record<string, Record<string, unknown>>,
        levelId,
        candX,
        candZ,
        wM,
        dM,
        mountY,
        placementRotationRad,
      )
      if (!conflict) return [candX, mountY, candZ]
    }
    const autoX = Number((((count % 6) - 2.5) * 1.4).toFixed(2))
    const autoZ = Number((Math.floor(count / 6) * 1.4).toFixed(2))
    return [
      hasFixedX ? Number(parsedX.toFixed(2)) : autoX,
      mountY,
      hasFixedZ ? Number(parsedZ.toFixed(2)) : autoZ,
    ]
  }

  const commitCreatedNodes = (createList: Array<{ node: AnyNode; parentId: string }> | undefined) => {
    if (!createList || createList.length === 0) return
    runAsSingleSceneHistoryStep(useScene, () => {
      createNodes(
        createList.map((c) => ({
          node: c.node,
          parentId: c.parentId as AnyNode['id'],
        })),
      )
    })
  }

  const handleFocusCoords = () => {
    const liveNodes = useScene.getState().nodes
    const levelId = activeLevelOf(liveNodes, useViewer.getState().selection.levelId)
    const localX = placeX.trim() !== '' && Number.isFinite(Number(placeX)) ? Number(placeX) : 0
    const localZ = placeZ.trim() !== '' && Number.isFinite(Number(placeZ)) ? Number(placeZ) : 0
    const [x, elevY, z] = resolveLevelWorldTransform(liveNodes, levelId, localX, localZ)
    const rad = placementRotationRad
    const fwdX = Math.sin(rad)
    const fwdZ = Math.cos(rad)
    const rightX = Math.cos(rad)
    const rightZ = -Math.sin(rad)
    emitter.emit('camera-controls:frame', {
      bounds: null,
      pose: {
        position: [
          Number((x + fwdX * 5.4 + rightX * 1.6).toFixed(2)),
          Number((elevY + 3.15).toFixed(2)),
          Number((z + fwdZ * 5.4 + rightZ * 1.6).toFixed(2)),
        ],
        target: [Number(x.toFixed(2)), Number((elevY + 1.35).toFixed(2)), Number(z.toFixed(2))],
      },
    })
  }

  const handlePlace = (skuRec: CatalogSkuRecord) => {
    if (!isForging) {
      fetchAbortRef.current?.abort()
    }
    const liveNodes = useScene.getState().nodes
    const levelId = activeLevelOf(liveNodes, useViewer.getState().selection.levelId)
    if (!levelId) {
      setForgeError('Create or select a building level before placing catalog items.')
      return
    }
    const trimmedAssetBaseUrl = assetBaseUrl.trim()
    if (trimmedAssetBaseUrl && !assetUrlValid) {
      setForgeError('Enter a valid Asset Base URL (/assets/skus/ or http(s)://...) before placing.')
      return
    }
    const shouldOverrideAssetBaseUrl =
      trimmedAssetBaseUrl !== '' &&
      assetUrlValid &&
      sanitizeAssetBaseUrl(trimmedAssetBaseUrl) !== DEFAULT_ASSET_BASE_URL
    try {
      setForgeError(null)
      const bounds = resolveSkuBoundsMeters(skuRec)
      const placementPos = computePlacementCoords(liveNodes, levelId, skuRec.recipeId, bounds)
      const res = catalogAgentOperations.catalog_place_sku(
        liveNodes as unknown as Parameters<typeof catalogAgentOperations.catalog_place_sku>[0],
        {
          sku: skuRec.sku,
          levelId,
          position: placementPos,
          rotation: placementRotationRad,
          quantity: 1,
          roomName: defaultRoomName,
          ...(shouldOverrideAssetBaseUrl ? { assetBaseUrlOverride: trimmedAssetBaseUrl } : {}),
        },
        { activeLevelId: levelId } as Parameters<typeof catalogAgentOperations.catalog_place_sku>[2],
      )
      commitCreatedNodes(res.changes.create)
      const warning = (res.result as { doorwayWarning?: string }).doorwayWarning
      setForgeStatus(warning ? `Placed ${skuRec.sku} — ${warning}` : null)
    } catch (err) {
      setForgeError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleProbeBridge = async () => {
    if (isForging) return
    setForgeError(null)
    if (!bridgeUrlValid) {
      setForgeStatus(null)
      setForgeError('Enter a valid http:// or https:// Forge Bridge URL first.')
      return
    }
    const signal = startAbortableRequest()
    setForgeStatus('Checking Forge Bridge...')
    const health = await checkForgeBridgeHealth(forgeBridgeUrl, fetch, signal)
    if (!mountedRef.current || signal.aborted || fetchAbortRef.current?.signal !== signal) return
    if (health.ok) {
      setForgeBridgeUrl(forgeBridgeUrl)
      const totalTemplates = health.recipesCount ?? allManufacturedCount + siteBuiltRecipes.length
      setForgeStatus(`Bridge online (${totalTemplates} templates · ${health.customForgedCount ?? 0} cached)`)
    } else {
      setForgeStatus(null)
      setForgeError(`Bridge offline (${health.error ?? 'unreachable'}). Start with "npm run serve" in solidcraft-glb-forge.`)
    }
  }

  const handleRegisterAndPlaceRealSku = async (useBridge: boolean) => {
    if (isForging || !selectedRegRecipe) return
    if (!activeLevelId) {
      setForgeError('Create or select a building level before placing catalog items.')
      return
    }
    setForgeError(null)
    setForgeStatus(null)

    if (regPrice.trim() === '') {
      setForgeError('Unit Price ($) is required.')
      return
    }
    const priceNum = Number(regPrice)
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      setForgeError('Enter a valid non-negative unit price in USD.')
      return
    }
    if (regBrand.trim().length < 2 || regSku.trim().length < 3 || regChannel.trim().length < 3) {
      setForgeError('Brand, real SKU/Part #, and Supplier/Supply House are all required.')
      return
    }
    if (regSpecUrl.trim() && !isSafeHttpUrl(regSpecUrl.trim())) {
      setForgeError('Spec Sheet URL must start with http:// or https://.')
      return
    }

    const paramsToSend = { ...selectedRegRecipe.defaultParams, ...regParams }
    let customModelUrl: string | undefined
    let customDimensionsMm: [number, number, number] | undefined
    let canonicalSku = regSku.trim()
    let canonicalBrand = regBrand.trim()
    let canonicalChannel = regChannel.trim()
    let canonicalName = regName.trim() || `${canonicalBrand} ${canonicalSku}`
    let canonicalCsi = regCsi.trim() || '00 00 00'
    let bridgeStatusPrefix: string | null = null

    if (!useBridge) {
      fetchAbortRef.current?.abort()
    }
    if (useBridge) {
      if (!bridgeUrlValid) {
        setForgeError('Enter a valid http:// or https:// Forge Bridge URL first.')
        return
      }
      const signal = startAbortableRequest()
      setIsForging(true)
      setForgeStatus(`Registering ${canonicalBrand} ${canonicalSku} & forging B-rep GLB...`)
      try {
        const res = await registerRealWorldSkuOnBridge(
          forgeBridgeUrl,
          {
            sku: canonicalSku,
            manufacturer: canonicalBrand,
            retailChannel: canonicalChannel,
            name: canonicalName,
            csiDivision: canonicalCsi,
            estUnitPriceUsd: priceNum,
            ...(regSpecUrl.trim() ? { specUrl: regSpecUrl.trim() } : {}),
            recipeId: selectedRegRecipe.id,
            params: paramsToSend,
            overwrite: true,
          },
          fetch,
          signal,
        )
        if (!mountedRef.current || signal.aborted) return
        setForgeBridgeUrl(forgeBridgeUrl)
        customModelUrl = res.modelUrl
        if (
          Array.isArray(res.dimensionsMm) &&
          res.dimensionsMm.length === 3 &&
          res.dimensionsMm.every((d) => typeof d === 'number' && Number.isFinite(d) && d > 0)
        ) {
          customDimensionsMm = [res.dimensionsMm[0], res.dimensionsMm[1], res.dimensionsMm[2]]
        }
        canonicalSku = res.record.sku
        canonicalBrand = res.record.manufacturer
        canonicalChannel = res.record.retailChannel
        canonicalName = res.record.name
        canonicalCsi = res.record.csiDivision
        setCatalogVersion((v) => v + 1)
        bridgeStatusPrefix = `Saved real SKU ${res.record.sku} (${res.record.manufacturer} via ${res.record.retailChannel}, ${res.kb} KB · ${res.triangles} tris)`
        setForgeStatus(bridgeStatusPrefix)
      } catch (err) {
        if (!mountedRef.current || signal.aborted) return
        setForgeError(err instanceof Error ? err.message : String(err))
        setForgeStatus(null)
        return
      } finally {
        if (mountedRef.current && fetchAbortRef.current?.signal === signal) setIsForging(false)
      }
    }

    try {
      const liveNodes = useScene.getState().nodes
      const levelId = activeLevelOf(liveNodes, useViewer.getState().selection.levelId)
      if (!levelId) {
        setForgeError('Create or select a building level before placing catalog items.')
        return
      }
      const dimsMm = customDimensionsMm ?? estimateRecipeBoundsMm(selectedRegRecipe, paramsToSend)
      const dimsM: readonly [number, number, number] = [dimsMm[0] / 1000, dimsMm[1] / 1000, dimsMm[2] / 1000]
      const placed = catalogAgentOperations.catalog_register_real_sku(
        liveNodes as unknown as Parameters<typeof catalogAgentOperations.catalog_register_real_sku>[0],
        {
          sku: canonicalSku,
          manufacturer: canonicalBrand,
          retailChannel: canonicalChannel,
          recipeId: selectedRegRecipe.id,
          name: canonicalName,
          csiDivision: canonicalCsi,
          unitPriceOverrideUsd: priceNum,
          ...(regSpecUrl.trim() ? { specUrl: regSpecUrl.trim() } : {}),
          params: paramsToSend,
          customModelUrl,
          customDimensionsMm,
          levelId,
          position: computePlacementCoords(liveNodes, levelId, selectedRegRecipe.id, dimsM),
          rotation: placementRotationRad,
          quantity: 1,
          roomName: defaultRoomName,
        },
        { activeLevelId: levelId } as Parameters<typeof catalogAgentOperations.catalog_register_real_sku>[2],
      )
      commitCreatedNodes(placed.changes.create)
      setCatalogVersion((v) => v + 1)
      const warning = placed.result.doorwayWarning
      const baseMsg =
        bridgeStatusPrefix ??
        `Placed grounded SKU ${placed.result.sku} (${placed.result.manufacturer} via ${placed.result.retailChannel})`
      setForgeStatus(warning ? `${baseMsg} — ${warning}` : baseMsg)
    } catch (err) {
      setForgeError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleBuildSiteAssembly = async (useBridge: boolean) => {
    if (isForging || !selectedSiteRecipe) return
    if (!activeLevelId) {
      setForgeError('Create or select a building level before placing catalog items.')
      return
    }
    setForgeError(null)
    setForgeStatus(null)
    const paramsToSend = { ...selectedSiteRecipe.defaultParams, ...siteBuiltParams }
    const takeoffSnap = computeSiteBuiltMaterials(selectedSiteRecipe.id, paramsToSend, 1)
    let customModelUrl: string | undefined
    let customDimensionsMm: [number, number, number] | undefined
    let bridgeStatusPrefix: string | null = null

    if (!useBridge) {
      fetchAbortRef.current?.abort()
    }
    if (useBridge) {
      if (!bridgeUrlValid) {
        setForgeError('Enter a valid http:// or https:// Forge Bridge URL first.')
        return
      }
      const signal = startAbortableRequest()
      setIsForging(true)
      setForgeStatus(`Building site-framed ${selectedSiteRecipe.id} on SolidCraft bridge...`)
      try {
        const forged = await forgeCustomItemOnBridge(
          forgeBridgeUrl,
          {
            recipeId: selectedSiteRecipe.id,
            name: siteBuiltName.trim() || `${selectedSiteRecipe.defaultName} (Site-Built)`,
            params: paramsToSend,
          },
          fetch,
          signal,
        )
        if (!mountedRef.current || signal.aborted) return
        setForgeBridgeUrl(forgeBridgeUrl)
        customModelUrl = forged.modelUrl
        if (
          Array.isArray(forged.dimensionsMm) &&
          forged.dimensionsMm.length === 3 &&
          forged.dimensionsMm.every((d) => typeof d === 'number' && Number.isFinite(d) && d > 0)
        ) {
          customDimensionsMm = [forged.dimensionsMm[0], forged.dimensionsMm[1], forged.dimensionsMm[2]]
        }
        bridgeStatusPrefix = `${forged.cached ? 'Cached' : 'Built'} ${forged.slug} (${forged.kb} KB · ${forged.triangles} tris) + ${takeoffSnap.lines.length} raw material lines (${fmtUsd(takeoffSnap.totalMaterialUsd)})`
        setForgeStatus(bridgeStatusPrefix)
      } catch (err) {
        if (!mountedRef.current || signal.aborted) return
        setForgeError(err instanceof Error ? err.message : String(err))
        setForgeStatus(null)
        return
      } finally {
        if (mountedRef.current && fetchAbortRef.current?.signal === signal) setIsForging(false)
      }
    }

    try {
      const liveNodes = useScene.getState().nodes
      const levelId = activeLevelOf(liveNodes, useViewer.getState().selection.levelId)
      if (!levelId) {
        setForgeError('Create or select a building level before placing catalog items.')
        return
      }
      const dimsMm = customDimensionsMm ?? estimateRecipeBoundsMm(selectedSiteRecipe, paramsToSend)
      const dimsM: readonly [number, number, number] = [dimsMm[0] / 1000, dimsMm[1] / 1000, dimsMm[2] / 1000]
      const res = catalogAgentOperations.catalog_forge_custom_item(
        liveNodes as unknown as Parameters<typeof catalogAgentOperations.catalog_forge_custom_item>[0],
        {
          recipeId: selectedSiteRecipe.id,
          name: siteBuiltName.trim() || `${selectedSiteRecipe.defaultName} (Site-Built)`,
          params: paramsToSend,
          customModelUrl,
          customDimensionsMm,
          levelId,
          position: computePlacementCoords(liveNodes, levelId, selectedSiteRecipe.id, dimsM),
          rotation: placementRotationRad,
          quantity: 1,
          roomName: defaultRoomName,
        },
        { activeLevelId: levelId } as Parameters<typeof catalogAgentOperations.catalog_forge_custom_item>[2],
      )
      commitCreatedNodes(res.changes.create)
      const warning = res.result.doorwayWarning
      const baseMsg =
        bridgeStatusPrefix ??
        `Placed site-built ${selectedSiteRecipe.id} (${res.result.materialTakeoff?.lines.length ?? 0} material lines -> BOM)`
      setForgeStatus(warning ? `${baseMsg} — ${warning}` : baseMsg)
    } catch (err) {
      setForgeError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 9, fontSize: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 13 }}>GLB Forge &amp; SKU Catalog</div>
          <div style={{ opacity: 0.7, fontSize: 11 }}>
            {facets.totalSkus} SKUs · {allManufacturedCount} product / {siteBuiltRecipes.length} site-built
          </div>
        </div>
        <button
          type="button"
          onClick={() => openEditorView(CATALOG_SCHEDULE_VIEW_ID)}
          style={{
            padding: '5px 8px',
            borderRadius: 6,
            border: '1px solid rgba(56,189,248,0.45)',
            background: 'rgba(56,189,248,0.16)',
            color: 'inherit',
            fontSize: 11,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          BOM ({bom.itemCount} · ${bom.grandTotalUsd.toFixed(0)})
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
        <button
          type="button"
          onClick={() => switchTab('skus')}
          style={{
            padding: '6px 4px',
            borderRadius: 6,
            border: activeTab === 'skus' ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.14)',
            background: activeTab === 'skus' ? 'rgba(56,189,248,0.2)' : 'rgba(255,255,255,0.04)',
            color: 'inherit',
            fontWeight: 700,
            fontSize: 11,
            cursor: 'pointer',
          }}
        >
          Catalog ({facets.totalSkus})
        </button>
        <button
          type="button"
          onClick={() => switchTab('add-sku')}
          style={{
            padding: '6px 4px',
            borderRadius: 6,
            border: activeTab === 'add-sku' ? '1px solid #4ade80' : '1px solid rgba(255,255,255,0.14)',
            background: activeTab === 'add-sku' ? 'rgba(74,222,128,0.2)' : 'rgba(255,255,255,0.04)',
            color: 'inherit',
            fontWeight: 700,
            fontSize: 11,
            cursor: 'pointer',
          }}
        >
          + Real SKU
        </button>
        <button
          type="button"
          onClick={() => switchTab('site-built')}
          style={{
            padding: '6px 4px',
            borderRadius: 6,
            border: activeTab === 'site-built' ? '1px solid #2dd4bf' : '1px solid rgba(255,255,255,0.14)',
            background: activeTab === 'site-built' ? 'rgba(45,212,191,0.2)' : 'rgba(255,255,255,0.04)',
            color: 'inherit',
            fontWeight: 700,
            fontSize: 11,
            cursor: 'pointer',
          }}
        >
          Site-Built ({siteBuiltRecipes.length})
        </button>
      </div>

      {!activeLevelId && (
        <div
          style={{
            padding: '6px 8px',
            borderRadius: 6,
            fontSize: 11,
            background: 'rgba(251,191,36,0.14)',
            border: '1px solid rgba(251,191,36,0.4)',
          }}
        >
          Add or select a building level before placing 3D items.
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 64px 52px', gap: 5 }}>
        <input
          type="number"
          step={0.5}
          value={placeX}
          onChange={(e) => setPlaceX(e.target.value)}
          placeholder="Place X (m, auto)"
          title="Optional X coordinate in meters"
          style={inputStyle}
        />
        <input
          type="number"
          step={0.5}
          value={placeZ}
          onChange={(e) => setPlaceZ(e.target.value)}
          placeholder="Place Z (m, auto)"
          title="Optional Z coordinate in meters"
          style={inputStyle}
        />
        <select
          value={String(placeRotDeg)}
          onChange={(e) => setPlaceRotDeg(Number(e.target.value))}
          title="Placement yaw rotation (degrees)"
          style={inputStyle}
        >
          <option value="0">0°</option>
          <option value="90">90°</option>
          <option value="180">180°</option>
          <option value="270">270°</option>
        </select>
        <button
          type="button"
          onClick={handleFocusCoords}
          title="Focus 3D camera on placement coordinates"
          style={{
            padding: '5px 4px',
            borderRadius: 6,
            border: '1px solid rgba(56,189,248,0.45)',
            background: 'rgba(56,189,248,0.14)',
            color: 'inherit',
            fontWeight: 700,
            fontSize: 11,
            cursor: 'pointer',
          }}
        >
          Focus
        </button>
      </div>

      {activeTab === 'skus' && (
        <>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search SKU, 3050, Clopay, Trex, Tesla, HardiePlank..."
            style={inputStyle}
          />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <select
              value={activeTrade}
              onChange={(e) => setActiveTrade(e.target.value as CatalogTrade | '')}
              style={inputStyle}
            >
              <option value="">All Trades ({CATALOG_TRADES.length})</option>
              {CATALOG_TRADES.map((t) => (
                <option key={t} value={t}>
                  {TRADE_LABELS[t]} ({facets.byTrade[t] ?? 0})
                </option>
              ))}
            </select>

            <select value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} style={inputStyle}>
              <option value="">All Brands ({facets.manufacturersCount})</option>
              {manufacturers.map((m) => (
                <option key={m} value={m}>
                  {m} ({facets.byManufacturer[m] ?? 0})
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <input
              type="text"
              value={defaultRoomName}
              onChange={(e) => setDefaultRoomName(e.target.value)}
              placeholder="Room / Zone"
              style={inputStyle}
            />
            <input
              type="text"
              value={assetBaseUrl}
              onChange={(e) => setAssetBaseUrl(e.target.value)}
              placeholder="/assets/skus/"
              title="GLB Base URL (local path, CDN, or http://127.0.0.1:4895/skus/)"
              style={{
                ...inputStyle,
                borderColor: !assetBaseUrl.trim() || assetUrlValid ? undefined : '#f87171',
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 420, overflowY: 'auto' }}>
            {results.length === 0 && (
              <div style={{ padding: 14, textAlign: 'center', opacity: 0.7, fontSize: 11.5 }}>
                No matching built-in SKUs. Switch to &ldquo;+ Real SKU&rdquo; to register any outside supply-house product.
              </div>
            )}
            {results.map((skuRec) => (
              <div
                key={skuRec.sku}
                style={{
                  padding: 8,
                  borderRadius: 7,
                  border: '1px solid var(--border, rgba(255,255,255,0.12))',
                  background: 'rgba(255,255,255,0.03)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span
                    style={{
                      fontFamily: 'ui-monospace, monospace',
                      fontSize: 11,
                      fontWeight: 700,
                      color: TRADE_COLORS[skuRec.trade],
                    }}
                  >
                    {skuRec.sku}
                  </span>
                  <span style={{ fontWeight: 700, fontSize: 11, color: '#4ade80' }}>
                    {fmtUsd(skuRec.estUnitPriceUsd)}/{skuRec.unitOfMeasure}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, fontWeight: 600, lineHeight: 1.25 }}>{skuRec.name}</div>
                <div style={{ fontSize: 10.5, opacity: 0.72, display: 'flex', justifyContent: 'space-between' }}>
                  <span>
                    {skuRec.manufacturer} · CSI {skuRec.csiDivision}
                  </span>
                  <span>{skuRec.dimensionsMm.join('×')} mm</span>
                </div>
                <button
                  type="button"
                  disabled={!activeLevelId}
                  onClick={() => handlePlace(skuRec)}
                  style={{
                    marginTop: 2,
                    padding: '4px 8px',
                    borderRadius: 5,
                    border: '1px solid rgba(255,255,255,0.18)',
                    background: 'rgba(255,255,255,0.08)',
                    color: 'inherit',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: activeLevelId ? 'pointer' : 'not-allowed',
                    opacity: activeLevelId ? 1 : 0.45,
                  }}
                >
                  + Place in 3D Scene
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {activeTab === 'add-sku' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div style={{ fontSize: 11, opacity: 0.78, lineHeight: 1.3 }}>
            Add any real product from a plumbing/electrical/lumber supply house (Ferguson, Hajoca, Graybar, ABC Supply, or a manufacturer spec sheet). Saved permanently to your SKU catalog.
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              value={forgeBridgeUrl}
              onChange={(e) => setForgeBridgeUrl(e.target.value)}
              placeholder="http://127.0.0.1:4895"
              style={{ ...inputStyle, borderColor: !forgeBridgeUrl.trim() || bridgeUrlValid ? undefined : '#f87171' }}
            />
            <button
              type="button"
              disabled={!bridgeUrlValid || isForging}
              onClick={handleProbeBridge}
              style={{
                padding: '6px 8px',
                borderRadius: 6,
                border: '1px solid rgba(255,255,255,0.18)',
                background: 'rgba(255,255,255,0.08)',
                color: 'inherit',
                fontSize: 11,
                fontWeight: 600,
                cursor: bridgeUrlValid && !isForging ? 'pointer' : 'not-allowed',
                opacity: bridgeUrlValid && !isForging ? 1 : 0.5,
              }}
            >
              Test
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <input
              type="text"
              value={regBrand}
              onChange={(e) => setRegBrand(e.target.value)}
              placeholder="Brand (e.g. Viega, Navien)"
              style={inputStyle}
            />
            <input
              type="text"
              value={regSku}
              onChange={(e) => setRegSku(e.target.value)}
              placeholder="Real SKU / MPN #"
              style={inputStyle}
            />
          </div>

          <input
            type="text"
            list="krusch-supply-houses"
            value={regChannel}
            onChange={(e) => setRegChannel(e.target.value)}
            placeholder="Supplier (Ferguson, Graybar, Hajoca...)"
            style={inputStyle}
          />
          <datalist id="krusch-supply-houses">
            {COMMON_SUPPLY_HOUSES.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>

          <input
            type="text"
            value={regName}
            onChange={(e) => setRegName(e.target.value)}
            placeholder="Product description"
            style={inputStyle}
          />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <input
              type="number"
              min={0}
              step={1}
              value={regPrice}
              onChange={(e) => setRegPrice(e.target.value)}
              placeholder="Unit Price ($)"
              style={inputStyle}
            />
            <input
              type="text"
              value={regCsi}
              onChange={(e) => setRegCsi(e.target.value)}
              placeholder="CSI (e.g. 22 11 16)"
              style={inputStyle}
            />
          </div>

          <input
            type="url"
            value={regSpecUrl}
            onChange={(e) => setRegSpecUrl(e.target.value)}
            placeholder="Spec Sheet / Product URL (optional)"
            style={{
              ...inputStyle,
              borderColor: !regSpecUrl.trim() || isSafeHttpUrl(regSpecUrl) ? undefined : '#f87171',
            }}
          />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <select
              value={regTradeFilter}
              onChange={(e) => {
                const t = e.target.value
                setRegTradeFilter(t)
                setForgeError(null)
                const list = searchRecipes({ buildMode: 'manufactured', trade: t || undefined })
                const next = list[0]
                if (next) {
                  setRegRecipeId(next.id)
                  setRegParams({ ...next.defaultParams })
                } else {
                  setRegRecipeId('')
                  setRegParams({})
                }
              }}
              style={inputStyle}
            >
              <option value="">All Trades ({CATALOG_TRADES.length})</option>
              {CATALOG_TRADES.map((t) => (
                <option key={t} value={t}>
                  {TRADE_LABELS[t]}
                </option>
              ))}
            </select>

            <select
              value={selectedRegRecipe?.id ?? ''}
              onChange={(e) => {
                const id = e.target.value
                setRegRecipeId(id)
                setForgeError(null)
                const next = getRecipeById(id)
                if (next) setRegParams({ ...next.defaultParams })
              }}
              style={inputStyle}
            >
              {manufacturedRecipes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id}
                </option>
              ))}
            </select>
          </div>

          {selectedRegRecipe && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
                maxHeight: 150,
                overflowY: 'auto',
                padding: 7,
                borderRadius: 6,
                border: '1px solid rgba(255,255,255,0.12)',
                background: 'rgba(255,255,255,0.03)',
              }}
            >
              {Object.entries(selectedRegRecipe.parameterSchema).map(([key, spec]) => {
                const defVal = selectedRegRecipe.defaultParams[key]
                const val = regParams[key] ?? defVal ?? spec.min
                const step = resolveSliderStep(spec, defVal)
                return (
                  <label key={key} style={{ display: 'flex', flexDirection: 'column', gap: 1, fontSize: 10.5 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ fontFamily: 'ui-monospace, monospace' }}>{key}</span>
                      <span>
                        {val}
                        {spec.unit ? ` ${spec.unit}` : ''} ({spec.min}-{spec.max})
                      </span>
                    </div>
                    <input
                      type="range"
                      min={spec.min}
                      max={spec.max}
                      step={step}
                      value={val}
                      onChange={(e) => setRegParams((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
                    />
                  </label>
                )
              })}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 6 }}>
            <button
              type="button"
              disabled={!activeLevelId || isForging || !selectedRegRecipe || !bridgeUrlValid}
              onClick={() => handleRegisterAndPlaceRealSku(true)}
              style={{
                padding: '7px 8px',
                borderRadius: 6,
                border: '1px solid rgba(74,222,128,0.6)',
                background: 'rgba(74,222,128,0.2)',
                color: 'inherit',
                fontSize: 11.5,
                fontWeight: 700,
                cursor: activeLevelId && !isForging && selectedRegRecipe && bridgeUrlValid ? 'pointer' : 'not-allowed',
                opacity: activeLevelId && !isForging && selectedRegRecipe && bridgeUrlValid ? 1 : 0.5,
              }}
            >
              {isForging ? 'Saving & Forging...' : 'Save SKU, Forge & Place'}
            </button>
            <button
              type="button"
              disabled={!activeLevelId || isForging || !selectedRegRecipe}
              onClick={() => handleRegisterAndPlaceRealSku(false)}
              style={{
                padding: '7px 8px',
                borderRadius: 6,
                border: '1px solid rgba(255,255,255,0.18)',
                background: 'rgba(255,255,255,0.06)',
                color: 'inherit',
                fontSize: 11,
                fontWeight: 600,
                cursor: activeLevelId && !isForging && selectedRegRecipe ? 'pointer' : 'not-allowed',
                opacity: activeLevelId && !isForging && selectedRegRecipe ? 1 : 0.5,
              }}
            >
              Proxy
            </button>
          </div>
        </div>
      )}

      {activeTab === 'site-built' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div style={{ fontSize: 11, opacity: 0.78, lineHeight: 1.3 }}>
            Site-built assemblies automatically explode into real purchasable lumber, concrete, sheathing, insulation, Simpson hardware &amp; fasteners in the BOM.
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              value={forgeBridgeUrl}
              onChange={(e) => setForgeBridgeUrl(e.target.value)}
              placeholder="http://127.0.0.1:4895"
              style={{ ...inputStyle, borderColor: !forgeBridgeUrl.trim() || bridgeUrlValid ? undefined : '#f87171' }}
            />
            <button
              type="button"
              disabled={!bridgeUrlValid || isForging}
              onClick={handleProbeBridge}
              style={{
                padding: '6px 8px',
                borderRadius: 6,
                border: '1px solid rgba(255,255,255,0.18)',
                background: 'rgba(255,255,255,0.08)',
                color: 'inherit',
                fontSize: 11,
                fontWeight: 600,
                cursor: bridgeUrlValid && !isForging ? 'pointer' : 'not-allowed',
                opacity: bridgeUrlValid && !isForging ? 1 : 0.5,
              }}
            >
              Test
            </button>
          </div>

          <select
            value={selectedSiteRecipe?.id ?? ''}
            onChange={(e) => {
              const id = e.target.value
              setSelectedRecipeId(id)
              const next = getRecipeById(id)
              if (next) {
                setSiteBuiltParams({ ...next.defaultParams })
                setSiteBuiltName(`${next.defaultName} (Site-Built)`)
                setForgeError(null)
              }
            }}
            style={inputStyle}
          >
            {siteBuiltRecipes.map((r) => (
              <option key={r.id} value={r.id}>
                [{TRADE_LABELS[r.trade]}] {r.id}
              </option>
            ))}
          </select>

          {selectedSiteRecipe && (
            <>
              <input
                type="text"
                value={siteBuiltName}
                onChange={(e) => setSiteBuiltName(e.target.value)}
                placeholder="Site-built assembly name"
                style={inputStyle}
              />

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                  maxHeight: 140,
                  overflowY: 'auto',
                  padding: 7,
                  borderRadius: 6,
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'rgba(255,255,255,0.03)',
                }}
              >
                {Object.entries(selectedSiteRecipe.parameterSchema).map(([key, spec]) => {
                  const defVal = selectedSiteRecipe.defaultParams[key]
                  const val = siteBuiltParams[key] ?? defVal ?? spec.min
                  const step = resolveSliderStep(spec, defVal)
                  return (
                    <label key={key} style={{ display: 'flex', flexDirection: 'column', gap: 1, fontSize: 10.5 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ fontFamily: 'ui-monospace, monospace' }}>{key}</span>
                        <span>
                          {val}
                          {spec.unit ? ` ${spec.unit}` : ''} ({spec.min}-{spec.max})
                        </span>
                      </div>
                      <input
                        type="range"
                        min={spec.min}
                        max={spec.max}
                        step={step}
                        value={val}
                        onChange={(e) =>
                          setSiteBuiltParams((prev) => ({
                            ...prev,
                            [key]: Number(e.target.value),
                          }))
                        }
                      />
                    </label>
                  )
                })}
              </div>

              {liveSiteTakeoff && (
                <div
                  style={{
                    padding: 7,
                    borderRadius: 6,
                    border: '1px solid rgba(45,212,191,0.35)',
                    background: 'rgba(45,212,191,0.08)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                    maxHeight: 120,
                    overflowY: 'auto',
                    fontSize: 10.5,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                    <span>Raw Materials Takeoff ({liveSiteTakeoff.lines.length} SKUs)</span>
                    <span style={{ color: '#4ade80' }}>{fmtUsd(liveSiteTakeoff.totalMaterialUsd)}</span>
                  </div>
                  {liveSiteTakeoff.lines.map((m, idx) => (
                    <div key={`${m.sku}-${idx}`} style={{ display: 'flex', justifyContent: 'space-between', opacity: 0.85, gap: 6 }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {m.quantity} {m.unitOfMeasure} × {m.name}
                      </span>
                      <span style={{ whiteSpace: 'nowrap' }}>{fmtUsd(m.extendedUsd)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 6 }}>
                <button
                  type="button"
                  disabled={!activeLevelId || isForging || !bridgeUrlValid}
                  onClick={() => handleBuildSiteAssembly(true)}
                  style={{
                    padding: '7px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(45,212,191,0.6)',
                    background: 'rgba(45,212,191,0.22)',
                    color: 'inherit',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: activeLevelId && !isForging && bridgeUrlValid ? 'pointer' : 'not-allowed',
                    opacity: activeLevelId && !isForging && bridgeUrlValid ? 1 : 0.5,
                  }}
                >
                  {isForging ? 'Building B-Rep...' : 'Build & Place in 3D'}
                </button>
                <button
                  type="button"
                  disabled={!activeLevelId || isForging}
                  onClick={() => handleBuildSiteAssembly(false)}
                  style={{
                    padding: '7px 8px',
                    borderRadius: 6,
                    border: '1px solid rgba(255,255,255,0.18)',
                    background: 'rgba(255,255,255,0.06)',
                    color: 'inherit',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: activeLevelId && !isForging ? 'pointer' : 'not-allowed',
                    opacity: activeLevelId && !isForging ? 1 : 0.5,
                  }}
                >
                  Proxy
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {forgeStatus && (
        <div
          style={{
            padding: '6px 8px',
            borderRadius: 6,
            fontSize: 11,
            background: 'rgba(74,222,128,0.14)',
            border: '1px solid rgba(74,222,128,0.4)',
          }}
        >
          {forgeStatus}
        </div>
      )}
      {forgeError && (
        <div
          style={{
            padding: '6px 8px',
            borderRadius: 6,
            fontSize: 11,
            background: 'rgba(248,113,113,0.14)',
            border: '1px solid rgba(248,113,113,0.4)',
          }}
        >
          {forgeError}
        </div>
      )}
    </div>
  )
}
