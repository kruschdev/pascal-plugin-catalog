/**
 * Main browser entry (`@kruschdev/pascal-plugin-catalog`).
 *
 * Exports the full Pascal Plugin API v1 surface:
 * - `catalogPlugin`: Core `Plugin` manifest (`apiVersion: 1`, `catalog:sku-item` + InspectorExtension)
 * - `catalogHostPanel`: Left-rail `EditorHostPanel` (searchable 678-SKU Home Depot & Pro browser)
 * - `catalogScheduleView`: Full-pane `EditorHostView` (Multi-Trade Real-SKU Procurement BOM + CSV)
 * - `catalogChatExtension`: `PluginChatExtension` (`/` actions + lazy tool result cards)
 */

import type { AnyNodeDefinition, InspectorExtension, Plugin } from '@pascal-app/core'
import type { EditorHostPanel, EditorHostView, PluginChatExtension } from '@pascal-app/editor'
import { catalogSkuItemParametrics } from './nodes/parametrics'
import { catalogSkuItemRenderDefinition } from './nodes/sku-item'
import { CATALOG_PLUGIN_ID, CATALOG_SCHEDULE_VIEW_ID, catalogRenderPlugin } from './render'

export const catalogInspectorExtensions: InspectorExtension[] = [
  {
    id: `${CATALOG_PLUGIN_ID}:sku-inspector`,
    pluginId: CATALOG_PLUGIN_ID,
    kinds: ['catalog:sku-item'],
    icon: { kind: 'iconify', name: 'lucide:package' },
    title: 'Manufacturer SKU & Swap',
    component: () => import('./ui/inspector-card'),
  },
]

export const catalogSkuItemDefinition: AnyNodeDefinition = {
  ...catalogSkuItemRenderDefinition,
  snapProfile: 'item' as const,
  parametrics: catalogSkuItemParametrics,
} as unknown as AnyNodeDefinition

export const catalogPlugin: Plugin = {
  ...catalogRenderPlugin,
  nodes: [catalogSkuItemDefinition],
  inspectorExtensions: catalogInspectorExtensions,
}

export const catalogHostPanel: EditorHostPanel = {
  id: `${CATALOG_PLUGIN_ID}:panel`,
  pluginId: CATALOG_PLUGIN_ID,
  label: 'SKU Catalog',
  summary: '678+ real-world manufacturer & Home Depot 3D B-rep SKUs across 9 trades and 115 brands.',
  description:
    'Search and place grounded manufacturer building products (Andersen, JELD-WEN, Clopay, Hampton Bay, Kohler, Trex, Halo, Tesla, James Hardie, Owens Corning, Simpson Strong-Tie, Square D, Charlotte Pipe) backed by SolidCraft B-rep .glb assets, live size/brand swapping, and CSI-coded procurement BOMs.',
  category: 'Catalog & Procurement',
  creator: {
    name: 'Kevin Ruschman (@kruschdev)',
    url: 'https://github.com/kruschdev',
  },
  pluginUrl: 'https://github.com/kruschdev/pascal-plugin-catalog',
  icon: { kind: 'iconify', name: 'lucide:package' },
  component: () => import('./ui/catalog-panel'),
  defaultInstalled: false,
}

export const catalogScheduleView: EditorHostView = {
  id: CATALOG_SCHEDULE_VIEW_ID,
  pluginId: CATALOG_PLUGIN_ID,
  label: 'SKU Procurement BOM',
  description: 'Consolidated real-world manufacturer SKU bill of materials grouped by trade and CSI MasterFormat division with CSV export.',
  icon: { kind: 'iconify', name: 'lucide:clipboard-list' },
  component: () => import('./ui/schedule-view'),
  workspaces: ['edit'],
  defaultPinned: false,
}

export const catalogChatExtension: PluginChatExtension = {
  pluginId: CATALOG_PLUGIN_ID,
  cards: {
    catalog_search_skus: () => import('./ui/chat-card'),
    catalog_place_sku: () => import('./ui/chat-card'),
    catalog_swap_sku: () => import('./ui/chat-card'),
    catalog_schedule_bom: () => import('./ui/chat-card'),
    catalog_configure_source: () => import('./ui/chat-card'),
    catalog_list_recipes: () => import('./ui/chat-card'),
    catalog_forge_custom_item: () => import('./ui/chat-card'),
    catalog_register_real_sku: () => import('./ui/chat-card'),
  },
  actions: [
    {
      id: 'catalog-search-place',
      label: 'Place Real-World SKU',
      hint: 'Search 678+ verified manufacturer SKUs across 9 trades and place one into the 3D scene',
      prompt: 'Search the real-world SKU catalog with catalog_search_skus and place the requested building product via catalog_place_sku.',
    },
    {
      id: 'catalog-register-sku',
      label: 'Add Outside Supply-House SKU',
      hint: 'Register and place a real-world brand/part # from Ferguson, Graybar, Hajoca, ABC Supply, or any spec sheet',
      prompt: 'Use catalog_list_recipes (buildMode: "manufactured") to pick the matching geometry template, then register and place the real-world product with catalog_register_real_sku.',
    },
    {
      id: 'catalog-site-built',
      label: 'Build Site-Framed Assembly (w/ Materials)',
      hint: 'Build a custom pergola, deck, stud wall, fence, or stair flight and automatically explode its raw lumber & hardware into the BOM',
      prompt: 'List site-built assemblies with catalog_list_recipes (buildMode: "site-built") and place one with catalog_forge_custom_item so its real raw materials roll into the BOM.',
    },
    {
      id: 'catalog-bom',
      label: 'Real-SKU & Materials BOM',
      hint: 'Generate a consolidated multi-trade CSI MasterFormat procurement schedule and formula-safe CSV',
      prompt: 'Run catalog_schedule_bom to generate the full CSI-coded procurement BOM and CSV.',
    },
  ],
}

export default catalogPlugin
export * from './render'
export * from './catalog'
