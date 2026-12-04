import { describe, expect, test } from 'bun:test'
import { toCatalogPascalBom, type CatalogBomResult } from '../catalog/bom'

function makeResult(lines: CatalogBomResult['lines']): CatalogBomResult {
  const subtotal = lines.reduce((s, l) => s + l.extendedUsd, 0)
  return {
    itemCount: lines.reduce((s, l) => s + l.quantity, 0),
    uniqueSkuCount: lines.length,
    lines,
    subtotalByTrade: {},
    subtotalByCsi: {},
    materialSubtotalUsd: subtotal,
    markupPct: 0,
    markupUsd: 0,
    salesTaxPct: 0,
    salesTaxUsd: 0,
    grandTotalUsd: subtotal,
    unknownNodeIds: [],
  }
}

describe('pascal-plugin-catalog BOM adapter regressions', () => {
  test('inferCatalogDedupeKey strips "w/ " accessory clauses without falsely dropping primary fixtures', () => {
    const frag = toCatalogPascalBom(
      makeResult([
        {
          sku: 'KOH-K3999-SEAT',
          name: 'Kohler Highline Toilet w/ Soft-Close Seat',
          manufacturer: 'Kohler',
          series: 'Highline',
          trade: 'fixtures',
          retailCategory: 'Bath Fixtures',
          csiDivision: '22 41 13',
          nominalCallout: 'Elongated 1.28 GPF',
          unitOfMeasure: 'ea',
          quantity: 1,
          unitPriceUsd: 269,
          extendedUsd: 269,
          nodeIds: ['n1'],
          rooms: ['Bath'],
        },
        {
          sku: 'VAN-36-FAUCET',
          name: '36" Bathroom Vanity w/ Faucet',
          manufacturer: 'Kohler',
          series: 'Jute',
          trade: 'fixtures',
          retailCategory: 'Vanities',
          csiDivision: '22 41 16',
          nominalCallout: '36x21',
          unitOfMeasure: 'ea',
          quantity: 1,
          unitPriceUsd: 899,
          extendedUsd: 899,
          nodeIds: ['n2'],
          rooms: ['Bath'],
        },
        {
          sku: 'KSINK-33-STR',
          name: '33" Stainless Kitchen Sink w/ Strainer',
          manufacturer: 'Kraus',
          series: 'Standart PRO',
          trade: 'fixtures',
          retailCategory: 'Kitchen Sinks',
          csiDivision: '22 41 16',
          nominalCallout: '33x22',
          unitOfMeasure: 'ea',
          quantity: 1,
          unitPriceUsd: 349,
          extendedUsd: 349,
          nodeIds: ['n3'],
          rooms: ['Kitchen'],
        },
      ]),
    )

    expect(frag.lines[0]?.provenance.dedupeKey).toBe('fixture:water-closet')
    expect(frag.lines[1]?.provenance.dedupeKey).toBe('fixture:lavatory')
    expect(frag.lines[2]?.provenance.dedupeKey).toBe('fixture:kitchen-sink')
  })

  test('inferCatalogDedupeKey excludes bidets, urinals, standalone accessories, and EVSE receptacles', () => {
    const frag = toCatalogPascalBom(
      makeResult([
        {
          sku: 'TOTO-BIDET-01',
          name: 'Toto Washlet Bidet',
          manufacturer: 'Toto',
          series: 'Washlet',
          trade: 'fixtures',
          retailCategory: 'Bath Fixtures',
          csiDivision: '22 41 13',
          nominalCallout: 'Bidet',
          unitOfMeasure: 'ea',
          quantity: 1,
          unitPriceUsd: 599,
          extendedUsd: 599,
          nodeIds: ['n4'],
          rooms: ['Primary Bath'],
        },
        {
          sku: 'NEMA-1450R-EV',
          name: 'NEMA 14-50R EV Charger Receptacle',
          manufacturer: 'Hubbell',
          series: 'HBL9450A',
          trade: 'electrical',
          retailCategory: 'Wiring Devices',
          csiDivision: '26 27 19',
          nominalCallout: '50A 240V',
          unitOfMeasure: 'ea',
          quantity: 1,
          unitPriceUsd: 85,
          extendedUsd: 85,
          nodeIds: ['n5'],
          rooms: ['Garage'],
        },
        {
          sku: 'CPH50-EVSE',
          name: 'ChargePoint Home Flex EV Charger',
          manufacturer: 'ChargePoint',
          series: 'Home Flex',
          trade: 'electrical',
          retailCategory: 'EV Charging',
          csiDivision: '26 27 19',
          nominalCallout: '50A Hardwired',
          unitOfMeasure: 'ea',
          quantity: 1,
          unitPriceUsd: 549,
          extendedUsd: 549,
          nodeIds: ['n6'],
          rooms: ['Garage'],
        },
      ]),
    )

    expect(frag.lines[0]?.provenance.dedupeKey).toBeUndefined()
    expect(frag.lines[1]?.provenance.dedupeKey).toBeUndefined()
    expect(frag.lines[2]?.provenance.dedupeKey).toBe('device:evse')
  })
})
