// @ts-nocheck
/**
 * Captures real 1600x900 live WebGL + interactive UI action footage of
 * `@kruschdev/pascal-plugin-catalog` + `@kruschdev/solidcraft-glb-forge`
 * running inside the live Pascal Editor on Aymeric House.
 *
 * 1:1 code-to-visual flow on Aymeric House Garage 2:
 *   1. Clean Aymeric House intro orbit
 *   2. Live "+ Real SKU" registration & flush placement of Clopay CLO-GD40-1108
 *      Carriage Garage Door (3450x2400 mm) directly onto Garage 2's rough opening
 *   3. Close-up exterior 3D orbit of Garage 2 with the Clopay Carriage Door mounted
 *   4. Main floor cutaway looking INSIDE Garage 2 over the red car:
 *      - Live "+ Real SKU" registration & placement of LiftMaster 87504-267
 *        belt-drive smart opener + T-rail + J-arm + overhead tracks
 *      - Live "+ Real SKU" registration & placement of LiftMaster 41A5034
 *        UL 325 side photoelectric safety reversing sensors (6" AFF, both jambs)
 *   5. Dramatic 48-frame close-up interior orbit inside Garage 2 showing
 *      the complete 3-part garage system mounted above the red car
 *   6. Live "Site-Built (16)" Western Red Cedar Pergola slider takeoff + 3D placement
 *   7. Live Multi-Supplier + Exploded Raw-Materials Procurement BOM schedule
 */
import fs from 'node:fs'
import path from 'node:path'

const REPO_ROOT = path.resolve(import.meta.dirname, '..')
const FORGE_DIR = process.env.SOLIDCRAFT_FORGE_DIR || path.resolve(REPO_ROOT, '..', 'solidcraft-glb-forge')
const TOOLKIT_BROWSER = process.env.KRUSCH_TOOLKIT_BROWSER || '@krusch/toolkit/browser'

const { withBrowser } = await import(TOOLKIT_BROWSER)
const { startForgeBridgeServer } = await import(path.join(FORGE_DIR, 'src', 'bridge-server.js'))

const BASE_URL = process.env.PASCAL_BASE_URL || 'http://localhost:13210'
const SCENE_ID = process.env.PASCAL_SCENE_ID || 'aymeric-glb-forge-live'
const SCRATCH_DIR = process.env.DEMO_SCRATCH_DIR || path.join(REPO_ROOT, '.demo-scratch')
const SHOTS_DIR = path.join(SCRATCH_DIR, 'demo_shots')
const FRAMES_DIR = path.join(SCRATCH_DIR, 'demo_frames')

const REUSE_INTRO_ORBIT =
  fs.existsSync(path.join(FRAMES_DIR, 'orbit-intro', 'frame_0035.jpg')) &&
  fs.existsSync(path.join(SHOTS_DIR, '01-aymeric-intro.png'))

fs.mkdirSync(SHOTS_DIR, { recursive: true })
fs.mkdirSync(FRAMES_DIR, { recursive: true })

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

class ActionRecorder {
  dir: string
  idx = 0
  constructor(name: string) {
    this.dir = path.join(FRAMES_DIR, name)
    fs.rmSync(this.dir, { recursive: true, force: true })
    fs.mkdirSync(this.dir, { recursive: true })
  }
  async snap(page: any, count = 1, intervalMs = 80) {
    for (let i = 0; i < count; i++) {
      await page.screenshot({
        path: path.join(this.dir, `frame_${String(this.idx).padStart(4, '0')}.jpg`),
        type: 'jpeg',
        quality: 92,
      })
      this.idx++
      if (i + 1 < count) await sleep(intervalMs)
    }
  }
}

