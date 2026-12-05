/**
 * Consolidated Multi-Trade Real-SKU Procurement BOM & Formula-Safe CSV Export.
 * Strictly framework-free pure TypeScript.
 */

import {
  type BomCostScope,
  type BomTradeId,
  type PascalBomFragment,
  createBomLine,
  applyCallerInjectedPartsToFragment,
  type CallerInjectedPart,
} from '@kruschdev/pascal-mep-kernel/bom'
import { getRecipeById, sanitizeRecipeParams } from './forge-client'
import { getSkuByCode } from './search'
import { computeSiteBuiltMaterials, getRecipeBuildMode } from './site-built-materials'
import { CATALOG_TRADES, type CatalogSceneNodeLike, type CatalogTrade } from './types'

const VALID_TRADE_SET = new Set<string>(CATALOG_TRADES)

export interface CatalogBomLine {
  readonly sku: string
  readonly manufacturer: string
  readonly series: string
  readonly name: string
  readonly trade: CatalogTrade
  readonly csiDivision: string
  readonly retailCategory: string
  readonly nominalCallout: string
  readonly unitOfMeasure: string
  readonly quantity: number
  readonly unitPriceUsd: number
  readonly extendedUsd: number
  readonly nodeIds: readonly string[]
  readonly rooms: readonly string[]
}

export interface CatalogBomOptions {
  readonly markupPct?: number
  readonly salesTaxPct?: number
}

