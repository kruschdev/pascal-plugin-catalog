/**
 * Deterministic Parametric Material Takeoff Engine for Site-Built Assemblies.
 *
 * Enforces the grounding rule:
 * - Manufactured products (85 recipes) MUST trace to a real Brand + SKU/MPN + Supply House.
 * - Site-built assemblies (16 recipes) are built on site from raw building materials and
 *   automatically explode into real purchasable lumber, concrete, sheathing, insulation,
 *   drywall, stone, structural steel, Simpson hardware, and fastener SKUs in the BOM.
 *
 * Strictly framework-free pure TypeScript (zero React, Three.js, or `@pascal-app/*`).
 */

import type { CatalogTrade } from './types'

export type RecipeBuildMode = 'manufactured' | 'site-built'

export const SITE_BUILT_RECIPE_IDS = new Set<string>([
  'outdoor-cedar-pergola',
  'outdoor-composite-deck',
  'outdoor-deck-railing',
  'outdoor-privacy-fence',
  'lumber-stud-wall-bay',
  'lumber-lvl-beam-truss',
  'millwork-stair-flight',
  'surfaces-wall-cutaway',
  'surfaces-drywall-finish-stack',
  'surfaces-insulation-batt-bay',
  'surfaces-insulation-continuous-xps',
  'surfaces-insulation-spray-foam-bay',
  'surfaces-insulation-attic-stack',
  'surfaces-counter-slab',
  'surfaces-marble-waterfall-island',
  'structural-w-beam-splice',
])

export function getRecipeBuildMode(recipeId: string): RecipeBuildMode {
  return SITE_BUILT_RECIPE_IDS.has(String(recipeId || '').trim().toLowerCase())
    ? 'site-built'
    : 'manufactured'
}

export interface SiteBuiltMaterialLine {
  readonly sku: string
  readonly manufacturer: string
  readonly series: string
  readonly name: string
  readonly trade: CatalogTrade
  readonly csiDivision: string
  readonly retailCategory: string
  readonly retailChannel: string
  readonly nominalCallout: string
  readonly unitOfMeasure: string
  readonly quantity: number
  readonly unitPriceUsd: number
  readonly extendedUsd: number
}