async function resetAymericScene() {
  const apiUrl = `${BASE_URL}/api/scenes/${SCENE_ID}`
  const res = await fetch(apiUrl)
  if (!res.ok) throw new Error(`GET scene failed: ${res.status}`)
  const doc = await res.json()
  const nodes = doc.graph.nodes
  const removed = new Set<string>()
  for (const [id, node] of Object.entries<any>(nodes)) {
    if (String(node.type) === 'catalog:sku-item') {
      removed.add(id)
      delete nodes[id]
    }
  }
  for (const node of Object.values<any>(nodes)) {
    if (Array.isArray(node.children)) {
      node.children = node.children.filter((cid: string) => !removed.has(cid))
    }
  }
  if (nodes['door_p69qsw77x6a520rm']) {
    nodes['door_p69qsw77x6a520rm'].openingKind = 'opening'
  }
  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ graph: doc.graph }),
  })
  if (!putRes.ok) throw new Error(`PUT scene failed: ${putRes.status}`)
  console.log(`[SCENE] Reset ${SCENE_ID}: removed ${removed.size} old SKU nodes, opened Garage 2 rough threshold`)
}

async function dismissChrome(page: any) {
  await page.evaluate(() => {
    for (const b of [...document.querySelectorAll('button')]) {
      const container = b.parentElement
      if (!container) continue
      const txt = (container.textContent || '').trim()
      if (/^(Build|Scene|Paint|Items|Settings|Plugins|SKU Catalog)$/i.test(txt) && b.getBoundingClientRect().width < 40) {
        ;(b as HTMLElement).click()
      }
      if (/Pan/i.test(txt) && /Rotate/i.test(txt) && /Zoom/i.test(txt) && b.getBoundingClientRect().width < 40) {
        ;(b as HTMLElement).click()
      }
    }
  })
}

async function selectLevel(page: any, levelLabel: string) {
  return page.evaluate((lbl: string) => {
    const spans = [...document.querySelectorAll('span')].filter((s) => s.textContent?.trim() === lbl)
    for (const s of spans) {
      const btn = s.closest('button')
      if (!btn) continue
      const r = btn.getBoundingClientRect()
      if (r.top < 320 && r.width > 35 && r.height > 18) {
        ;(btn as HTMLElement).click()
        return btn.textContent?.trim()
      }
    }
    return null
  }, levelLabel)
}

async function setWallMode(page: any, target: 'Full height' | 'Low' | 'Cutaway') {
  for (let i = 0; i < 6; i++) {
    const cur = await page.evaluate((want: string) => {
      for (const b of [...document.querySelectorAll('button')]) {
        const r = b.getBoundingClientRect()
        if (r.top > 180 || r.left < 800 || r.width === 0) continue
        const t = (b.textContent || '').replace(/\s+/g, ' ').trim()
        if (/^(Full height|Cutaway|Low|Translucent)$/i.test(t)) {
          if (t.toLowerCase() !== want.toLowerCase()) ;(b as HTMLElement).click()
          return t
        }
      }
      return null
    }, target)
    if (cur && cur.toLowerCase() === target.toLowerCase()) return cur
    await sleep(350)
  }
  return null
}

async function captureOrbitSequence(
  page: any,
  prefix: string,
  frameCount: number,
  totalDx: number,
  totalDy: number,
  startX = 960,
  startY = 460,
) {
  const dir = path.join(FRAMES_DIR, prefix)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  await page.screenshot({ path: path.join(dir, 'frame_0000.jpg'), type: 'jpeg', quality: 92 })
  if (frameCount <= 1) return dir

  await page.mouse.move(startX, startY)
  await page.mouse.down({ button: 'right' })
  try {
    for (let i = 1; i < frameCount; i++) {
      const t = i / (frameCount - 1)
      const ease = t * t * (3 - 2 * t)
      const x = startX + totalDx * ease
      const y = startY + totalDy * ease
      await page.mouse.move(x, y, { steps: 2 })
      await sleep(35)
      await page.screenshot({
        path: path.join(dir, `frame_${String(i).padStart(4, '0')}.jpg`),
        type: 'jpeg',
        quality: 92,
      })
    }
  } finally {
    await page.mouse.up({ button: 'right' }).catch(() => {})
  }
  console.log(`[ORBIT] Captured ${frameCount} frames -> ${dir}`)
  return dir
}

