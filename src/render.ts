/**
 * Read-only viewer entry (`@kruschdev/pascal-plugin-catalog/render`).
 * Strictly editor-free: zero `@pascal-app/editor` or `next` imports (verified by `bun run check:render`).
 */

import type { AnyNodeDefinition, Plugin } from '@pascal-app/core'
import { catalogSkuItemRenderDefinition } from './nodes/sku-item'

export const CATALOG_PLUGIN_ID = 'krusch:catalog' as const
export const CATALOG_SCHEDULE_VIEW_ID = 'krusch:catalog:schedule' as const

export const catalogRenderPlugin: Plugin = {
  id: CATALOG_PLUGIN_ID,
  apiVersion: 1,
  nodes: [catalogSkuItemRenderDefinition as unknown as AnyNodeDefinition],
}

export default catalogRenderPlugin
export {
  CatalogSkuItemNode,
  catalogSkuItemRenderDefinition,
  buildCatalogSkuItemGeometry,
  buildCatalogSkuItemFloorplan,
  getCatalogSkuItemPorts,
  configureCatalogAssetResolver,
  getCatalogAssetResolver,
  clearCatalogGlbCache,
} from './nodes/sku-item'