export interface SiteBuiltMaterialTakeoff {
  readonly recipeId: string
  readonly assemblyQty: number
  readonly lines: readonly SiteBuiltMaterialLine[]
  readonly totalMaterialUsd: number
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function mmToFt(mm: number): number {
  return mm / 304.8
}

function mmToIn(mm: number): number {
  return mm / 25.4
}

function makeLine(
  spec: Omit<SiteBuiltMaterialLine, 'extendedUsd'>,
): SiteBuiltMaterialLine {
  const qty = Math.max(1, Math.ceil(spec.quantity))
  return {
    ...spec,
    quantity: qty,
    extendedUsd: round2(qty * spec.unitPriceUsd),
  }
}

/**
 * Explode a site-built parametric assembly into real purchasable raw material lines.
 */
export function computeSiteBuiltMaterials(
  recipeId: string,
  params: Readonly<Record<string, number>> = {},
  assemblyQty = 1,
): SiteBuiltMaterialTakeoff {
  const mult = Number.isFinite(assemblyQty) && assemblyQty > 0 ? Math.round(assemblyQty) : 1
  const p = (k: string, fallback: number) =>
    Object.hasOwn(params, k) && typeof params[k] === 'number' && Number.isFinite(params[k]) && params[k] > 0
      ? params[k]
      : fallback

  const lines: SiteBuiltMaterialLine[] = []
  const id = String(recipeId || '').trim().toLowerCase()

  if (!SITE_BUILT_RECIPE_IDS.has(id)) {
    return { recipeId: id, assemblyQty: mult, lines: [], totalMaterialUsd: 0 }
  }

  if (id === 'outdoor-cedar-pergola') {
    const wFt = mmToFt(p('perg_w', 3658))
    const dFt = mmToFt(p('perg_d', 3048))
    const hFt = mmToFt(p('perg_h', 2591))
    const rafters = Math.max(4, Math.round(p('rafters', 8)))
    const purlins = Math.max(6, Math.ceil(dFt * 1.25))
    const postLen = hFt > 8.5 ? 10 : 8
    const beamLen = wFt > 12 ? 16 : 12
    const rafterLen = dFt > 14 ? 16 : dFt > 12 ? 14 : dFt > 10 ? 12 : 10
    const rafterPrice = rafterLen === 16 ? 56 : rafterLen === 14 ? 48 : rafterLen === 12 ? 41 : 34

    lines.push(
      makeLine({
        sku: `WRC-6X6-${postLen}`,
        manufacturer: 'Western Red Cedar Mill',
        series: 'Select Structural Cedar',
        name: `6" × 6" × ${postLen}' Western Red Cedar Structural Post`,
        trade: 'outdoor',
        csiDivision: '06 13 00',
        retailCategory: 'Lumber & Composites > Cedar Timbers',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: `6x6x${postLen}'`,
        unitOfMeasure: 'ea',
        quantity: 4 * mult,
        unitPriceUsd: postLen === 10 ? 68 : 54,
      }),
      makeLine({
        sku: `WRC-2X10-${beamLen}`,
        manufacturer: 'Western Red Cedar Mill',
        series: 'Select Structural Cedar',
        name: `2" × 10" × ${beamLen}' Western Red Cedar Carrier Beam`,
        trade: 'outdoor',
        csiDivision: '06 13 00',
        retailCategory: 'Lumber & Composites > Cedar Beams',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: `2x10x${beamLen}'`,
        unitOfMeasure: 'ea',
        quantity: 4 * mult,
        unitPriceUsd: beamLen === 16 ? 72 : 54,
      }),
      makeLine({
        sku: `WRC-2X8-${rafterLen}`,
        manufacturer: 'Western Red Cedar Mill',
        series: 'Select Structural Cedar',
        name: `2" × 8" × ${rafterLen}' Western Red Cedar Shade Rafter`,
        trade: 'outdoor',
        csiDivision: '06 13 00',
        retailCategory: 'Lumber & Composites > Cedar Framing',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: `2x8x${rafterLen}'`,
        unitOfMeasure: 'ea',
        quantity: rafters * mult,
        unitPriceUsd: rafterPrice,
      }),
      makeLine({
        sku: `WRC-2X2-${beamLen}`,
        manufacturer: 'Western Red Cedar Mill',
        series: 'Select Structural Cedar',
        name: `2" × 2" × ${beamLen}' Western Red Cedar Shade Purlin`,
        trade: 'outdoor',
        csiDivision: '06 13 00',
        retailCategory: 'Lumber & Composites > Cedar Furring',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: `2x2x${beamLen}'`,
        unitOfMeasure: 'ea',
        quantity: purlins * mult,
        unitPriceUsd: beamLen === 16 ? 14 : 11,
      }),
      makeLine({
        sku: 'SST-ABA66Z',
        manufacturer: 'Simpson Strong-Tie',
        series: 'ZMAX Post Bases',
        name: 'Simpson Strong-Tie ABA66Z 6x6 Adjustable ZMAX Post Base',
        trade: 'structural',
        csiDivision: '06 05 23',
        retailCategory: 'Hardware > Structural Connectors',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: 'ABA66Z',
        unitOfMeasure: 'ea',
        quantity: 4 * mult,
        unitPriceUsd: 32,
      }),
      makeLine({
        sku: 'SST-H25A',
        manufacturer: 'Simpson Strong-Tie',
        series: 'Hurricane Ties',
        name: 'Simpson Strong-Tie H2.5A 18-Ga Galvanized Hurricane Tie',
        trade: 'structural',
        csiDivision: '06 05 23',
        retailCategory: 'Hardware > Structural Connectors',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: 'H2.5A',
        unitOfMeasure: 'ea',
        quantity: rafters * 2 * mult,
        unitPriceUsd: 1.45,
      }),
      makeLine({
        sku: 'GRK-R4-10318',
        manufacturer: 'GRK Fasteners',
        series: 'R4 Multi-Purpose',
        name: 'GRK R4 #10 × 3-1/8" Exterior Structural Screws (100-Pack)',
        trade: 'structural',
        csiDivision: '06 05 23',
        retailCategory: 'Hardware > Structural Fasteners',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: '#10 x 3-1/8"',
        unitOfMeasure: 'box',
        quantity: mult,
        unitPriceUsd: 28,
      }),
    )
  } else if (id === 'outdoor-composite-deck') {
    const wFt = mmToFt(p('bay_w', 2438))
    const dFt = mmToFt(p('bay_d', 1219))
    const joistH = p('joist_h', 184)
    const joistNominal = joistH <= 155 ? '2X6' : joistH <= 210 ? '2X8' : '2X10'
    const joistLabel = joistNominal.toLowerCase()
    const joistLen = dFt > 10 ? 12 : 10
    const joistPrice = joistNominal === '2X6' ? 12.5 : joistNominal === '2X8' ? 16.5 : 22.5
    const hangerModel = joistNominal === '2X6' ? 'LUS26Z' : joistNominal === '2X8' ? 'LUS28Z' : 'LUS210Z'
    const hangerPrice = joistNominal === '2X6' ? 2.45 : joistNominal === '2X8' ? 3.1 : 3.85
    const boards = Math.max(4, Math.round(p('boards', 8)))
    const joists = Math.max(3, Math.ceil(wFt / 1.333) + 1)
    lines.push(
      makeLine({
        sku: 'TRX-ENH-12',
        manufacturer: 'Trex',
        series: 'Enhance Basics',
        name: 'Trex Enhance 1" × 6" × 12\' Grooved Composite Deck Board',
        trade: 'outdoor',
        csiDivision: '06 53 00',
        retailCategory: 'Lumber & Composites > Decking',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: '1x6x12\'',
        unitOfMeasure: 'ea',
        quantity: Math.max(1, Math.ceil((boards * wFt * mult) / 12)),
        unitPriceUsd: 34,
      }),
      makeLine({
        sku: `PT-${joistNominal}-${joistLen}`,
        manufacturer: 'WeatherShield',
        series: 'Ground Contact PT',
        name: `${joistNominal.replace('X', '" × ')}" × ${joistLen}' Pressure-Treated Pine Deck Joist / Rim`,
        trade: 'outdoor',
        csiDivision: '06 11 00',
        retailCategory: 'Lumber & Composites > Pressure Treated',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: `${joistLabel}x${joistLen}'`,
        unitOfMeasure: 'ea',
        quantity: joists * mult + Math.max(2, Math.ceil((wFt * 2 * mult) / joistLen)),
        unitPriceUsd: joistLen === 12 ? round2(joistPrice * 1.2) : joistPrice,
      }),
      makeLine({
        sku: `SST-${hangerModel}`,
        manufacturer: 'Simpson Strong-Tie',
        series: 'ZMAX Joist Hangers',
        name: `Simpson Strong-Tie ${hangerModel} ${joistLabel} Double-Shear Joist Hanger`,
        trade: 'structural',
        csiDivision: '06 05 23',
        retailCategory: 'Hardware > Structural Connectors',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: hangerModel,
        unitOfMeasure: 'ea',
        quantity: joists * 2 * mult,
        unitPriceUsd: hangerPrice,
      }),
      makeLine({
        sku: 'TRX-HIDEAWAY-90',
        manufacturer: 'Trex',
        series: 'Hideaway',
        name: 'Trex Hideaway Hidden Deck Fastener Clips (50 sq ft Box)',
        trade: 'outdoor',
        csiDivision: '06 53 00',
        retailCategory: 'Lumber & Composites > Deck Fasteners',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: '50 sq ft box',
        unitOfMeasure: 'box',
        quantity: Math.max(1, Math.ceil((wFt * dFt * mult) / 50)),
        unitPriceUsd: 42,
      }),
    )
  } else if (id === 'outdoor-deck-railing') {
    const wFt = mmToFt(p('rail_w', 1829))
    const hIn = mmToIn(p('rail_h', 914))
    const balusters = Math.max(6, Math.round(p('balusters', 14)))
    const is8FtKit = wFt > 6.0
    const kitLenFt = is8FtKit ? 8 : 6
    const kitQty = Math.max(1, Math.ceil(wFt / kitLenFt))
    const balusterIn = hIn > 38 ? 38 : 32
    lines.push(
      makeLine({
        sku: 'PT-4X4-8',
        manufacturer: 'WeatherShield',
        series: 'Ground Contact PT',
        name: '4" × 4" × 8\' Pressure-Treated Railing Post',
        trade: 'outdoor',
        csiDivision: '06 11 00',
        retailCategory: 'Lumber & Composites > Deck Posts',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: '4x4x8\'',
        unitOfMeasure: 'ea',
        quantity: (kitQty + 1) * mult,
        unitPriceUsd: 14.5,
      }),
      makeLine({
        sku: `VER-RAIL-KIT-${kitLenFt}`,
        manufacturer: 'Veranda',
        series: 'Composite Railing',
        name: `${kitLenFt}' Composite Top & Bottom Railing Beam Kit w/ Brackets`,
        trade: 'outdoor',
        csiDivision: '05 73 00',
        retailCategory: 'Lumber & Composites > Deck Railing',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: `${kitLenFt}' Rail Kit`,
        unitOfMeasure: 'kit',
        quantity: kitQty * mult,
        unitPriceUsd: is8FtKit ? 86 : 68,
      }),
      makeLine({
        sku: `DKR-BAL-${balusterIn}-10PK`,
        manufacturer: 'Deckorators',
        series: 'Classic Aluminum',
        name: `${balusterIn}" Matte Black Round Aluminum Deck Balusters (10-Pack)`,
        trade: 'outdoor',
        csiDivision: '05 73 00',
        retailCategory: 'Lumber & Composites > Balusters',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: `${balusterIn}" 10-pk`,
        unitOfMeasure: 'pack',
        quantity: Math.max(1, Math.ceil((balusters * mult) / 10)),
        unitPriceUsd: balusterIn === 38 ? 31 : 26,
      }),
    )
  } else if (id === 'outdoor-privacy-fence') {
    const wFt = mmToFt(p('panel_w', 2438))
    const wIn = mmToIn(p('panel_w', 2438))
    const hFt = mmToFt(p('panel_h', 1829))
    const picketLenFt = hFt > 6.1 ? 8 : 6
    const postLenFt = hFt > 6.1 ? 10 : 8
    const railLenFt = wFt > 8.05 ? 10 : 8
    const minPrivacyPickets = Math.ceil(wIn / 5.5)
    const pickets = Math.max(8, Math.round(p('pickets', 16)), minPrivacyPickets)
    const railsPerPanel = hFt > 6.5 ? 4 : 3
    lines.push(
      makeLine({
        sku: `PT-4X4-${postLenFt}`,
        manufacturer: 'WeatherShield',
        series: 'Ground Contact PT',
        name: `4" × 4" × ${postLenFt}' Ground-Contact Pressure-Treated Fence Post`,
        trade: 'outdoor',
        csiDivision: '32 31 29',
        retailCategory: 'Lumber & Composites > Fencing',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: `4x4x${postLenFt}'`,
        unitOfMeasure: 'ea',
        quantity: 2 * mult,
        unitPriceUsd: postLenFt === 10 ? 19.5 : 14.5,
      }),
      makeLine({
        sku: `WRC-2X4-${railLenFt}`,
        manufacturer: 'Western Red Cedar Mill',
        series: 'Cedar Fence Framing',
        name: `2" × 4" × ${railLenFt}' Cedar Fence Backer Rail`,
        trade: 'outdoor',
        csiDivision: '32 31 29',
        retailCategory: 'Lumber & Composites > Fencing',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: `2x4x${railLenFt}'`,
        unitOfMeasure: 'ea',
        quantity: railsPerPanel * mult,
        unitPriceUsd: railLenFt === 10 ? 12.25 : 9.5,
      }),
      makeLine({
        sku: `WRC-PKT-1X6-${picketLenFt}`,
        manufacturer: 'Outdoor Essentials',
        series: 'Western Red Cedar',
        name: `5/8" × 5-1/2" × ${picketLenFt}' Western Red Cedar Dog-Ear Fence Picket`,
        trade: 'outdoor',
        csiDivision: '32 31 29',
        retailCategory: 'Lumber & Composites > Fencing',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: `1x6x${picketLenFt}'`,
        unitOfMeasure: 'ea',
        quantity: pickets * mult,
        unitPriceUsd: picketLenFt === 8 ? 5.95 : 4.25,
      }),
      makeLine({
        sku: 'QKR-FAST-50',
        manufacturer: 'Quikrete',
        series: 'Fast-Setting',
        name: 'Quikrete 50 lb Fast-Setting Concrete Post Mix',
        trade: 'outdoor',
        csiDivision: '03 30 00',
        retailCategory: 'Building Materials > Concrete',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: '50 lb bag',
        unitOfMeasure: 'bag',
        quantity: (postLenFt === 10 ? 6 : 4) * mult,
        unitPriceUsd: 7.25,
      }),
    )
  } else if (id === 'lumber-stud-wall-bay') {
    const wFt = mmToFt(p('wall_w', 2438))
    const hFt = mmToFt(p('wall_h', 2438))
    const studD = p('stud_d', 89)
    const studs = Math.max(3, Math.round(p('studs', 6)))
    const studNominal = studD < 115 ? '2X4' : studD < 165 ? '2X6' : '2X8'
    const studLenFt = hFt <= 8.05 ? 8 : hFt <= 9.05 ? 9 : hFt <= 10.05 ? 10 : 12
    const baseStudPrice = studNominal === '2X4' ? 4.25 : studNominal === '2X6' ? 7.85 : 11.4
    const lenFactor = studLenFt / 8
    const platesPooled = Math.max(1, Math.ceil((wFt * 3 * mult) / studLenFt))
    lines.push(
      makeLine({
        sku: `KD-SPF-${studNominal}-${studLenFt}`,
        manufacturer: 'Weyerhaeuser',
        series: 'Kiln-Dried SPF #2',
        name: `${studNominal.replace('X', '" × ')}" × ${studLenFt}' Kiln-Dried SPF Framing Stud / Plate`,
        trade: 'outdoor',
        csiDivision: '06 11 00',
        retailCategory: 'Lumber & Composites > Dimensional Lumber',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: `${studNominal.toLowerCase()}x${studLenFt}'`,
        unitOfMeasure: 'ea',
        quantity: studs * mult + platesPooled,
        unitPriceUsd: round2(baseStudPrice * lenFactor),
      }),
      makeLine({
        sku: 'PAS-16D-5LB',
        manufacturer: 'Paslode',
        series: 'Framing Nails',
        name: '16d 3-1/4" Vinyl-Coated Framing Nails (5 lb Box)',
        trade: 'structural',
        csiDivision: '06 05 23',
        retailCategory: 'Hardware > Framing Fasteners',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: '16d 5 lb',
        unitOfMeasure: 'box',
        quantity: mult,
        unitPriceUsd: 16,
      }),
    )
  } else if (id === 'lumber-lvl-beam-truss') {
    const lenFt = Math.max(4, Math.ceil(mmToFt(p('beam_len', 3048))))
    const hIn = Math.round(mmToIn(p('beam_h', 302)))
    const plies = Math.max(1, Math.round(p('plies', 2)))
    lines.push(
      makeLine({
        sku: `WEY-LVL-175X${hIn}`,
        manufacturer: 'Weyerhaeuser',
        series: 'Microllam 2.0E LVL',
        name: `1-3/4" × ${hIn}" Microllam 2.0E LVL Engineered Beam`,
        trade: 'structural',
        csiDivision: '06 17 13',
        retailCategory: 'Lumber & Composites > Engineered LVL',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: `1.75x${hIn}" LVL`,
        unitOfMeasure: 'lf',
        quantity: lenFt * plies * mult,
        unitPriceUsd: hIn >= 14 ? 14.5 : 10.75,
      }),
      makeLine({
        sku: 'SST-SDWS-312-50',
        manufacturer: 'Simpson Strong-Tie',
        series: 'SDWS Timber',
        name: 'Simpson SDWS 0.220" × 3-1/2" Structural Ply-Assembly Screws (50-Pack)',
        trade: 'structural',
        csiDivision: '06 05 23',
        retailCategory: 'Hardware > Structural Fasteners',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: '50-pk',
        unitOfMeasure: 'box',
        quantity: mult,
        unitPriceUsd: 34,
      }),
    )
  } else if (id === 'millwork-stair-flight') {
    const stairWIn = mmToIn(p('stair_w', 1067))
    const risers = Math.max(3, Math.round(p('risers', 12)))
    const riseMm = p('rise_mm', 180)
    const runMm = p('run_mm', 270)
    const treads = Math.max(2, risers - 1)
    const stringerCount = Math.max(3, Math.ceil(stairWIn / 16) + 1)
    const totalDiagFt = mmToFt(Math.hypot(risers * riseMm, treads * runMm))
    const stringerLenFt = totalDiagFt > 15.5 ? 20 : 16
    const treadLenIn = stairWIn <= 42 ? 42 : stairWIn <= 48 ? 48 : 60
    const treadPrice = treadLenIn === 42 ? 44 : treadLenIn === 48 ? 52 : 68
    const riserPrice = treadLenIn === 42 ? 16 : treadLenIn === 48 ? 19 : 24
    const balusterCount = treads * 2
    lines.push(
      makeLine({
        sku: `SYP-2X12-${stringerLenFt}`,
        manufacturer: 'Weyerhaeuser',
        series: '#1 Southern Yellow Pine',
        name: `2" × 12" × ${stringerLenFt}' #1 SYP Stair Stringer Lumber`,
        trade: 'fixtures',
        csiDivision: '06 43 00',
        retailCategory: 'Millwork > Stair Parts',
        retailChannel: 'Pro Lumber Yard / Supply House',
        nominalCallout: `2x12x${stringerLenFt}'`,
        unitOfMeasure: 'ea',
        quantity: stringerCount * mult,
        unitPriceUsd: stringerLenFt === 20 ? 49 : 38,
      }),
      makeLine({
        sku: `LJS-TREAD-OAK-${treadLenIn}`,
        manufacturer: 'L.J. Smith Stair Systems',
        series: 'Solid Red Oak',
        name: `1-1/16" × 11-1/2" × ${treadLenIn}" Bullnose Solid Red Oak Stair Tread`,
        trade: 'fixtures',
        csiDivision: '06 43 00',
        retailCategory: 'Millwork > Stair Treads',
        retailChannel: 'Millwork Supply House',
        nominalCallout: `${treadLenIn}" Oak Tread`,
        unitOfMeasure: 'ea',
        quantity: treads * mult,
        unitPriceUsd: treadPrice,
      }),
      makeLine({
        sku: `LJS-RISER-PRM-${treadLenIn}`,
        manufacturer: 'L.J. Smith Stair Systems',
        series: 'Primed Poplar',
        name: `3/4" × 7-1/2" × ${treadLenIn}" Primed Stair Riser Board`,
        trade: 'fixtures',
        csiDivision: '06 43 00',
        retailCategory: 'Millwork > Stair Risers',
        retailChannel: 'Millwork Supply House',
        nominalCallout: `${treadLenIn}" Riser`,
        unitOfMeasure: 'ea',
        quantity: risers * mult,
        unitPriceUsd: riserPrice,
      }),
      makeLine({
        sku: 'LJS-IRON-BAL-44',
        manufacturer: 'L.J. Smith Stair Systems',
        series: 'Wrought Iron Balusters',
        name: '1/2" × 44" Satin Black Hollow Iron Stair Baluster',
        trade: 'fixtures',
        csiDivision: '05 73 00',
        retailCategory: 'Millwork > Stair Balusters',
        retailChannel: 'Millwork Supply House',
        nominalCallout: '44" Iron Baluster',
        unitOfMeasure: 'ea',
        quantity: balusterCount * mult,
        unitPriceUsd: 6.5,
      }),
      makeLine({
        sku: 'LJS-RAIL-OAK-6010',
        manufacturer: 'L.J. Smith Stair Systems',
        series: '6010 Red Oak Handrail',
        name: '6010 Solid Red Oak Stair Handrail Profile (per LF)',
        trade: 'fixtures',
        csiDivision: '06 43 00',
        retailCategory: 'Millwork > Stair Handrails',
        retailChannel: 'Millwork Supply House',
        nominalCallout: '6010 Oak Rail',
        unitOfMeasure: 'lf',
        quantity: Math.max(8, Math.ceil(totalDiagFt + 1)) * mult,
        unitPriceUsd: 11.5,
      }),
    )
  } else if (id === 'surfaces-counter-slab' || id === 'surfaces-marble-waterfall-island') {
    const wFt = mmToFt(p('slab_w', 900))
    const dFt = mmToFt(p('slab_d', 650))
    const slabTMm = p('slab_t', 30)
    const thickCm = slabTMm <= 24 ? 2 : 3
    const hFt = id === 'surfaces-marble-waterfall-island' ? mmToFt(p('island_h', 914)) : 0
    const splashFt = id === 'surfaces-counter-slab' ? mmToFt(p('splash_h', 100)) : 0
    const apronFt = id === 'surfaces-counter-slab' ? mmToFt(p('apron_h', 50)) : 0
    const rawArea =
      id === 'surfaces-marble-waterfall-island'
        ? wFt * dFt + 2 * dFt * hFt
        : wFt * dFt + wFt * (splashFt + apronFt)
    const areaSqFt = Math.max(4, Math.ceil(rawArea * 1.12))
    const basePrice = id === 'surfaces-marble-waterfall-island' ? 92 : 68
    const unitPriceUsd = thickCm === 2 ? round2(basePrice * 0.85) : basePrice
    lines.push(
      makeLine({
        sku: id === 'surfaces-marble-waterfall-island' ? `MSI-CALACATTA-${thickCm}CM` : `MSI-GRANITE-${thickCm}CM`,
        manufacturer: 'MSI Surfaces',
        series: id === 'surfaces-marble-waterfall-island' ? 'Q Quartz Calacatta' : `Natural Granite ${thickCm}cm`,
        name:
          id === 'surfaces-marble-waterfall-island'
            ? `${thickCm}cm Calacatta Quartz Slab Material (Fabricated Waterfall Allowance)`
            : `${thickCm}cm Polished Natural Granite Slab Material (incl. Backsplash, Apron & 12% waste)`,
        trade: 'surfaces',
        csiDivision: '12 36 61',
        retailCategory: 'Kitchen & Bath > Countertop Slabs',
        retailChannel: 'Stone Fabricator / Slab Yard',
        nominalCallout: `${thickCm}cm Slab sq ft`,
        unitOfMeasure: 'sqft',
        quantity: areaSqFt * mult,
        unitPriceUsd,
      }),
      makeLine({
        sku: 'AKM-EPOXY-MITER',
        manufacturer: 'Akemi',
        series: 'Platinum Stone Adhesive',
        name: 'Akemi Stone Seam & Miter Epoxy Cartridge Kit',
        trade: 'surfaces',
        csiDivision: '12 36 61',
        retailCategory: 'Kitchen & Bath > Stone Adhesives',
        retailChannel: 'Stone Fabricator / Slab Yard',
        nominalCallout: '250 ml kit',
        unitOfMeasure: 'kit',
        quantity: mult,
        unitPriceUsd: 36,
      }),
    )
  } else if (id === 'structural-w-beam-splice') {
    const lenFt = Math.max(2, Math.ceil(mmToFt(p('beam_len', 1200))))
    const beamH = p('beam_h', 207)
    const section =
      beamH < 180
        ? { code: 'W6X15', label: 'W6×15', lbFt: 15, price: 24 }
        : beamH < 235
          ? { code: 'W8X24', label: 'W8×24', lbFt: 24, price: 38 }
          : beamH < 285
            ? { code: 'W10X33', label: 'W10×33', lbFt: 33, price: 52 }
            : beamH < 330
              ? { code: 'W12X40', label: 'W12×40', lbFt: 40, price: 64 }
              : { code: 'W14X48', label: 'W14×48', lbFt: 48, price: 78 }
    lines.push(
      makeLine({
        sku: `AISC-${section.code}-A992`,
        manufacturer: 'Nucor Steel',
        series: 'ASTM A992 Structural',
        name: `${section.label} ASTM A992 Wide-Flange Structural Steel Beam (${section.lbFt} lb/ft)`,
        trade: 'structural',
        csiDivision: '05 12 00',
        retailCategory: 'Structural Steel > Wide-Flange Beams',
        retailChannel: 'Steel Service Center',
        nominalCallout: `${section.code} A992`,
        unitOfMeasure: 'lf',
        quantity: lenFt * mult,
        unitPriceUsd: section.price,
      }),
      makeLine({
        sku: 'A36-SPLICE-PLT-PR',
        manufacturer: 'Nucor Steel',
        series: 'ASTM A36 Plate',
        name: '3/8" ASTM A36 Drilled Web Splice Plate Pair (Pre-Punched)',
        trade: 'structural',
        csiDivision: '05 12 00',
        retailCategory: 'Structural Steel > Splice Plates',
        retailChannel: 'Steel Service Center',
        nominalCallout: '3/8" A36 Pair',
        unitOfMeasure: 'pair',
        quantity: mult,
        unitPriceUsd: 46,
      }),
      makeLine({
        sku: 'A325-34X25-KIT',
        manufacturer: 'Portland Bolt',
        series: 'ASTM F3125 A325',
        name: '3/4" × 2-1/2" A325 High-Strength Splice Bolts, Heavy Hex Nuts & F436 Washers (16-Pack)',
        trade: 'structural',
        csiDivision: '05 12 00',
        retailCategory: 'Structural Steel > Splice Fasteners',
        retailChannel: 'Steel Service Center',
        nominalCallout: '3/4" A325+F436 16-pk',
        unitOfMeasure: 'kit',
        quantity: mult,
        unitPriceUsd: 58,
      }),
    )
  } else {
    // Wall / Drywall / Insulation envelope assemblies (computed by area sq ft)
    const wFt = mmToFt(p('panel_w', p('module_w', 600)))
    const hFt = mmToFt(p('panel_h', p('module_d', 600)))
    const areaSqFt = Math.max(4, Math.ceil(wFt * hFt * 1.1))
    const studD = p('stud_d', 140)
    const is2x6Batt = studD >= 120
    if (id === 'surfaces-insulation-spray-foam-bay') {
      const depthIn = Math.max(2, Math.round(mmToIn(studD) - 1))
      const boardFeet = Math.max(10, Math.ceil(areaSqFt * depthIn))
      lines.push(
        makeLine({
          sku: 'DPT-CCSPF-2LB-BF',
          manufacturer: 'DuPont / Froth-Pak',
          series: '2-lb Closed-Cell Polyurethane',
          name: 'Closed-Cell 2-lb Spray Polyurethane Foam (R-6.5/in, per Board-Foot)',
          trade: 'surfaces',
          csiDivision: '07 21 19',
          retailCategory: 'Insulation > Spray Foam',
          retailChannel: 'Insulation Supply House',
          nominalCallout: 'Board-Foot',
          unitOfMeasure: 'bf',
          quantity: boardFeet * mult,
          unitPriceUsd: 1.65,
        }),
      )
    } else if (id === 'surfaces-insulation-continuous-xps') {
      const xpsT = p('xps_t', 50)
      const xpsIn = xpsT <= 32 ? 1 : xpsT <= 58 ? 2 : 3
      const xpsR = xpsIn * 5
      const xpsPrice = xpsIn === 1 ? 26 : xpsIn === 2 ? 44 : 64
      const sheets = Math.max(1, Math.ceil((areaSqFt * mult) / 32))
      const furringStrips = Math.max(2, Math.ceil(wFt / 1.333) + 1)
      lines.push(
        makeLine({
          sku: `OC-FM250-${xpsIn}IN-4X8`,
          manufacturer: 'Owens Corning',
          series: 'FOAMULAR NGX 250',
          name: `Owens Corning FOAMULAR ${xpsIn}" × 4' × 8' R-${xpsR} Continuous XPS Rigid Foam`,
          trade: 'surfaces',
          csiDivision: '07 21 13',
          retailCategory: 'Insulation > Rigid Foam Board',
          retailChannel: 'Building Supply House',
          nominalCallout: `${xpsIn}" x 4x8 R-${xpsR}`,
          unitOfMeasure: 'sheet',
          quantity: sheets,
          unitPriceUsd: xpsPrice,
        }),
        makeLine({
          sku: 'SPF-1X3-8-FURR',
          manufacturer: 'Weyerhaeuser',
          series: 'Kiln-Dried Furring',
          name: '1" × 3" × 8\' Kiln-Dried Wood Rainscreen Furring Strip',
          trade: 'surfaces',
          csiDivision: '06 11 00',
          retailCategory: 'Lumber & Composites > Furring Strips',
          retailChannel: 'Pro Lumber Yard / Supply House',
          nominalCallout: '1x3x8\'',
          unitOfMeasure: 'ea',
          quantity: furringStrips * mult,
          unitPriceUsd: 3.15,
        }),
        makeLine({
          sku: 'HUB-ZIP-TAPE-90',
          manufacturer: 'Huber Engineered Woods',
          series: 'ZIP System',
          name: '3-3/4" × 90\' Acrylic Seam Flashing Tape',
          trade: 'surfaces',
          csiDivision: '07 25 00',
          retailCategory: 'Insulation > Air Sealing Tape',
          retailChannel: 'Building Supply House',
          nominalCallout: '90\' Roll',
          unitOfMeasure: 'roll',
          quantity: Math.max(1, Math.ceil((areaSqFt * mult) / 200)),
          unitPriceUsd: 34,
        }),
        makeLine({
          sku: 'GRK-R4-4IN-100',
          manufacturer: 'GRK Fasteners',
          series: 'R4 Multi-Purpose',
          name: 'GRK #10 × 4" Foam-Penetrating Furring Structural Screws (100-Pack)',
          trade: 'structural',
          csiDivision: '06 05 23',
          retailCategory: 'Hardware > Insulation Fasteners',
          retailChannel: 'Pro Lumber Yard / Supply House',
          nominalCallout: '#10x4" 100-pk',
          unitOfMeasure: 'box',
          quantity: Math.max(1, Math.ceil((areaSqFt * mult) / 150)),
          unitPriceUsd: 24,
        }),
      )
    } else if (id === 'surfaces-insulation-attic-stack') {
      const blownIn = Math.max(8, Math.round(mmToIn(p('blown_h', 350))))
      const joistH = p('joist_h', 184)
      const joistNominal = joistH <= 155 ? '2X6' : joistH <= 210 ? '2X8' : '2X10'
      const joistPrice = joistNominal === '2X6' ? 9.25 : joistNominal === '2X8' ? 13.5 : 18.75
      const joists = Math.max(2, Math.ceil(wFt / 1.333) + 1)
      const sheets = Math.max(1, Math.ceil((areaSqFt * mult) / 32))
      const bags = Math.max(1, Math.ceil((areaSqFt * (blownIn / 14) * mult) / 24))
      lines.push(
        makeLine({
          sku: 'GRF-CELL-R49-BAG',
          manufacturer: 'GreenFiber',
          series: 'SANCTUARY Blown-In',
          name: 'GreenFiber SANCTUARY Blown-In Cellulose Attic Insulation (25 lb Bag)',
          trade: 'surfaces',
          csiDivision: '07 21 26',
          retailCategory: 'Insulation > Blown-In Cellulose',
          retailChannel: 'Insulation Supply House',
          nominalCallout: '25 lb Bag',
          unitOfMeasure: 'bag',
          quantity: bags,
          unitPriceUsd: 17.5,
        }),
        makeLine({
          sku: `KD-SPF-${joistNominal}-10`,
          manufacturer: 'Weyerhaeuser',
          series: 'Kiln-Dried SPF #2',
          name: `${joistNominal.replace('X', '" × ')}" × 10' Ceiling Joist Framing Lumber`,
          trade: 'outdoor',
          csiDivision: '06 11 00',
          retailCategory: 'Lumber & Composites > Ceiling Joists',
          retailChannel: 'Pro Lumber Yard / Supply House',
          nominalCallout: `${joistNominal.toLowerCase()}x10'`,
          unitOfMeasure: 'ea',
          quantity: joists * mult,
          unitPriceUsd: joistPrice,
        }),
        makeLine({
          sku: 'ADO-PROVENT-14X48',
          manufacturer: 'ADO Products',
          series: 'ProVent Attic Baffle',
          name: '14" × 48" Polystyrene Attic Rafter Soffit Vent Baffle',
          trade: 'surfaces',
          csiDivision: '07 72 00',
          retailCategory: 'Insulation > Attic Ventilation',
          retailChannel: 'Building Supply House',
          nominalCallout: '14x48 Baffle',
          unitOfMeasure: 'ea',
          quantity: Math.max(1, joists - 1) * mult,
          unitPriceUsd: 3.4,
        }),
        makeLine({
          sku: 'USG-SHEETROCK-58X',
          manufacturer: 'USG',
          series: 'Sheetrock Firecode X',
          name: 'USG 5/8" × 4\' × 8\' Type X Gypsum Ceiling Drywall Panel',
          trade: 'surfaces',
          csiDivision: '09 29 00',
          retailCategory: 'Drywall > Gypsum Board',
          retailChannel: 'Drywall Supply House',
          nominalCallout: '5/8" x 4x8',
          unitOfMeasure: 'sheet',
          quantity: sheets,
          unitPriceUsd: 16.5,
        }),
      )
    } else if (id === 'surfaces-drywall-finish-stack') {
      const sheets = Math.max(1, Math.ceil((areaSqFt * mult) / 32))
      lines.push(
        makeLine({
          sku: 'USG-SHEETROCK-58X',
          manufacturer: 'USG',
          series: 'Sheetrock Firecode X',
          name: 'USG 5/8" × 4\' × 8\' Type X Gypsum Drywall Panel',
          trade: 'surfaces',
          csiDivision: '09 29 00',
          retailCategory: 'Drywall > Gypsum Board',
          retailChannel: 'Drywall Supply House',
          nominalCallout: '5/8" x 4x8',
          unitOfMeasure: 'sheet',
          quantity: sheets,
          unitPriceUsd: 16.5,
        }),
        makeLine({
          sku: 'USG-PLUS3-45GAL',
          manufacturer: 'USG',
          series: 'Sheetrock Plus 3',
          name: 'USG Plus 3 Lightweight All-Purpose Joint Compound (4.5 Gal Pail)',
          trade: 'surfaces',
          csiDivision: '09 29 00',
          retailCategory: 'Drywall > Joint Compound',
          retailChannel: 'Drywall Supply House',
          nominalCallout: '4.5 Gal Pail',
          unitOfMeasure: 'pail',
          quantity: Math.max(1, Math.ceil((areaSqFt * mult) / 400)),
          unitPriceUsd: 21.5,
        }),
        makeLine({
          sku: 'USG-TAPE-250FT',
          manufacturer: 'USG',
          series: 'Sheetrock Paper Tape',
          name: 'USG 2-1/16" × 250\' Paper Drywall Joint Tape Roll',
          trade: 'surfaces',
          csiDivision: '09 29 00',
          retailCategory: 'Drywall > Joint Tape',
          retailChannel: 'Drywall Supply House',
          nominalCallout: '250\' Roll',
          unitOfMeasure: 'roll',
          quantity: Math.max(1, Math.ceil((areaSqFt * mult) / 500)),
          unitPriceUsd: 4.95,
        }),
      )
    } else if (id === 'surfaces-insulation-batt-bay') {
      const battCoverage = is2x6Batt ? 39.8 : 59.7
      lines.push(
        makeLine({
          sku: is2x6Batt ? 'RW-COMFORTBATT-R23' : 'RW-COMFORTBATT-R15',
          manufacturer: 'Rockwool',
          series: 'COMFORTBATT',
          name: is2x6Batt
            ? 'Rockwool COMFORTBATT R-23 2x6 Mineral Wool Insulation Bag (39.8 sq ft)'
            : 'Rockwool COMFORTBATT R-15 2x4 Mineral Wool Insulation Bag (59.7 sq ft)',
          trade: 'surfaces',
          csiDivision: '07 21 16',
          retailCategory: 'Insulation > Mineral Wool Batts',
          retailChannel: 'Insulation Supply House',
          nominalCallout: is2x6Batt ? 'R-23 Bag' : 'R-15 Bag',
          unitOfMeasure: 'bag',
          quantity: Math.max(1, Math.ceil((areaSqFt * mult) / battCoverage)),
          unitPriceUsd: is2x6Batt ? 64 : 58,
        }),
      )
    } else if (id === 'surfaces-wall-cutaway') {
      const sheets = Math.max(1, Math.ceil((areaSqFt * mult) / 32))
      const battCoverage = is2x6Batt ? 39.8 : 59.7
      lines.push(
        makeLine({
          sku: 'USG-SHEETROCK-58X',
          manufacturer: 'USG',
          series: 'Sheetrock Firecode X',
          name: 'USG 5/8" × 4\' × 8\' Type X Gypsum Drywall Panel',
          trade: 'surfaces',
          csiDivision: '09 29 00',
          retailCategory: 'Drywall > Gypsum Board',
          retailChannel: 'Drywall Supply House',
          nominalCallout: '5/8" x 4x8',
          unitOfMeasure: 'sheet',
          quantity: sheets,
          unitPriceUsd: 16.5,
        }),
        makeLine({
          sku: is2x6Batt ? 'RW-COMFORTBATT-R23' : 'RW-COMFORTBATT-R15',
          manufacturer: 'Rockwool',
          series: 'COMFORTBATT',
          name: is2x6Batt
            ? 'Rockwool COMFORTBATT R-23 2x6 Mineral Wool Insulation Bag (39.8 sq ft)'
            : 'Rockwool COMFORTBATT R-15 2x4 Mineral Wool Insulation Bag (59.7 sq ft)',
          trade: 'surfaces',
          csiDivision: '07 21 16',
          retailCategory: 'Insulation > Mineral Wool Batts',
          retailChannel: 'Insulation Supply House',
          nominalCallout: is2x6Batt ? 'R-23 Bag' : 'R-15 Bag',
          unitOfMeasure: 'bag',
          quantity: Math.max(1, Math.ceil((areaSqFt * mult) / battCoverage)),
          unitPriceUsd: is2x6Batt ? 64 : 58,
        }),
        makeLine({
          sku: 'HUB-ZIP-716-4X8',
          manufacturer: 'Huber Engineered Woods',
          series: 'ZIP System',
          name: 'ZIP System 7/16" × 4\' × 8\' Structural WRB Wall Sheathing',
          trade: 'surfaces',
          csiDivision: '06 16 00',
          retailCategory: 'Building Materials > Sheathing',
          retailChannel: 'Pro Lumber Yard / Supply House',
          nominalCallout: '7/16" x 4x8',
          unitOfMeasure: 'sheet',
          quantity: sheets,
          unitPriceUsd: 33,
        }),
      )
    }
  }

  const totalMaterialUsd = round2(lines.reduce((s, l) => s + l.extendedUsd, 0))
  return { recipeId: id, assemblyQty: mult, lines, totalMaterialUsd }
}
