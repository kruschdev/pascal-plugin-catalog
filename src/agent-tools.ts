/**
 * Pure Zod-only Agent Tool Contracts (`@kruschdev/pascal-plugin-catalog/agent-tools`).
 * Conforms to Pascal DECISIONS.md E-016: zero Three.js, React, viewer, or editor imports.
 */

import type { PluginAgentTools } from '@pascal-app/core/agent-tools'
import { z } from 'zod'
import { CATALOG_TRADES } from './catalog/types'

const TradeEnum = z.enum(CATALOG_TRADES)
const Vec3 = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()])
const PositiveVec3 = z.tuple([
  z.number().finite().positive(),
  z.number().finite().positive(),
  z.number().finite().positive(),
])

export const catalogAgentTools: PluginAgentTools = {
  pluginId: 'krusch:catalog',
  apiVersion: 1,
  version: '0.1.0',
  instructions:
    'Real-World Manufacturer & Supply-House 3D B-Rep SKU Catalog + Site-Built Material Takeoff plugin covering 678+ verified building products across 9 trades and 115 real brands, plus 101 parametric B-rep CAD templates split cleanly into 85 manufactured templates (strictly grounded to real Brand + SKU/MPN + Supply House) and 16 site-built assemblies (which automatically explode into real purchasable lumber, concrete, sheathing, insulation, Simpson hardware, and fastener materials in the BOM).',
  skills: [
    {
      name: 'real-sku-placement-and-bom',
      summary: 'Ground every manufactured 3D item in a real-world SKU from any supplier (Home Depot, Ferguson, Graybar, Hajoca, ABC Supply, etc.), and explode site-built assemblies into real raw building materials in the BOM',
      body: [
        '1. Use `catalog_search_skus` to look up built-in manufacturer SKUs by trade, brand, callout, CSI division, or `pascalSkuId`.',
        '2. Use `catalog_place_sku` to place a built-in SKU at `[x, y, z]` meters on any building level (omit `position` to auto-resolve ceiling/wall/sill elevation).',
        '3. Need a product from a plumbing supply house (Ferguson, Hajoca), electrical distributor (Graybar, CED), or another brand? Use `catalog_register_real_sku` with the real Brand, SKU/MPN, Supplier, Unit Price, and spec dimensions.',
        '4. Need a site-built structure (pergola, deck, stud wall, fence, railing, stairs, insulated wall)? Use `catalog_list_recipes` (`buildMode: "site-built"`) and `catalog_forge_custom_item` — its BOM automatically explodes into real raw material quantities and pricing.',
        '5. Use `catalog_schedule_bom` to roll up all manufactured SKUs and exploded site-built raw materials by trade and CSI MasterFormat division with formula-safe CSV export.',
      ].join('\n'),
    },
  ],
  tools: [
    {
      name: 'catalog_search_skus',
      title: 'Search real-world manufacturer & Home Depot SKUs',
      description:
        'Search the 678+ verified B-rep SKU catalog by keyword, trade, manufacturer, Home Depot department, CSI prefix, `pascalSkuId`, or maximum unit price.',
      runsIn: 'operation',
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      input: {
        query: z.string().trim().optional(),
        trade: TradeEnum.optional(),
        manufacturer: z.string().trim().optional(),
        department: z.string().trim().optional(),
        recipeId: z.string().trim().optional(),
        csiPrefix: z.string().trim().optional(),
        pascalSkuId: z.string().trim().optional(),
        maxPriceUsd: z.number().finite().min(0).optional(),
        limit: z.number().int().min(1).max(100).default(20),
      },
    },
    {
      name: 'catalog_place_sku',
      title: 'Place a real-world manufacturer SKU into the 3D scene',
      description:
        'Create a grounded `catalog:sku-item` node backed by a verified real-world SKU code (e.g. `AND-400-TW3050`, `CLO-GD40-1607`, `HB-B36-SHK`, `TSL-WC-GEN3-48A`). Omit `position` to auto-resolve ceiling/wall mount elevation.',
      runsIn: 'operation',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      input: {
        sku: z.string().trim().min(3),
        levelId: z.string().trim().min(1).optional(),
        position: Vec3.optional(),
        rotation: z.number().finite().default(0),
        quantity: z.number().int().min(1).max(500).default(1),
        roomName: z.string().trim().default('Unassigned'),
        name: z.string().trim().optional(),
        unitPriceOverrideUsd: z.number().finite().min(0).optional(),
        assetBaseUrlOverride: z.string().trim().optional(),
        notes: z.string().default(''),
      },
    },
    {
      name: 'catalog_swap_sku',
      title: 'Swap an existing placed item to another real-world SKU',
      description:
        'Replace the SKU code (and optionally name, quantity, roomName, or unit price override) on an existing `catalog:sku-item` node in a single undo step.',
      runsIn: 'operation',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      input: {
        nodeId: z.string().trim().min(1),
        newSku: z.string().trim().min(3),
        name: z.string().trim().optional(),
        quantity: z.number().int().min(1).max(500).optional(),
        unitPriceOverrideUsd: z.number().finite().min(0).optional(),
        roomName: z.string().trim().optional(),
      },
    },
    {
      name: 'catalog_schedule_bom',
      title: 'Generate multi-trade real-SKU procurement BOM & CSV',
      description:
        'Aggregate all placed `catalog:sku-item` nodes across the building scene by SKU, trade, and CSI MasterFormat division with optional markup, sales tax, and RFC-4180 CSV.',
      runsIn: 'operation',
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      input: {
        markupPct: z.number().finite().min(0).max(200).default(0),
        salesTaxPct: z.number().finite().min(0).max(30).default(0),
        includeCsv: z.boolean().default(true),
      },
    },
    {
      name: 'catalog_configure_source',
      title: 'Resolve SKU GLB URLs for a target assetBaseUrl or forge bridge',
      description:
        'Validate an `assetBaseUrl` (local `/assets/skus/`, R2/S3 CDN, or live `solidcraft-glb-forge` HTTP bridge) and preview resolved `.glb` URLs for placed scene items.',
      runsIn: 'operation',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      input: {
        assetBaseUrl: z.string().trim().min(1),
        applyToExistingNodes: z.boolean().default(false),
      },
    },
    {
      name: 'catalog_list_recipes',
      title: 'List 118 parametric SolidCraft B-rep CAD templates (manufactured vs site-built)',
      description:
        'Browse or search all 118 parametric B-rep CAD families across 9 trades with their `buildMode` (`manufactured` vs `site-built`) and exact millimeter parameter schemas.',
      runsIn: 'operation',
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      input: {
        trade: TradeEnum.optional(),
        buildMode: z.enum(['manufactured', 'site-built']).optional(),
        query: z.string().trim().optional(),
        limit: z.number().int().min(1).max(118).default(30),
      },
    },
    {
      name: 'catalog_forge_custom_item',
      title: 'Create and place a site-built assembly (with raw material takeoff) or grounded real-SKU item',
      description:
        'For `site-built` assemblies (pergola, deck, stud wall, fence, railing, stairs, insulated wall, slab), validates dimensions, computes real raw building material takeoffs for the BOM, and places the 3D assembly. For `manufactured` templates, strictly requires real-world `sku`, `manufacturer`, and `retailChannel` metadata.',
      runsIn: 'operation',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      input: {
        recipeId: z.string().trim().min(2),
        name: z.string().trim().optional(),
        sku: z.string().trim().min(3).optional(),
        manufacturer: z.string().trim().min(2).optional(),
        retailChannel: z.string().trim().min(3).optional(),
        csiDivision: z.string().trim().optional(),
        unitOfMeasure: z.string().trim().optional(),
        specUrl: z.string().trim().optional(),
        params: z.record(z.string(), z.number().finite()).default({}),
        customModelUrl: z.string().trim().optional(),
        customDimensionsMm: PositiveVec3.optional(),
        levelId: z.string().trim().min(1).optional(),
        position: Vec3.optional(),
        rotation: z.number().finite().default(0),
        quantity: z.number().int().min(1).max(500).default(1),
        roomName: z.string().trim().default('Unassigned'),
        unitPriceOverrideUsd: z.number().finite().min(0).optional(),
        notes: z.string().default(''),
      },
    },
    {
      name: 'catalog_register_real_sku',
      title: 'Register and place a real-world product SKU from any brand or supply house',
      description:
        'Ground a real manufactured building product from any supplier (Ferguson Plumbing Supply, Hajoca, Graybar, CED, ABC Supply, Beacon, Marvin/Pella Pro Dealer, etc.) with real Brand, SKU/MPN, Supplier, Price, optional Spec URL, and B-rep template dimensions, and place it into the 3D scene.',
      runsIn: 'operation',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      input: {
        sku: z.string().trim().min(3),
        manufacturer: z.string().trim().min(2),
        retailChannel: z.string().trim().min(3),
        recipeId: z.string().trim().min(2),
        name: z.string().trim().min(4),
        csiDivision: z.string().trim().default('00 00 00'),
        unitOfMeasure: z.string().trim().default('ea'),
        unitPriceOverrideUsd: z.number().finite().min(0),
        specUrl: z.string().trim().optional(),
        params: z.record(z.string(), z.number().finite()).default({}),
        customModelUrl: z.string().trim().optional(),
        customDimensionsMm: PositiveVec3.optional(),
        levelId: z.string().trim().min(1).optional(),
        position: Vec3.optional(),
        rotation: z.number().finite().default(0),
        quantity: z.number().int().min(1).max(500).default(1),
        roomName: z.string().trim().default('Unassigned'),
        notes: z.string().default(''),
      },
    },
  ],
}

export default catalogAgentTools
