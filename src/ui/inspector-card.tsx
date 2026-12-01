'use client'

/**
 * InspectorExtension card for `catalog:sku-item`:
 * Displays manufacturer metadata, CSI division, imperial & mm dimensions, GLB stats,
 * and a live sibling-SKU swap picker (resize or switch brands in one undo step).
 */

import { type AnyNode, runAsSingleSceneHistoryStep } from '@pascal-app/core'
import { useScene } from '@pascal-app/editor'
import { useMemo, useState } from 'react'
import { catalogAgentOperations } from '../agent-operations'
import {
  type CatalogSceneNodeLike,
  computeSiteBuiltMaterials,
  getRecipeById,
  getSkuByCode,
  getSwapCandidates,
  isSafeHttpUrl,
  sanitizeRecipeParams,
  TRADE_COLORS,
  TRADE_LABELS,
} from '../catalog'
import { fmtUsd } from './format'

export default function CatalogInspectorCard({ node }: { node?: AnyNode }) {
  const updateNodes = useScene((s) => s.updateNodes)
  const [swapErrorState, setSwapErrorState] = useState<{ nodeId: string; message: string } | null>(null)

  const raw = node as unknown as CatalogSceneNodeLike | undefined
  const isCatalogItem = Boolean(raw && raw.type === 'catalog:sku-item')
  const skuCode = isCatalogItem ? String(raw?.sku ?? '') : ''
  const rec = useMemo(() => (skuCode ? getSkuByCode(skuCode) : undefined), [skuCode])
  const customRecipe = useMemo(
    () => (isCatalogItem && !rec && raw?.customRecipeId ? getRecipeById(raw.customRecipeId) : undefined),
    [isCatalogItem, rec, raw?.customRecipeId],
  )
  const siblings = useMemo(() => (rec ? getSwapCandidates(skuCode, 30) : []), [rec, skuCode])

  const isSiteBuilt = Boolean(
    customRecipe && (raw?.customBuildMode === 'site-built' || customRecipe.buildMode === 'site-built'),
  )
  const siteBuiltTakeoff = useMemo(() => {
    if (!isSiteBuilt || !customRecipe) return null
    const mergedParams = sanitizeRecipeParams(customRecipe, raw?.customParams)
    const safeQty =
      typeof raw?.quantity === 'number' && Number.isFinite(raw.quantity) && raw.quantity > 0
        ? Math.max(1, Math.round(raw.quantity))
        : 1
    return computeSiteBuiltMaterials(customRecipe.id, mergedParams, safeQty)
  }, [isSiteBuilt, customRecipe, raw?.customParams, raw?.quantity])

  if (!isCatalogItem || !raw) return null

  const swapError = swapErrorState?.nodeId === raw.id ? swapErrorState.message : null

  const handleSwap = (newSku: string) => {
    if (!newSku || newSku === skuCode) return
    setSwapErrorState(null)
    try {
      const currentNodes = useScene.getState().nodes
      const res = catalogAgentOperations.catalog_swap_sku(
        currentNodes as unknown as Parameters<typeof catalogAgentOperations.catalog_swap_sku>[0],
        { nodeId: raw.id, newSku },
      )
      if (res.changes.update && res.changes.update.length > 0) {
        runAsSingleSceneHistoryStep(useScene, () => {
          updateNodes(
            (res.changes.update ?? []).map((u) => ({
              id: u.id as AnyNode['id'],
              data: u.data,
            })),
          )
        })
      }
    } catch (err) {
      setSwapErrorState({ nodeId: raw.id, message: err instanceof Error ? err.message : String(err) })
    }
  }

  const safeRecSpecUrl = rec?.specUrl && isSafeHttpUrl(rec.specUrl) ? rec.specUrl.trim() : null
  const safeCustomSpecUrl = raw.customSpecUrl && isSafeHttpUrl(raw.customSpecUrl) ? raw.customSpecUrl.trim() : null
  const validCustomDims =
    Array.isArray(raw.customDimensionsMm) &&
    raw.customDimensionsMm.length === 3 &&
    raw.customDimensionsMm.every((d) => typeof d === 'number' && Number.isFinite(d) && d > 0)
      ? raw.customDimensionsMm
      : null
  const recDims = validCustomDims
    ? validCustomDims.join('×')
    : Array.isArray(rec?.dimensionsMm) && rec.dimensionsMm.length === 3
      ? rec.dimensionsMm.join('×')
      : 'N/A'
  const recGlbKb =
    rec && Number.isFinite(rec.glbBytes) && rec.glbBytes > 0
      ? `${(rec.glbBytes / 1024).toFixed(1)} KB`
      : 'On-demand'
  const recTris = rec && Number.isFinite(rec.triangles) && rec.triangles > 0 ? `${rec.triangles} tris` : 'Verified B-Rep'
  const hasPriceOverride =
    typeof raw.unitPriceOverrideUsd === 'number' &&
    Number.isFinite(raw.unitPriceOverrideUsd) &&
    raw.unitPriceOverrideUsd >= 0
  const recColor = rec ? (TRADE_COLORS[rec.trade] ?? '#94a3b8') : '#94a3b8'
  const customColor = customRecipe ? (TRADE_COLORS[customRecipe.trade] ?? '#94a3b8') : '#94a3b8'

  return (
    <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
      {rec ? (
        <>
          <div
            style={{
              padding: '6px 8px',
              borderRadius: 6,
              background: `${recColor}22`,
              border: `1px solid ${recColor}88`,
              display: 'flex',
              justifyContent: 'space-between',
              fontWeight: 700,
              fontSize: 11,
            }}
          >
            <span>{rec.sku}</span>
            <span>{TRADE_LABELS[rec.trade] ?? rec.trade}</span>
          </div>
          <div style={{ fontWeight: 600 }}>{rec.name}</div>
          <div style={{ opacity: 0.78, fontSize: 11, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
            <span>Brand: {rec.manufacturer}</span>
            <span>CSI: {rec.csiDivision}</span>
            <span>Supplier: {rec.retailChannel}</span>
            <span>
              Price: {fmtUsd(hasPriceOverride ? raw.unitPriceOverrideUsd : rec.estUnitPriceUsd)}/{rec.unitOfMeasure}
              {hasPriceOverride ? ' (override)' : ''}
            </span>
            <span>Callout: {rec.nominalCallout}</span>
            <span>Size: {recDims} mm</span>
            <span>
              GLB: {recGlbKb} · {recTris}
            </span>
            {safeRecSpecUrl && (
              <a
                href={safeRecSpecUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: '#38bdf8', textDecoration: 'underline' }}
              >
                Spec Sheet ↗
              </a>
            )}
          </div>
          {siblings.length > 1 && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11 }}>
              <span style={{ fontWeight: 600 }}>Swap Size / Brand ({siblings.length} options):</span>
              <select
                value={rec.sku}
                onChange={(e) => handleSwap(e.target.value)}
                style={{
                  padding: '5px 7px',
                  borderRadius: 6,
                  background: 'var(--bg-secondary, rgba(255,255,255,0.06))',
                  border: '1px solid var(--border, rgba(255,255,255,0.16))',
                  color: 'inherit',
                  fontSize: 11.5,
                }}
              >
                {siblings.map((cand) => (
                  <option key={cand.sku} value={cand.sku}>
                    {cand.sku} — {cand.manufacturer} {cand.nominalCallout} ({fmtUsd(cand.estUnitPriceUsd)})
                  </option>
                ))}
              </select>
            </label>
          )}
          {swapError && <div style={{ color: '#f87171', fontSize: 11 }}>{swapError}</div>}
        </>
      ) : customRecipe ? (
        <>
          <div
            style={{
              padding: '6px 8px',
              borderRadius: 6,
              background: `${customColor}22`,
              border: `1px solid ${customColor}88`,
              display: 'flex',
              justifyContent: 'space-between',
              fontWeight: 700,
              fontSize: 11,
            }}
          >
            <span>{skuCode}</span>
            <span>
              {isSiteBuilt ? 'Site-Built' : raw.customManufacturer || 'Real SKU'} · {TRADE_LABELS[customRecipe.trade] ?? customRecipe.trade}
            </span>
          </div>
          <div style={{ fontWeight: 600 }}>{raw.name || customRecipe.defaultName}</div>
          <div style={{ opacity: 0.78, fontSize: 11, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
            <span>Template: {customRecipe.id}</span>
            <span>Code: {customRecipe.codeRef}</span>
            {raw.customRetailChannel && <span>Supplier: {raw.customRetailChannel}</span>}
            {raw.customCsiDivision && <span>CSI: {raw.customCsiDivision}</span>}
            {typeof raw.unitPriceOverrideUsd === 'number' && Number.isFinite(raw.unitPriceOverrideUsd) && !isSiteBuilt && (
              <span>
                Price: {fmtUsd(raw.unitPriceOverrideUsd)}/{raw.customUnitOfMeasure || 'ea'}
              </span>
            )}
            {Array.isArray(raw.customDimensionsMm) && raw.customDimensionsMm.length === 3 && (
              <span>Size: {raw.customDimensionsMm.join('×')} mm</span>
            )}
            <span>GLB: {raw.customModelUrl ? 'Verified B-Rep' : 'Proxy Only'}</span>
            {safeCustomSpecUrl && (
              <a
                href={safeCustomSpecUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: '#38bdf8', textDecoration: 'underline' }}
              >
                Spec Sheet ↗
              </a>
            )}
          </div>
          {isSiteBuilt && siteBuiltTakeoff && (
            <div
              style={{
                padding: 6,
                borderRadius: 6,
                border: '1px solid rgba(45,212,191,0.35)',
                background: 'rgba(45,212,191,0.08)',
                fontSize: 10.5,
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                <span>Exploded Raw Materials ({siteBuiltTakeoff.lines.length} SKUs)</span>
                <span style={{ color: '#4ade80' }}>{fmtUsd(siteBuiltTakeoff.totalMaterialUsd)}</span>
              </div>
              {siteBuiltTakeoff.lines.map((m, idx) => (
                <div key={`${m.sku}-${idx}`} style={{ display: 'flex', justifyContent: 'space-between', opacity: 0.85 }}>
                  <span>
                    {m.quantity} {m.unitOfMeasure} · {m.sku}
                  </span>
                  <span>{fmtUsd(m.extendedUsd)}</span>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div style={{ color: '#f87171', fontSize: 11 }}>Unknown SKU code "{skuCode}"</div>
      )}
    </div>
  )
}
