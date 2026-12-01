'use client'

import { useScene } from '@pascal-app/editor'
import { create } from 'zustand'
import {
  type CatalogTrade,
  DEFAULT_ASSET_BASE_URL,
  DEFAULT_FORGE_BRIDGE_URL,
  isSafeAssetBaseUrl,
  isSafeBridgeUrl,
} from '../catalog'
import { configureCatalogAssetResolver, getCatalogAssetResolver } from '../nodes/sku-item'

export type CatalogPanelTab = 'skus' | 'add-sku' | 'site-built'

interface CatalogUiState {
  activeTab: CatalogPanelTab
  query: string
  activeTrade: CatalogTrade | ''
  manufacturer: string
  defaultRoomName: string
  assetBaseUrl: string
  forgeBridgeUrl: string
  selectedRecipeId: string
  placeX: string
  placeZ: string
  placeRotDeg: number
  markupPct: number
  salesTaxPct: number
  setActiveTab: (tab: CatalogPanelTab) => void
  setQuery: (q: string) => void
  setActiveTrade: (t: CatalogTrade | '') => void
  setManufacturer: (m: string) => void
  setDefaultRoomName: (r: string) => void
  setAssetBaseUrl: (url: string) => void
  setForgeBridgeUrl: (url: string) => void
  setSelectedRecipeId: (id: string) => void
  setPlaceX: (x: string) => void
  setPlaceZ: (z: string) => void
  setPlaceRotDeg: (deg: number) => void
  setMarkupPct: (v: number) => void
  setSalesTaxPct: (v: number) => void
}

function clampPct(v: number, max = 200): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0
}

function markPlacedCatalogNodesDirty(): void {
  const sceneState = useScene.getState() as {
    nodes?: Record<string, { id?: string; type?: string }>
    markDirty?: (id: never) => void
  }
  if (typeof sceneState.markDirty !== 'function' || !sceneState.nodes) return
  for (const [key, node] of Object.entries(sceneState.nodes)) {
    if (node?.type === 'catalog:sku-item') {
      sceneState.markDirty((node.id ?? key) as never)
    }
  }
}

export const useCatalogUi = create<CatalogUiState>((set, get) => ({
  activeTab: 'skus',
  query: '',
  activeTrade: '',
  manufacturer: '',
  defaultRoomName: 'Main Level',
  assetBaseUrl: DEFAULT_ASSET_BASE_URL,
  forgeBridgeUrl: DEFAULT_FORGE_BRIDGE_URL,
  selectedRecipeId: 'outdoor-cedar-pergola',
  placeX: '',
  placeZ: '',
  placeRotDeg: 0,
  markupPct: 0,
  salesTaxPct: 0,
  setActiveTab: (activeTab) => set({ activeTab }),
  setQuery: (query) => set({ query }),
  setActiveTrade: (activeTrade) => set({ activeTrade }),
  setManufacturer: (manufacturer) => set({ manufacturer }),
  setDefaultRoomName: (defaultRoomName) => set({ defaultRoomName }),
  setAssetBaseUrl: (assetBaseUrl) => {
    const prevStoreVal = get().assetBaseUrl
    const prevResolved = getCatalogAssetResolver().assetBaseUrl
    const trimmed = assetBaseUrl.trim()
    if (!trimmed) {
      const next = configureCatalogAssetResolver({ assetBaseUrl: DEFAULT_ASSET_BASE_URL })
      set({ assetBaseUrl: '' })
      if (next.assetBaseUrl !== prevResolved || prevStoreVal !== '') {
        markPlacedCatalogNodesDirty()
      }
      return
    }
    if (isSafeAssetBaseUrl(trimmed)) {
      const next = configureCatalogAssetResolver({ assetBaseUrl: trimmed })
      set({ assetBaseUrl })
      if (next.assetBaseUrl !== prevResolved || prevStoreVal !== assetBaseUrl) {
        markPlacedCatalogNodesDirty()
      }
      return
    }
    set({ assetBaseUrl })
  },
  setForgeBridgeUrl: (forgeBridgeUrl) => {
    const prevStoreVal = get().forgeBridgeUrl
    const prevResolved = getCatalogAssetResolver().forgeBridgeUrl ?? ''
    const trimmed = forgeBridgeUrl.trim()
    if (!trimmed) {
      const next = configureCatalogAssetResolver({ forgeBridgeUrl: '' })
      set({ forgeBridgeUrl: '' })
      if ((next.forgeBridgeUrl ?? '') !== prevResolved || prevStoreVal !== '') {
        markPlacedCatalogNodesDirty()
      }
      return
    }
    if (isSafeBridgeUrl(trimmed)) {
      const next = configureCatalogAssetResolver({ forgeBridgeUrl: trimmed })
      set({ forgeBridgeUrl })
      if ((next.forgeBridgeUrl ?? '') !== prevResolved || prevStoreVal !== forgeBridgeUrl) {
        markPlacedCatalogNodesDirty()
      }
      return
    }
    set({ forgeBridgeUrl })
  },
  setSelectedRecipeId: (selectedRecipeId) => set({ selectedRecipeId }),
  setPlaceX: (placeX) => set({ placeX }),
  setPlaceZ: (placeZ) => set({ placeZ }),
  setPlaceRotDeg: (placeRotDeg) => set({ placeRotDeg: Number.isFinite(placeRotDeg) ? placeRotDeg : 0 }),
  setMarkupPct: (markupPct) => set({ markupPct: clampPct(markupPct, 200) }),
  setSalesTaxPct: (salesTaxPct) => set({ salesTaxPct: clampPct(salesTaxPct, 30) }),
}))
