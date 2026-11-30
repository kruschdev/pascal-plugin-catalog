'use client'

/**
 * Shared UI currency formatter for `@kruschdev/pascal-plugin-catalog`.
 */
export function fmtUsd(val: unknown): string {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : 0
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