export interface CatalogBomResult {
  readonly itemCount: number
  readonly uniqueSkuCount: number
  readonly lines: readonly CatalogBomLine[]
  readonly subtotalByTrade: Readonly<Record<string, number>>
  readonly subtotalByCsi: Readonly<Record<string, number>>
  readonly materialSubtotalUsd: number
  readonly markupPct: number
  readonly markupUsd: number
  readonly salesTaxPct: number
  readonly salesTaxUsd: number
  readonly grandTotalUsd: number
  readonly unknownNodeIds: readonly string[]
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/**
 * Neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`, `|`, tab, CR, LF,
 * including after leading whitespace) before RFC-4180 CSV quoting.
 */
function csvCell(value: string | number): string {
  const raw = String(value ?? '')
  const safe = /^[\s]*[=+\-@\t\r\n|]/.test(raw) ? `'${raw}` : raw
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

/**
 * Aggregate all placed `catalog:sku-item` nodes in a Pascal scene into a priced procurement BOM.
 */
export function buildCatalogBom(
  nodes: Readonly<Record<string, CatalogSceneNodeLike>>,
  options: CatalogBomOptions = {},
): CatalogBomResult {
  const markupPct = Number.isFinite(options.markupPct) ? Math.max(0, options.markupPct ?? 0) : 0
  const salesTaxPct = Number.isFinite(options.salesTaxPct) ? Math.max(0, options.salesTaxPct ?? 0) : 0

  const buckets = new Map<
    string,
    {
      sku: string
      manufacturer: string
      series: string
      name: string
      trade: CatalogTrade
      csiDivision: string
      retailCategory: string
      nominalCallout: string
      unitOfMeasure: string
      quantity: number
      unitPriceUsd: number
      nodeIds: string[]
      rooms: Set<string>
    }
  >()

  const unknownNodeIds: string[] = []
  let itemCount = 0

  const addBucket = (entry: {
    sku: string
    manufacturer: string
    series: string
    name: string
    trade: CatalogTrade
    csiDivision: string
    retailCategory: string
    nominalCallout: string
    unitOfMeasure: string
    quantity: number
    unitPriceUsd: number
    nodeId: string
    roomName?: string
  }) => {
    if (!Number.isFinite(entry.quantity) || entry.quantity <= 0) return
    const roundedPrice = round2(Number.isFinite(entry.unitPriceUsd) && entry.unitPriceUsd >= 0 ? entry.unitPriceUsd : 0)
    const normalizedTrade: CatalogTrade = VALID_TRADE_SET.has(entry.trade) ? entry.trade : 'structural'
    const trimmedSku = entry.sku.trim()
    const trimmedMfr = entry.manufacturer.trim()
    const trimmedUom = entry.unitOfMeasure.trim()
    const trimmedCsi = entry.csiDivision.trim()
    const key = [
      trimmedSku.toUpperCase(),
      roundedPrice.toFixed(2),
      trimmedMfr.toLowerCase(),
      trimmedUom.toLowerCase(),
      trimmedCsi.toLowerCase(),
    ].join('::')
    const existing = buckets.get(key)
    if (existing) {
      existing.quantity += entry.quantity
      if (!existing.nodeIds.includes(entry.nodeId)) existing.nodeIds.push(entry.nodeId)
      if (entry.roomName) existing.rooms.add(entry.roomName)
    } else {
      const rooms = new Set<string>()
      if (entry.roomName) rooms.add(entry.roomName)
      buckets.set(key, {
        sku: trimmedSku,
        manufacturer: trimmedMfr,
        series: entry.series,
        name: entry.name,
        trade: normalizedTrade,
        csiDivision: trimmedCsi,
        retailCategory: entry.retailCategory,
        nominalCallout: entry.nominalCallout,
        unitOfMeasure: trimmedUom,
        quantity: entry.quantity,
        unitPriceUsd: roundedPrice,
        nodeIds: [entry.nodeId],
        rooms,
      })
    }
  }

  for (const node of Object.values(nodes)) {
    if (node.type !== 'catalog:sku-item') continue
    if (typeof node.quantity === 'number' && Number.isFinite(node.quantity) && node.quantity <= 0) {
      continue
    }
    const skuCode = String(node.sku ?? '').trim()
    if (!skuCode) {
      unknownNodeIds.push(node.id)
      continue
    }
    const customRecipe = node.customRecipeId ? getRecipeById(node.customRecipeId) : undefined
    const isExplicitSiteBuilt =
      Boolean(customRecipe) &&
      (node.customBuildMode === 'site-built' || getRecipeBuildMode(customRecipe!.id) === 'site-built')
    const rec = isExplicitSiteBuilt ? undefined : getSkuByCode(skuCode)
    if (!rec && !customRecipe) {
      unknownNodeIds.push(node.id)
      continue
    }
    const qty =
      typeof node.quantity === 'number' && Number.isFinite(node.quantity) && node.quantity > 0
        ? Math.max(1, Math.round(node.quantity))
        : 1

    // Site-built assemblies automatically explode into real purchasable raw material lines
    if (isExplicitSiteBuilt && customRecipe) {
      const mergedParams = sanitizeRecipeParams(customRecipe, node.customParams)
      const takeoff = computeSiteBuiltMaterials(customRecipe.id, mergedParams, qty)
      if (takeoff.lines.length === 0) {
        unknownNodeIds.push(node.id)
        continue
      }
      itemCount += qty
      for (const mat of takeoff.lines) {
        addBucket({
          sku: mat.sku,
          manufacturer: mat.manufacturer,
          series: mat.series,
          name: mat.name,
          trade: mat.trade,
          csiDivision: mat.csiDivision,
          retailCategory: mat.retailCategory,
          nominalCallout: mat.nominalCallout,
          unitOfMeasure: mat.unitOfMeasure,
          quantity: mat.quantity,
          unitPriceUsd: mat.unitPriceUsd,
          nodeId: node.id,
          roomName: node.roomName,
        })
      }
      continue
    }

    itemCount += qty
    const baseUnitPrice = rec ? rec.estUnitPriceUsd : 0
    const unitPrice =
      typeof node.unitPriceOverrideUsd === 'number' && Number.isFinite(node.unitPriceOverrideUsd) && node.unitPriceOverrideUsd >= 0
        ? node.unitPriceOverrideUsd
        : baseUnitPrice

    const resolvedTradeRaw = rec ? rec.trade : (node.customTrade ?? customRecipe!.trade)
    const resolvedTrade: CatalogTrade = VALID_TRADE_SET.has(resolvedTradeRaw) ? resolvedTradeRaw : customRecipe?.trade ?? 'structural'

    addBucket({
      sku: rec ? rec.sku : skuCode,
      manufacturer: rec ? rec.manufacturer : (node.customManufacturer?.trim() || 'Pro Supply SKU'),
      series: rec ? rec.series : (node.customRetailChannel?.trim() || customRecipe!.id),
      name: rec ? rec.name : (node.name?.trim() || customRecipe!.defaultName),
      trade: resolvedTrade,
      csiDivision: rec ? rec.csiDivision : (node.customCsiDivision?.trim() || '00 00 00'),
      retailCategory: rec
        ? rec.retailCategory
        : `${node.customRetailChannel?.trim() || 'Supply House'} > ${customRecipe!.category}`,
      nominalCallout: rec
        ? rec.nominalCallout
        : Array.isArray(node.customDimensionsMm) &&
            node.customDimensionsMm.length === 3 &&
            node.customDimensionsMm.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)
          ? `${node.customDimensionsMm.join('×')} mm`
          : customRecipe!.id,
      unitOfMeasure: rec ? rec.unitOfMeasure : (node.customUnitOfMeasure?.trim() || 'ea'),
      quantity: qty,
      unitPriceUsd: unitPrice,
      nodeId: node.id,
      roomName: node.roomName,
    })
  }

  const roundQty = (q: number) => Math.round(q * 1000) / 1000
  const lines: CatalogBomLine[] = [...buckets.values()]
    .map((b) => {
      const qty = roundQty(b.quantity)
      return {
        sku: b.sku,
        manufacturer: b.manufacturer,
        series: b.series,
        name: b.name,
        trade: b.trade,
        csiDivision: b.csiDivision,
        retailCategory: b.retailCategory,
        nominalCallout: b.nominalCallout,
        unitOfMeasure: b.unitOfMeasure,
        quantity: qty,
        unitPriceUsd: round2(b.unitPriceUsd),
        extendedUsd: round2(qty * b.unitPriceUsd),
        nodeIds: b.nodeIds,
        rooms: [...b.rooms].sort(),
      }
    })
    .sort((a, b) => a.csiDivision.localeCompare(b.csiDivision) || a.sku.localeCompare(b.sku))

  const subtotalByTradeMap: Record<string, number> = Object.create(null)
  const subtotalByCsiMap: Record<string, number> = Object.create(null)
  let materialSubtotalUsd = 0

  for (const line of lines) {
    materialSubtotalUsd += line.extendedUsd
    subtotalByTradeMap[line.trade] = round2((subtotalByTradeMap[line.trade] ?? 0) + line.extendedUsd)
    const csiMatch = /^(\d{2})/.exec(line.csiDivision.trim())
    const csiDiv = csiMatch ? csiMatch[1]! : '00'
    subtotalByCsiMap[csiDiv] = round2((subtotalByCsiMap[csiDiv] ?? 0) + line.extendedUsd)
  }

  const subtotalByTrade: Record<string, number> = { ...subtotalByTradeMap }
  const subtotalByCsi: Record<string, number> = { ...subtotalByCsiMap }

  materialSubtotalUsd = round2(materialSubtotalUsd)
  const markupUsd = round2(materialSubtotalUsd * (markupPct / 100))
  const taxable = round2(materialSubtotalUsd + markupUsd)
  const salesTaxUsd = round2(taxable * (salesTaxPct / 100))
  const grandTotalUsd = round2(taxable + salesTaxUsd)
  const uniqueSkuCount = new Set(lines.map((l) => l.sku.toUpperCase())).size

  return {
    itemCount: roundQty(itemCount),
    uniqueSkuCount,
    lines,
    subtotalByTrade,
    subtotalByCsi,
    materialSubtotalUsd,
    markupPct,
    markupUsd,
    salesTaxPct,
    salesTaxUsd,
    grandTotalUsd,
    unknownNodeIds,
  }
}

/**
 * Format a `CatalogBomResult` into a formula-injection-safe RFC-4180 CSV spreadsheet.
 */
export function formatCatalogBomCsv(bom: CatalogBomResult): string {
  const rows: string[] = [
    [
      'SKU',
      'Manufacturer',
      'Series',
      'Description',
      'Trade',
      'CSI Division',
      'Department',
      'Nominal Callout',
      'Qty',
      'UoM',
      'Unit USD',
      'Extended USD',
      'Rooms',
    ].join(','),
  ]

  for (const line of bom.lines) {
    rows.push(
      [
        csvCell(line.sku),
        csvCell(line.manufacturer),
        csvCell(line.series),
        csvCell(line.name),
        csvCell(line.trade),
        csvCell(line.csiDivision),
        csvCell(line.retailCategory),
        csvCell(line.nominalCallout),
        csvCell(line.quantity),
        csvCell(line.unitOfMeasure),
        csvCell(line.unitPriceUsd.toFixed(2)),
        csvCell(line.extendedUsd.toFixed(2)),
        csvCell(line.rooms.join('; ')),
      ].join(','),
    )
  }

  rows.push(
    ['', '', '', csvCell('Material Subtotal'), '', '', '', '', csvCell(bom.itemCount), '', '', csvCell(bom.materialSubtotalUsd.toFixed(2)), ''].join(','),
  )
  if (bom.markupPct > 0) {
    rows.push(
      ['', '', '', csvCell(`Markup (${bom.markupPct}%)`), '', '', '', '', '', '', '', csvCell(bom.markupUsd.toFixed(2)), ''].join(','),
    )
  }
  if (bom.salesTaxPct > 0) {
    rows.push(
      ['', '', '', csvCell(`Sales Tax (${bom.salesTaxPct}%)`), '', '', '', '', '', '', '', csvCell(bom.salesTaxUsd.toFixed(2)), ''].join(','),
    )
  }
  rows.push(
    ['', '', '', csvCell('Grand Total'), '', '', '', '', '', '', '', csvCell(bom.grandTotalUsd.toFixed(2)), ''].join(','),
  )

  return `${rows.join('\n')}\n`
}

function inferCatalogDedupeKey(line: CatalogBomLine): string | undefined {
  const csi = line.csiDivision.replace(/\s+/g, '')
  const accessoryCategoryRe =
    /\b(?:faucets?|strainers?|grids?|disposals?|holders?|seats?|brushes|supply\s*lines?|wax\s*rings?|flanges?|accessories)\b/i
  if (accessoryCategoryRe.test(line.retailCategory)) {
    return undefined
  }
  const primaryText = `${line.name} ${line.nominalCallout}`
    .toLowerCase()
    .replace(/\bintegral\s+(?:tile\s+)?flange\b/g, '')
    .replace(/(?:\bw\/(?=\s|$)|\b(?:with|without|w\/o|less|includes?|including|pre-?drilled\s+for)\b).*$/g, '')
  if (/\b(?:faucet|strainer|grid|disposal|paper|tissue|holder|seat|brush|supply\s*line|wax\s*ring|flange)\b/.test(primaryText)) {
    return undefined
  }
  if (
    !/\b(?:bidet|urinal)\b/.test(primaryText) &&
    (csi.startsWith('224113') ||
      ((line.trade === 'plumbing' || line.trade === 'fixtures') && /\b(?:toilet|water\s*closet)\b/.test(primaryText)))
  ) {
    return 'fixture:water-closet'
  }
  if ((csi.startsWith('224116') || csi.startsWith('123530')) && /\b(?:vanity|lavatory|bathroom\s*sink)\b/.test(primaryText)) {
    return 'fixture:lavatory'
  }
  if ((csi.startsWith('224116') || line.trade === 'plumbing' || line.trade === 'fixtures') && /\bkitchen\s*sink\b/.test(primaryText)) {
    return 'fixture:kitchen-sink'
  }
  if (/\b(?:bathtub|soaking\s*tub|alcove\s*tub)\b/.test(primaryText)) return 'fixture:bathtub'
  if (/\b(?:shower\s*enclosure|walk-?in\s*shower|shower\s*base)\b/.test(primaryText)) return 'fixture:shower'
  if (
    (csi.startsWith('262719') || /\b(?:evse|ev\s*charger|wallbox)\b/.test(primaryText)) &&
    !/\b(?:receptacle|outlet|14-50r|6-50r)\b/.test(primaryText)
  ) {
    return 'device:evse'
  }
  return undefined
}

function mapCatalogTradeToBomTrade(trade: CatalogTrade): BomTradeId {
  if (trade === 'lighting') return 'electrical'
  return trade
}

/**
 * Convert a `CatalogBomResult` into a canonical `@kruschdev/pascal-mep-kernel/bom` fragment (`pascal-bom/1.x`).
 */
export function toCatalogPascalBom(bom: CatalogBomResult): PascalBomFragment {
  const lines = bom.lines.map((line) => {
    const isSiteBuiltRaw = /^SB-/i.test(line.sku) || line.series.toLowerCase().includes('site-built')
    const costScope: BomCostScope = isSiteBuiltRaw ? 'site-built' : 'finish-sku'
    const dedupeKey = costScope === 'finish-sku' ? inferCatalogDedupeKey(line) : undefined
    return createBomLine({
      sourcePlugin: 'pascal-plugin-catalog',
      trade: mapCatalogTradeToBomTrade(line.trade),
      category: line.retailCategory || line.trade,
      retailCategory: line.retailCategory,
      costScope,
      sku: line.sku,
      name: line.name,
      manufacturer: line.manufacturer,
      series: line.series,
      nominalCallout: line.nominalCallout,
      csiMasterFormat: line.csiDivision,
      quantity: line.quantity,
      unit: line.unitOfMeasure,
      unitMaterialUsd: line.unitPriceUsd,
      extendedMaterialUsd: line.extendedUsd,
      nodeIds: line.nodeIds,
      rooms: line.rooms,
      ...(dedupeKey ? { dedupeKey } : {}),
    })
  })

  const diagnostics =
    bom.unknownNodeIds.length > 0
      ? [
          {
            severity: 'warning' as const,
            code: 'UNKNOWN_SKU_NODE' as const,
            plugin: 'pascal-plugin-catalog' as const,
            message: `${bom.unknownNodeIds.length} catalog:sku-item node(s) had unknown SKU or recipe.`,
            nodeIds: bom.unknownNodeIds,
          },
        ]
      : []

  return {
    plugin: 'pascal-plugin-catalog',
    pluginVersion: '0.2.0',
    laborIncluded: false,
    lines,
    diagnostics,
  }
}

/**
 * Compile placed `catalog:sku-item` nodes directly into a canonical `PascalBomFragment`.
 * Pass markup/tax options to `mergePascalBoms()` when assembling the unified BOM.
 */
export interface PascalBomBuildOptions {
  readonly injectedParts?: readonly CallerInjectedPart[]
}

export function buildCatalogPascalBom(
  nodes: Readonly<Record<string, CatalogSceneNodeLike>>,
  bomOptions: PascalBomBuildOptions = {},
): PascalBomFragment {
  const fragment = toCatalogPascalBom(buildCatalogBom(nodes))
  return Array.isArray(bomOptions.injectedParts) && bomOptions.injectedParts.length > 0
    ? applyCallerInjectedPartsToFragment(fragment, bomOptions.injectedParts)
    : fragment
}
