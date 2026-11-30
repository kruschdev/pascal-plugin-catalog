'use client'

/**
 * Full-pane EditorHostView for `krusch:catalog:schedule`:
 * Multi-trade Real-SKU Procurement BOM rolled up by CSI MasterFormat division with CSV export.
 */

import { useScene } from '@pascal-app/editor'
import { useMemo } from 'react'
import {
  buildCatalogBom,
  type CatalogSceneNodeLike,
  formatCatalogBomCsv,
  TRADE_COLORS,
  TRADE_LABELS,
} from '../catalog'
import { fmtUsd } from './format'
import { useCatalogUi } from './store'

export default function CatalogScheduleView() {
  const nodes = useScene((s) => s.nodes) as unknown as Readonly<Record<string, CatalogSceneNodeLike>>
  const markupPct = useCatalogUi((s) => s.markupPct)
  const salesTaxPct = useCatalogUi((s) => s.salesTaxPct)
  const setMarkupPct = useCatalogUi((s) => s.setMarkupPct)
  const setSalesTaxPct = useCatalogUi((s) => s.setSalesTaxPct)

  const bom = useMemo(
    () => buildCatalogBom(nodes, { markupPct, salesTaxPct }),
    [nodes, markupPct, salesTaxPct],
  )

  const handleDownloadCsv = () => {
    const csv = formatCatalogBomCsv(bom)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'pascal-real-sku-bom.csv'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16, fontSize: 13 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Real-World SKU Procurement Schedule &amp; BOM</h2>
          <div style={{ opacity: 0.72, fontSize: 12 }}>
            {bom.itemCount} placed unit(s) across {bom.uniqueSkuCount} unique manufacturer SKU(s)
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <label style={{ fontSize: 12 }}>
            Markup %{' '}
            <input
              type="number"
              min={0}
              max={200}
              value={markupPct}
              onChange={(e) => setMarkupPct(Number(e.target.value) || 0)}
              style={{ width: 64, padding: '4px 6px', borderRadius: 6 }}
            />
          </label>
          <label style={{ fontSize: 12 }}>
            Tax %{' '}
            <input
              type="number"
              min={0}
              max={30}
              step={0.25}
              value={salesTaxPct}
              onChange={(e) => setSalesTaxPct(Number(e.target.value) || 0)}
              style={{ width: 64, padding: '4px 6px', borderRadius: 6 }}
            />
          </label>
          <button
            type="button"
            onClick={handleDownloadCsv}
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              border: '1px solid rgba(56,189,248,0.5)',
              background: 'rgba(56,189,248,0.18)',
              color: 'inherit',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Export BOM CSV
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
        <div style={{ padding: 12, borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)' }}>
          <div style={{ fontSize: 11, opacity: 0.7 }}>Materials Subtotal</div>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{fmtUsd(bom.materialSubtotalUsd)}</div>
        </div>
        <div style={{ padding: 12, borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)' }}>
          <div style={{ fontSize: 11, opacity: 0.7 }}>Grand Total (incl. Markup &amp; Tax)</div>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#4ade80' }}>{fmtUsd(bom.grandTotalUsd)}</div>
        </div>
        {Object.entries(bom.subtotalByTrade).map(([trade, total]) => (
          <div key={trade} style={{ padding: 12, borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)' }}>
            <div style={{ fontSize: 11, color: TRADE_COLORS[trade as keyof typeof TRADE_COLORS] ?? '#94a3b8' }}>
              {TRADE_LABELS[trade as keyof typeof TRADE_LABELS] ?? trade}
            </div>
            <div style={{ fontSize: 18, fontWeight: 700 }}>{fmtUsd(total)}</div>
          </div>
        ))}
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.18)' }}>
              <th style={{ padding: '8px 6px' }}>SKU</th>
              <th style={{ padding: '8px 6px' }}>Brand</th>
              <th style={{ padding: '8px 6px' }}>Description</th>
              <th style={{ padding: '8px 6px' }}>CSI</th>
              <th style={{ padding: '8px 6px' }}>Qty</th>
              <th style={{ padding: '8px 6px' }}>Unit</th>
              <th style={{ padding: '8px 6px' }}>Extended</th>
            </tr>
          </thead>
          <tbody>
            {bom.lines.map((line, idx) => (
              <tr
                key={`${line.sku}-${line.manufacturer}-${line.unitOfMeasure}-${line.unitPriceUsd}-${idx}`}
                style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}
              >
                <td style={{ padding: '7px 6px', fontFamily: 'ui-monospace, monospace', fontWeight: 700 }}>{line.sku}</td>
                <td style={{ padding: '7px 6px' }}>{line.manufacturer}</td>
                <td style={{ padding: '7px 6px' }}>{line.name}</td>
                <td style={{ padding: '7px 6px' }}>{line.csiDivision}</td>
                <td style={{ padding: '7px 6px' }}>
                  {line.quantity} {line.unitOfMeasure}
                </td>
                <td style={{ padding: '7px 6px' }}>{fmtUsd(line.unitPriceUsd)}</td>
                <td style={{ padding: '7px 6px', fontWeight: 700 }}>{fmtUsd(line.extendedUsd)}</td>
              </tr>
            ))}
            {bom.lines.length === 0 && (
              <tr>
                <td colSpan={7} style={{ padding: 20, textAlign: 'center', opacity: 0.65 }}>
                  No real-world SKUs placed yet. Use the SKU Catalog left-rail panel or `catalog_place_sku` agent tool.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