async function openCatalogPlugin(page: any) {
  const isPanelOpen = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('input')].some((el) =>
        (el.placeholder || '').includes('Place X (m, auto)'),
      ),
    )
  if (await isPanelOpen()) return

  for (let attempt = 0; attempt < 4; attempt++) {
    const hasBtn = await page.evaluate(() =>
      [...document.querySelectorAll('button')].some((b) => {
        const r = b.getBoundingClientRect()
        return r.left < 420 && r.top > 70 && /^sku catalog$/i.test((b.textContent || '').trim())
      }),
    )
    if (hasBtn) break
    await page.evaluate(() => {
      for (const b of [...document.querySelectorAll('button')]) {
        const r = b.getBoundingClientRect()
        if (r.left < 160 && r.top > 70 && /^plugins$/i.test((b.textContent || '').trim())) {
          ;(b as HTMLElement).click()
          break
        }
      }
    })
    await sleep(700)
  }

  const clicked = await page.evaluate(() => {
    for (const b of [...document.querySelectorAll('button')]) {
      const r = b.getBoundingClientRect()
      if (r.left < 420 && r.top > 70 && /^sku catalog$/i.test((b.textContent || '').trim())) {
        ;(b as HTMLElement).click()
        return (b.textContent || '').trim()
      }
    }
    return null
  })
  console.log('[UI] Clicked plugin:', clicked)
  await page
    .waitForFunction(
      () => [...document.querySelectorAll('input')].some((el) => (el.placeholder || '').includes('Place X (m, auto)')),
      { timeout: 15000 },
    )
    .catch(() => {})
  await sleep(600)
}

async function setInputByPlaceholder(page: any, placeholderSubstr: string, value: string) {
  const result = await page.evaluate(
    (ph: string, val: string) => {
      const inputs = [...document.querySelectorAll('input')]
      const target = inputs.find((el) => {
        if (!(el.placeholder || '').toLowerCase().includes(ph.toLowerCase())) return false
        const r = el.getBoundingClientRect()
        return r.width > 10 && r.height > 10 && r.left < 620
      }) as HTMLInputElement | undefined
      if (!target) return { ok: false, val: null }
      target.scrollIntoView({ block: 'nearest' })
      const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
      proto?.set?.call(target, val)
      target.dispatchEvent(new Event('input', { bubbles: true }))
      target.dispatchEvent(new Event('change', { bubbles: true }))
      return { ok: true, val: target.value }
    },
    placeholderSubstr,
    value,
  )
  await sleep(120)
  return result
}

async function setRotationDeg(page: any, deg: number) {
  const res = await page.evaluate((d: string) => {
    const selects = [...document.querySelectorAll('select')]
    const rotSel = selects.find((s) => (s.title || '').toLowerCase().includes('rotation'))
    if (!rotSel) return null
    const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')
    proto?.set?.call(rotSel, d)
    rotSel.dispatchEvent(new Event('change', { bubbles: true }))
    return rotSel.value
  }, String(deg))
  await sleep(120)
  return res
}

async function setSelectOption(page: any, optionValue: string) {
  const res = await page.evaluate((val: string) => {
    const selects = [...document.querySelectorAll('select')]
    const target = selects.find((s) => {
      const r = s.getBoundingClientRect()
      if (r.width === 0 || r.height === 0 || r.left > 620) return false
      return [...s.options].some((o) => o.value === val)
    })
    if (!target) return null
    const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')
    proto?.set?.call(target, val)
    target.dispatchEvent(new Event('change', { bubbles: true }))
    return target.value
  }, optionValue)
  await sleep(220)
  return res
}

async function setSliderByKey(page: any, paramKey: string, value: number) {
  const res = await page.evaluate(
    (key: string, val: string) => {
      const labels = [...document.querySelectorAll('label')]
      for (const lbl of labels) {
        const r = lbl.getBoundingClientRect()
        if (r.width === 0 || r.height === 0 || r.left > 620) continue
        const firstSpan = lbl.querySelector('span')
        if ((firstSpan?.textContent || '').trim() !== key) continue
        const range = lbl.querySelector('input[type="range"]') as HTMLInputElement | null
        if (!range) continue
        range.scrollIntoView({ block: 'nearest' })
        const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
        proto?.set?.call(range, val)
        range.dispatchEvent(new Event('input', { bubbles: true }))
        range.dispatchEvent(new Event('change', { bubbles: true }))
        return { key, val: range.value }
      }
      return null
    },
    paramKey,
    String(value),
  )
  await sleep(140)
  return res
}

