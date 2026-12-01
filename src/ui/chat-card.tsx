'use client'

/**
 * Persisted ChatToolCard for `krusch:catalog` (`PluginChatExtension`).
 */

import type { ChatToolCardProps } from '@pascal-app/editor'
import { fmtUsd } from './format'

function safeFinite(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null
}

export default function CatalogChatCard({ toolName, output, state }: ChatToolCardProps) {
  const rawData = output?.data
  const data = rawData && typeof rawData === 'object' && !Array.isArray(rawData)
    ? (rawData as Record<string, unknown>)
    : undefined
  const errorText = typeof output?.error === 'string' && output.error.trim() ? output.error.trim() : null
  const errorCode = typeof output?.code === 'string' && output.code.trim() ? output.code.trim() : null
  const hasError = Boolean(errorText || errorCode || state === 'error')
  const sku = typeof data?.sku === 'string' ? data.sku : typeof data?.newSku === 'string' ? data.newSku : null
  const name = typeof data?.name === 'string' ? data.name : null
  const count = safeFinite(data?.count)
  const recipeId = typeof data?.recipeId === 'string' ? data.recipeId : null
  const manufacturer = typeof data?.manufacturer === 'string' ? data.manufacturer : null
  const retailChannel = typeof data?.retailChannel === 'string' ? data.retailChannel : null
  const buildMode = typeof data?.buildMode === 'string' ? data.buildMode : null
  const assetBaseUrl = typeof data?.assetBaseUrl === 'string' ? data.assetBaseUrl : null
  const updatedNodes = safeFinite(data?.updatedNodes)
  const bom =
    data?.bom && typeof data.bom === 'object' && !Array.isArray(data.bom)
      ? (data.bom as { itemCount?: unknown; grandTotalUsd?: unknown })
      : undefined
  const materialTakeoff =
    data?.materialTakeoff && typeof data.materialTakeoff === 'object' && !Array.isArray(data.materialTakeoff)
      ? (data.materialTakeoff as { lines?: unknown[]; totalMaterialUsd?: unknown })
      : undefined

  return (
    <div
      style={{
        padding: 10,
        borderRadius: 8,
        border: hasError
          ? '1px solid rgba(248,113,113,0.5)'
          : '1px solid var(--border, rgba(56,189,248,0.35))',
        background: 'rgba(15,23,42,0.45)',
        fontSize: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
        <span>{toolName}</span>
        <span style={{ fontSize: 11, opacity: 0.72, color: hasError ? '#f87171' : undefined }}>{state}</span>
      </div>
      {(errorText || errorCode) && (
        <div
          style={{
            padding: '5px 7px',
            borderRadius: 5,
            background: 'rgba(248,113,113,0.14)',
            border: '1px solid rgba(248,113,113,0.35)',
            color: '#fca5a5',
            fontSize: 11.5,
          }}
        >
          {errorCode && (
            <code style={{ fontWeight: 700, marginRight: errorText ? 6 : 0 }}>[{errorCode}]</code>
          )}
          {errorText}
        </div>
      )}
      {output?.text && <div style={{ opacity: 0.85 }}>{output.text}</div>}
      {(sku || buildMode === 'site-built') && (
        <div style={{ fontWeight: 700, color: '#38bdf8', fontFamily: 'ui-monospace, monospace' }}>
          {sku ? `SKU ${sku}` : 'Site-Built Assembly'}
          {sku && buildMode === 'site-built' ? ' · Site-Built' : ''}
        </div>
      )}
      {(manufacturer || retailChannel) && (
        <div style={{ opacity: 0.82 }}>
          {[manufacturer, retailChannel].filter(Boolean).join(' · ')}
        </div>
      )}
      {name && <div style={{ fontWeight: 600 }}>{name}</div>}
      {recipeId && <div style={{ opacity: 0.78 }}>Recipe: <code style={{ fontSize: 11 }}>{recipeId}</code></div>}
      {materialTakeoff && Array.isArray(materialTakeoff.lines) && (
        <div>
          Raw Materials Takeoff: <strong>{materialTakeoff.lines.length}</strong> material line(s) ·{' '}
          <strong style={{ color: '#4ade80' }}>{fmtUsd(materialTakeoff.totalMaterialUsd)}</strong>
        </div>
      )}
      {count !== null && <div>Found {count} matching item(s).</div>}
      {assetBaseUrl && (
        <div>
          GLB Source: <code style={{ fontSize: 11 }}>{assetBaseUrl}</code>
          {updatedNodes !== null ? ` (${updatedNodes} node(s) updated)` : ''}
        </div>
      )}
      {bom && (
        <div>
          Procurement BOM: <strong>{safeFinite(bom.itemCount) ?? 0}</strong> item(s) ·{' '}
          <strong style={{ color: '#4ade80' }}>{fmtUsd(bom.grandTotalUsd)}</strong>
        </div>
      )}
    </div>
  )
}
