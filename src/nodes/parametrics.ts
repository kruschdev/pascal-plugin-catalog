/**
 * Auto-derived Pascal Inspector Parametrics for `catalog:sku-item`.
 */

import type { ParametricDescriptor } from '@pascal-app/core'
import type { CatalogSkuItemNode } from './sku-item'

export const catalogSkuItemParametrics: ParametricDescriptor<CatalogSkuItemNode> = {
  groups: [
    {
      label: 'Real-World Manufacturer SKU',
      fields: [
        { key: 'quantity', kind: 'number', label: 'Procurement Qty', min: 1, max: 500, step: 1 },
        { key: 'unitPriceOverrideUsd', kind: 'number', label: 'Unit Price Override ($)', min: 0, step: 1 },
        { key: 'rotation', kind: 'number', label: 'Rotation (rad)', step: 0.1 },
      ],
    },
  ],
}