async function clickButtonMatching(page: any, textSubstr: string, maxLeft = 650, exact = false) {
  const clicked = await page.evaluate(
    (needle: string, limitX: number, isExact: boolean) => {
      for (const b of [...document.querySelectorAll('button')]) {
        const r = b.getBoundingClientRect()
        if (r.width === 0 || r.height === 0 || r.left > limitX) continue
        const t = (b.textContent || '').trim()
        const match = isExact
          ? t.toLowerCase() === needle.toLowerCase()
          : t.toLowerCase().includes(needle.toLowerCase())
        if (match) {
          b.scrollIntoView({ block: 'nearest' })
          ;(b as HTMLElement).click()
          return t
        }
      }
      return null
    },
    textSubstr,
    maxLeft,
    exact,
  )
  await sleep(300)
  return clicked
}

await resetAymericScene()

console.log('[BRIDGE] Starting live solidcraft-glb-forge HTTP bridge on 127.0.0.1:4895...')
const DEMO_USER_SKUS_FILE = path.join(SCRATCH_DIR, 'demo-user-skus.json')
fs.rmSync(DEMO_USER_SKUS_FILE, { force: true })
const bridge = await startForgeBridgeServer({
  host: '127.0.0.1',
  port: 4895,
  userSkusFile: DEMO_USER_SKUS_FILE,
  attachSignals: false,
})
console.log(`[BRIDGE] Live at ${bridge.url}`)

