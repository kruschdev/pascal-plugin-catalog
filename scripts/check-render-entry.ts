/**
 * Entry boundary gate matching pascalorg/plugin-trees & DECISIONS.md E-001/E-016:
 * 1. `./render` must bundle with ZERO imports from `@pascal-app/editor` or `next`.
 * 2. `./agent-tools` must bundle with ZERO imports from `three`, `react`, `@pascal-app/viewer`, or `@pascal-app/editor`.
 * 3. `./agent-operations` must bundle with ZERO imports from `three`, `react`, `@pascal-app/viewer`, or `@pascal-app/editor`.
 * 4. `./catalog` must bundle with ZERO imports from `three`, `react`, `@pascal-app/*`, or `next`.
 * 5. Negative probe: `.` (root entry) MUST reach `@pascal-app/editor` so the gate cannot silently pass blind.
 */
import { fileURLToPath } from 'node:url'
import type { BunPlugin } from 'bun'

const root = fileURLToPath(new URL('..', import.meta.url))

type Hit = { specifier: string; importer: string }

async function checkForbidden(entry: string, pattern: RegExp): Promise<Hit[]> {
  const hits: Hit[] = []
  const gate: BunPlugin = {
    name: 'entry-boundary-gate',
    setup(build) {
      build.onResolve({ filter: pattern }, (args) => {
        hits.push({
          specifier: args.path,
          importer: args.importer.replace(root, ''),
        })
        return { path: args.path, external: true }
      })
    },
  }

  const result = await Bun.build({
    entrypoints: [`${root}${entry.replace(/^\.\//, '')}`],
    target: 'browser',
    format: 'esm',
    splitting: true,
    external: ['react', 'react-dom', 'three', 'three/*', 'zod', 'zustand', '@pascal-app/*'],
    plugins: [gate],
    throw: false,
  })

  if (!result.success) {
    for (const log of result.logs) console.error(log)
    throw new Error(`Bundling ${entry} failed`)
  }
  return hits
}

const renderHits = await checkForbidden(
  'src/render.ts',
  /^(@pascal-app\/editor|next|react|react-dom|zustand)(\/|$)|^node:/,
)
if (renderHits.length > 0) {
  console.error('./render reaches editor-only, React, Zustand, or Node modules:', renderHits)
  process.exit(1)
}

const agentToolsHits = await checkForbidden(
  'src/agent-tools.ts',
  /^(three|react|react-dom|zustand|next)(\/|$)|^@pascal-app\/|^node:/,
)
if (agentToolsHits.length > 0) {
  console.error('./agent-tools violates Zod-only contract purity:', agentToolsHits)
  process.exit(1)
}

const agentOpsHits = await checkForbidden(
  'src/agent-operations.ts',
  /^(three|react|react-dom|zustand|@pascal-app\/viewer|@pascal-app\/editor|next)(\/|$)|^node:/,
)
if (agentOpsHits.length > 0) {
  console.error('./agent-operations violates headless MCP/runtime purity:', agentOpsHits)
  process.exit(1)
}

const catalogHits = await checkForbidden(
  'src/catalog/index.ts',
  /^(three|react|react-dom|zustand|next)(\/|$)|^@pascal-app\/|^node:/,
)
if (catalogHits.length > 0) {
  console.error('./catalog must remain pure framework-free TypeScript:', catalogHits)
  process.exit(1)
}

const probeHits = await checkForbidden(
  'src/index.ts',
  /^(zustand|next)(\/|$)|^@pascal-app\/|^node:/,
)
if (
  !probeHits.some((hit) => hit.specifier.startsWith('@pascal-app/editor')) ||
  !probeHits.some((hit) => hit.specifier.startsWith('@pascal-app/core')) ||
  !probeHits.some((hit) => hit.specifier === 'zustand')
) {
  console.error(
    'Negative probe failed: root entry (src/index.ts) should reach @pascal-app/editor, @pascal-app/core, and zustand',
    probeHits,
  )
  process.exit(1)
}

console.log(
  `Entry boundary gates PASSED (4/4): ./render editor-free, ./agent-tools Zod-pure, ./agent-operations headless-pure, ./catalog framework-free (negative probe caught ${probeHits.length} editor import(s) from root).`,
)