try {
  await withBrowser(
    async (browser: any) => {
      const page = await browser.newPage()
      await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 })
      const errors: string[] = []
      page.on('pageerror', (e: any) => errors.push(String(e)))

      const url = `${BASE_URL}/project/${SCENE_ID}`
      console.log(`[CAPTURE] Navigating to ${url}`)
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
      await page
        .waitForFunction(() => document.body.innerText.includes('Main floor'), {
          timeout: 35000,
        })
        .catch(() => {})
      await sleep(3000)
      await dismissChrome(page)
      await selectLevel(page, 'Roof')
      await sleep(600)
      await dismissChrome(page)
      console.log('[CAPTURE] Settling Aymeric House WebGL CSG & meshes (20s)...')
      await sleep(20000)
      const wallMode = await setWallMode(page, 'Full height')
      console.log('[CAPTURE] Wall mode after settle:', wallMode)
      await sleep(1200)
      await dismissChrome(page)

      // 1. Clean finished Aymeric House intro + 36-frame smooth orbit
      if (!REUSE_INTRO_ORBIT) {
        await page.screenshot({ path: path.join(SHOTS_DIR, '01-aymeric-intro.png') })
        console.log('  SAVED 01-aymeric-intro.png')
        await captureOrbitSequence(page, 'orbit-intro', 36, 160, -14, 840, 460)
      } else {
        console.log('  Reusing existing 01-aymeric-intro.png + 36-frame orbit-intro')
      }

      // Open SKU Catalog plugin panel (stay on Roof level first so house exterior + Garage 2 facade look complete!)
      // Wait: placed items attach to activeLevelId -> switch to Main floor first, place, OR keep Roof?
      // Check: if activeLevel is Roof, levelId would be Roof! So select Main floor -> Roof hides;
      // wait: in Pascal, if we select Main floor and place, then toggle Roof on for the exterior orbit,
      // the exterior orbit shows the ENTIRE finished Aymeric House with Roof AND Garage 2's Clopay door!
      await selectLevel(page, 'Main floor')
      await sleep(1000)
      await setWallMode(page, 'Full height')
      await sleep(800)
      await openCatalogPlugin(page)
      await setInputByPlaceholder(page, '/assets/skus/', `${bridge.url}/skus/`)

      // Switch to "+ Real SKU" tab & verify bridge online
      await clickButtonMatching(page, '+ Real SKU', 520)
      await sleep(350)
      await setInputByPlaceholder(page, 'http://127.0.0.1:4895', bridge.url)
      await clickButtonMatching(page, 'Test', 520, true)
      await sleep(650)

      // =========================================================================
      // ACTION CLIP 1: Mount Clopay Carriage Garage Door onto Aymeric House Garage 2
      // =========================================================================
      console.log('[ACTION 1] Framing Aymeric House Garage 2 exterior opening & placing Clopay door...')
      await setInputByPlaceholder(page, 'Place X', '6.85')
      await setInputByPlaceholder(page, 'Place Z', '-11.95')
      await setRotationDeg(page, 180)
      // Focus 3D camera directly on Garage 2 front driveway!
      await clickButtonMatching(page, 'Focus', 520, true)
      await sleep(1600)

      const actDoor = new ActionRecorder('action-place-garage-door')
      await actDoor.snap(page, 5, 100) // Show empty Garage 2 opening with red car visible inside!

      await setInputByPlaceholder(page, 'Brand (e.g.', 'Clopay')
      await actDoor.snap(page, 2, 80)
      await setInputByPlaceholder(page, 'Real SKU / MPN', 'CLO-GD40-1108')
      await actDoor.snap(page, 2, 80)
      await setInputByPlaceholder(page, 'Supplier (Ferguson', 'Pro Garage Door Supply')
      await actDoor.snap(page, 2, 80)
      await setInputByPlaceholder(page, 'Product description', 'Clopay Coachman 11x8 Insulated Carriage Garage Door')
      await setInputByPlaceholder(page, 'Unit Price ($)', '2190')
      await setInputByPlaceholder(page, 'CSI (e.g.', '08 36 13')
      await setInputByPlaceholder(page, 'Spec Sheet / Product URL', 'https://www.clopaydoor.com/coachman')
      await setSelectOption(page, 'fenestration')
      await setSelectOption(page, 'door-garage-sectional')
      await setSliderByKey(page, 'door_w', 3450)
      await setSliderByKey(page, 'door_h', 2400)
      await actDoor.snap(page, 4, 90)
      await page.screenshot({ path: path.join(SHOTS_DIR, '02-garage-door-ready.png') })
      console.log('  SAVED 02-garage-door-ready.png')

      // Click Save SKU, Forge & Place -> Clopay carriage door snaps flush into Garage 2!
      const doorClick = await clickButtonMatching(page, 'Save SKU, Forge & Place', 520)
      console.log('  Clicked Save Clopay Door:', doorClick)
      await actDoor.snap(page, 3, 120)
      await page
        .waitForFunction(() => /Saved real SKU CLO-GD40-1108/i.test(document.body.innerText), { timeout: 30000 })
        .catch(() => console.log('  (Wait for Clopay SKU badge timed out)'))
      await sleep(2200)
      await actDoor.snap(page, 10, 120)
      await page.screenshot({ path: path.join(SHOTS_DIR, '03-garage-door-placed.png') })
      console.log(`  SAVED 03-garage-door-placed.png (${actDoor.idx} live action frames)`)

      // Show Roof + Full height walls, then re-Focus camera right on Garage 2 exterior driveway!
      await selectLevel(page, 'Roof')
      await sleep(1000)
      const extWallMode = await setWallMode(page, 'Full height')
      console.log('  Exterior orbit wall mode:', extWallMode)
      await sleep(500)
      // Re-focus camera on Garage 2 front opening (since clicking Roof auto-frames the roof)
      await clickButtonMatching(page, 'Focus', 520, true)
      await sleep(1600)
      await dismissChrome(page)
      await sleep(400)
      await captureOrbitSequence(page, 'orbit-garage-exterior', 36, 175, -10, 860, 460)

      // =========================================================================
      // ACTION CLIP 2: Cutaway inside Garage 2 -> Place LiftMaster Opener & Side Sensors
      // =========================================================================
      console.log('[ACTION 2] Switching to Main floor interior cutaway of Garage 2...')
      await selectLevel(page, 'Main floor')
      await sleep(1000)
      // Low/cutaway walls make BOTH side safety sensors at 6" AFF + red car + opener 100% unobstructed!
      await setWallMode(page, 'Low')
      await sleep(500)
      await openCatalogPlugin(page)
      await clickButtonMatching(page, '+ Real SKU', 520)
      await sleep(300)

      // Frame camera right INSIDE Garage 2 looking toward the back of the Clopay door over the red car!
      await setInputByPlaceholder(page, 'Place X', '6.85')
      await setInputByPlaceholder(page, 'Place Z', '-11.35')
      await setRotationDeg(page, 0)
      await clickButtonMatching(page, 'Focus', 520, true)
      await sleep(1600)
      // Gently tilt camera slightly higher & closer so interior door, ceiling & both jambs are framed clearly
      await page.mouse.move(1050, 460)
      await page.mouse.down({ button: 'right' })
      await page.mouse.move(1000, 495, { steps: 6 })
      await page.mouse.up({ button: 'right' })
      await sleep(500)

      const actOpener = new ActionRecorder('action-place-opener-and-sensors')
      await actOpener.snap(page, 5, 100) // Show interior of Garage 2 (back of Clopay door + red car) BEFORE opener!

      // Place LiftMaster 87504-267 Belt-Drive Smart Opener
      await setInputByPlaceholder(page, 'Place X', '6.85')
      await setInputByPlaceholder(page, 'Place Z', '-10.29')
      await setRotationDeg(page, 180) // Do NOT click Focus -> keep interior cutaway camera locked!
      await setInputByPlaceholder(page, 'Brand (e.g.', 'LiftMaster')
      await setInputByPlaceholder(page, 'Real SKU / MPN', 'LM-87504-267')
      await setInputByPlaceholder(page, 'Supplier (Ferguson', 'Overhead Door Supply')
      await setInputByPlaceholder(page, 'Product description', 'LiftMaster 87504-267 Belt-Drive Smart Opener w/ Camera & Dual LED')
      await setInputByPlaceholder(page, 'Unit Price ($)', '599')
      await setInputByPlaceholder(page, 'CSI (e.g.', '08 71 13')
      await setInputByPlaceholder(page, 'Spec Sheet / Product URL', 'https://www.liftmaster.com/87504-267')
      await setSelectOption(page, 'fenestration')
      await setSelectOption(page, 'door-garage-opener')
      await setSliderByKey(page, 'opening_w', 3450)
      await setSliderByKey(page, 'opening_h', 2400)
      await setSliderByKey(page, 'rail_len', 3050)
      await setSliderByKey(page, 'mount_h', 2580)
      await actOpener.snap(page, 4, 90)
      await page.screenshot({ path: path.join(SHOTS_DIR, '03b-opener-ready.png') })

      const openerClick = await clickButtonMatching(page, 'Save SKU, Forge & Place', 520)
      console.log('  Clicked Save LiftMaster Opener:', openerClick)
      await actOpener.snap(page, 3, 120)
      await page
        .waitForFunction(() => /Saved real SKU LM-87504-267/i.test(document.body.innerText), { timeout: 30000 })
        .catch(() => console.log('  (Wait for LiftMaster Opener badge timed out)'))
      await sleep(2200)
      await actOpener.snap(page, 8, 120)
      await page.screenshot({ path: path.join(SHOTS_DIR, '03c-opener-placed.png') })
      console.log('  SAVED 03c-opener-placed.png')

      // Place LiftMaster 41A5034 Side Photoelectric Safety Reversing Sensors (6" AFF, BOTH left & right jambs)
      await setInputByPlaceholder(page, 'Place X', '6.85')
      await setInputByPlaceholder(page, 'Place Z', '-11.90')
      await setRotationDeg(page, 180)
      await setInputByPlaceholder(page, 'Brand (e.g.', 'LiftMaster')
      await setInputByPlaceholder(page, 'Real SKU / MPN', 'LM-41A5034')
      await setInputByPlaceholder(page, 'Supplier (Ferguson', 'Overhead Door Supply')
      await setInputByPlaceholder(page, 'Product description', 'LiftMaster 41A5034 UL 325 Side Safety Reversing Sensors (Pair)')
      await setInputByPlaceholder(page, 'Unit Price ($)', '68')
      await setInputByPlaceholder(page, 'CSI (e.g.', '08 71 13')
      await setInputByPlaceholder(page, 'Spec Sheet / Product URL', 'https://www.liftmaster.com/41a5034')
      await setSelectOption(page, 'fenestration')
      await setSelectOption(page, 'door-garage-safety-sensors')
      await setSliderByKey(page, 'opening_w', 3450)
      await setSliderByKey(page, 'mount_h', 152)
      await setSliderByKey(page, 'jamb_offset', 70)
      await actOpener.snap(page, 4, 90)

      const sensorClick = await clickButtonMatching(page, 'Save SKU, Forge & Place', 520)
      console.log('  Clicked Save LiftMaster Sensors:', sensorClick)
      await actOpener.snap(page, 3, 120)
      await page
        .waitForFunction(() => /Saved real SKU LM-41A5034/i.test(document.body.innerText), { timeout: 30000 })
        .catch(() => console.log('  (Wait for LiftMaster Sensors badge timed out)'))
      await sleep(2200)
      await actOpener.snap(page, 10, 120)
      await page.screenshot({ path: path.join(SHOTS_DIR, '03d-sensors-placed.png') })
      console.log(`  SAVED 03d-sensors-placed.png (${actOpener.idx} live action frames)`)

      // Dramatic 48-frame close-up interior orbit inside Garage 2 showing Door + Opener + BOTH Side Safety Sensors!
      await dismissChrome(page)
      await sleep(500)
      await captureOrbitSequence(page, 'orbit-garage-interior', 48, -220, 26, 980, 450)

      // =========================================================================
      // ACTION CLIP 3: Site-Built (16) Cedar Pergola live slider takeoff + 3D placement
      // =========================================================================
      console.log('[ACTION 3] Site-Built Cedar Pergola live slider takeoff & poolside placement...')
      await openCatalogPlugin(page)
      await clickButtonMatching(page, 'Site-Built (', 520)
      await sleep(450)
      await setInputByPlaceholder(page, 'http://127.0.0.1:4895', bridge.url)
      await setInputByPlaceholder(page, 'Place X', '7.0')
      await setInputByPlaceholder(page, 'Place Z', '10.2')
      await setRotationDeg(page, 0)
      await clickButtonMatching(page, 'Focus', 520, true)
      await sleep(1600)
      await setSelectOption(page, 'outdoor-cedar-pergola')
      await sleep(300)

      const actPergola = new ActionRecorder('action-site-built-pergola')
      await actPergola.snap(page, 4, 100)

      // Visibly step pergola width & depth sliders so Raw Materials Takeoff recalculates live on camera!
      for (const [w, d] of [
        [3000, 2400],
        [3400, 2800],
        [3800, 3200],
      ]) {
        await setSliderByKey(page, 'perg_w', w)
        await setSliderByKey(page, 'perg_d', d)
        await actPergola.snap(page, 4, 100)
      }
      await page.screenshot({ path: path.join(SHOTS_DIR, '04-site-built-takeoff-ready.png') })
      console.log('  SAVED 04-site-built-takeoff-ready.png')

      const forgeBtn = await clickButtonMatching(page, 'Build & Place in 3D', 520)
      console.log('  Clicked Build Site-Built Pergola:', forgeBtn)
      await actPergola.snap(page, 3, 120)
      await page
        .waitForFunction(
          () => /Built custom-outdoor-cedar-pergola|Cached custom-outdoor-cedar-pergola/i.test(document.body.innerText),
          { timeout: 30000 },
        )
        .catch(() => console.log('  (Wait for site-built badge timed out)'))
      await sleep(2600)
      await actPergola.snap(page, 10, 120)
      await page.screenshot({ path: path.join(SHOTS_DIR, '05-site-built-forged-live.png') })
      console.log(`  SAVED 05-site-built-forged-live.png (${actPergola.idx} live action frames)`)

      // =========================================================================
      // FINAL SHOT: Live Multi-Supplier + Exploded Raw-Materials Procurement BOM
      // =========================================================================
      const bomBtn = await clickButtonMatching(page, 'BOM (', 520)
      console.log('  Clicked BOM:', bomBtn)
      await sleep(1600)
      await page.screenshot({ path: path.join(SHOTS_DIR, '06-live-bom-schedule.png') })
      console.log('  SAVED 06-live-bom-schedule.png')

      if (errors.length > 0) {
        console.log('[PAGE ERRORS]:', errors.slice(0, 5))
      } else {
        console.log('[CLEAN] Zero page errors during entire live capture!')
      }
    },
    {
      headless: true,
      maxLifetimeMs: 280_000,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--use-gl=angle',
        '--use-angle=gl-egl',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
      ],
    },
  )
} finally {
  bridge.server.closeAllConnections?.()
  await new Promise((r) => bridge.server.close(r))
  console.log('[BRIDGE] Stopped cleanly.')
}
