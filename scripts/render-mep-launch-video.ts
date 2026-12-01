// @ts-nocheck
/**
 * Renders the full v0.2.0 Launch Video (`assets/demo-walkthrough-silent.mp4`, 1280x720 24fps)
 * for "Pascal Plugin Catalog, Powered by SolidCraft GLB Forge":
 *   1. Intro Hero Card (social-preview.png, subtle zoom)
 *   2. Live Hardware-EGL Three.js 1:1 Code-to-3D Studio Turntables of real forged MEP .glb SKUs:
 *      - Stage 1: Electrical J-Box (`HOF-A1084SC`, nVent Hoffman NEMA-1 Steel Junction Box)
 *      - Stage 2: Plumbing Pipe & PEX Manifold (`CHR-PVC-STEE-3` + `SC-PEX-MAN8`)
 *      - Stage 3: HVAC Duct Transition & Inline Volume Damper (`MF-TR-14X8-8` + `IMP-DMP-8IN`)
 *      - Stage 4: Mechanical Equipment (`CAR-24ACC636` Carrier Condenser + `ZEH-CA-Q350TR` Zehnder HRV + Custom Furnace SKU binding)
 *   3. Live Pascal Editor footage (`+ Real SKU` forging & placement + `Site-Built (16)` raw material explosion & CSI BOM CSV)
 *   4. Clean MIT Outro Card
 *
 * Strictly uses `@krusch/toolkit/browser` `withBrowser` with hardware EGL (`--use-angle=gl-egl`).
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

const REPO_ROOT = path.resolve(import.meta.dirname, '..')
const FORGE_SKUS_DIR = path.resolve(REPO_ROOT, '..', 'solidcraft-glb-forge', 'out', 'skus')
const HVAC_CAD_DIR = path.resolve(REPO_ROOT, '..', 'pascal-plugin-hvac', 'assets', 'cad')
const THREE_DIR = path.join(REPO_ROOT, 'node_modules', 'three')
const TOOLKIT_BROWSER = process.env.KRUSCH_TOOLKIT_BROWSER || '/home/krusch/homelab/lib/browser.js'
const { withBrowser } = await import(TOOLKIT_BROWSER)

const WORK_DIR = path.join(os.tmpdir(), 'pascal_catalog_launch_v020')
fs.rmSync(WORK_DIR, { recursive: true, force: true })
fs.mkdirSync(path.join(WORK_DIR, 'frames'), { recursive: true })
fs.mkdirSync(path.join(WORK_DIR, 'clips'), { recursive: true })

const OUT_SILENT = path.join(REPO_ROOT, 'assets', 'demo-walkthrough-silent.mp4')
const EXISTING_LIVE_MP4 = path.join(REPO_ROOT, 'assets', 'aymeric-house-glb-forge-demo.mp4')
const SOCIAL_PNG = path.join(REPO_ROOT, 'assets', 'social-preview.png')

function ffmpeg(args: string[], label: string) {
  console.log(`[FFMPEG] ${label}`)
  execFileSync('ffmpeg', ['-nostdin', '-y', '-loglevel', 'error', ...args], {
    stdio: ['ignore', 'inherit', 'inherit'],
  })
}

const mimeMap: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.glb': 'model/gltf-binary',
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0]
  if (urlPath === '/viewer.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(viewerHtml())
    return
  }
  if (urlPath === '/outro.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(outroHtml())
    return
  }
  let full: string | null = null
  if (urlPath.startsWith('/three/')) {
    const rel = path.normalize(urlPath.slice('/three/'.length)).replace(/^(\.\.(\/|\\|$))+/, '')
    full = path.join(THREE_DIR, rel)
  } else if (urlPath.startsWith('/skus/')) {
    const rel = path.basename(urlPath.slice('/skus/'.length))
    full = path.join(FORGE_SKUS_DIR, rel)
  } else if (urlPath.startsWith('/hvac-cad/')) {
    const rel = path.basename(urlPath.slice('/hvac-cad/'.length))
    full = path.join(HVAC_CAD_DIR, rel)
  }
  if (!full || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    res.writeHead(404)
    res.end('not found')
    return
  }
  const ext = path.extname(full)
  res.writeHead(200, { 'Content-Type': mimeMap[ext] || 'application/octet-stream' })
  fs.createReadStream(full).pipe(res)
})

function viewerHtml() {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<script type="importmap">
{
  "imports": {
    "three": "/three/build/three.module.js",
    "three/addons/": "/three/examples/jsm/"
  }
}
</script>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1280px; height: 720px; overflow: hidden;
    background: #070b14; color: #f8fafc;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  .layout { display: grid; grid-template-columns: 470px 1fr; width: 1280px; height: 720px; }
  .code-pane {
    background: linear-gradient(180deg, #0b1120 0%, #090e1a 100%);
    border-right: 1px solid rgba(148,163,184,0.22);
    padding: 20px 18px 20px 20px;
    display: flex; flex-direction: column; gap: 11px;
  }
  .kicker {
    display: inline-flex; align-items: center; gap: 8px; align-self: flex-start;
    padding: 5px 11px; border-radius: 999px;
    background: rgba(52,211,153,0.16); border: 1px solid rgba(52,211,153,0.45);
    color: #6ee7b7; font-size: 10.5px; font-weight: 800; letter-spacing: 0.07em; text-transform: uppercase;
  }
  .title { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.18; }
  .meta { font-size: 12px; color: #94a3b8; line-height: 1.4; }
  .code-box {
    flex: 1; background: #050811; border: 1px solid rgba(148,163,184,0.2);
    border-radius: 10px; padding: 12px 13px;
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;
    font-size: 11px; line-height: 1.5; color: #e2e8f0;
    white-space: pre-wrap; overflow: hidden;
  }
  .kw { color: #38bdf8; font-weight: 700; }
  .str { color: #4ade80; }
  .num { color: #fbbf24; }
  .cm { color: #64748b; }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .stat {
    background: rgba(15,23,42,0.88); border: 1px solid rgba(148,163,184,0.2);
    border-radius: 8px; padding: 8px 9px;
  }
  .stat-k { font-size: 9.5px; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.06em; }
  .stat-v { font-size: 12.5px; font-weight: 800; color: #4ade80; margin-top: 2px; font-family: ui-monospace, monospace; }
  .view-pane { position: relative; background: radial-gradient(circle at 50% 35%, #162238 0%, #090d17 75%); }
  canvas { display: block; width: 100%; height: 100%; }
  .hud {
    position: absolute; top: 14px; right: 14px; display: flex; flex-direction: column; gap: 6px; align-items: flex-end;
  }
  .tag {
    background: rgba(8,12,22,0.9); border: 1px solid rgba(52,211,153,0.45);
    color: #e2e8f0; font-size: 11px; font-weight: 700; padding: 5px 10px; border-radius: 7px;
  }
  .tag.sky { border-color: rgba(56,189,248,0.5); color: #bae6fd; }
  .tag.amber { border-color: rgba(251,191,36,0.5); color: #fde68a; }
  .bottom-pill {
    position: absolute; bottom: 14px; left: 16px;
    background: rgba(8,12,22,0.9); border: 1px solid rgba(148,163,184,0.28);
    border-left: 3px solid #34d399; border-radius: 8px; padding: 7px 12px;
    font-size: 11.5px; font-weight: 700; color: #f8fafc;
  }
</style>
</head>
<body>
<div class="layout">
  <div class="code-pane">
    <div class="kicker" id="kicker">SOLIDCRAFT B-REP CAD -> PASCAL SKU</div>
    <div class="title" id="title">Loading...</div>
    <div class="meta" id="meta"></div>
    <div class="code-box" id="code"></div>
    <div class="stats">
      <div class="stat"><div class="stat-k">SKU / Brand</div><div class="stat-v" id="s-sku">-</div></div>
      <div class="stat"><div class="stat-k">Supplier / CSI</div><div class="stat-v" id="s-csi">-</div></div>
      <div class="stat"><div class="stat-k">Unit Price</div><div class="stat-v" id="s-price">-</div></div>
    </div>
  </div>
  <div class="view-pane" id="vp">
    <div class="hud" id="hud"></div>
    <div class="bottom-pill" id="bpill">Watertight B-Rep GLB · Verified via Three.js GLTFLoader</div>
  </div>
</div>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const vp = document.getElementById('vp');
const w = 810, h = 720;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(w, h);
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.24;
vp.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0c1322');
const camera = new THREE.PerspectiveCamera(35, w / h, 0.01, 100);

scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 1.55));
const key = new THREE.DirectionalLight(0xffffff, 2.35);
key.position.set(5, 8, 6);
scene.add(key);
const fill = new THREE.DirectionalLight(0x93c5fd, 1.25);
fill.position.set(-6, 4, -5);
scene.add(fill);
const rim = new THREE.DirectionalLight(0xfef3c7, 0.95);
rim.position.set(2, 4, -7);
scene.add(rim);

const grid = new THREE.GridHelper(6, 24, 0x34d399, 0x1e293b);
grid.position.y = 0.001;
scene.add(grid);

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(10, 10),
  new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, metalness: 0.08 })
);
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

const loader = new GLTFLoader();
let currentRoot = null;

function normalizeToUnit(root, targetSize, xOffset) {
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scale = targetSize / maxDim;
  const pivot = new THREE.Group();
  root.scale.setScalar(scale);
  root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  pivot.add(root);
  pivot.position.set(xOffset, 0, 0);
  return pivot;
}

window.__loadStage = async (cfg) => {
  if (currentRoot) {
    scene.remove(currentRoot);
    currentRoot = null;
  }
  const group = new THREE.Group();
  const count = cfg.models.length;
  for (let i = 0; i < count; i++) {
    const m = cfg.models[i];
    const url = m.url || ('/skus/' + m.file);
    const gltf = await loader.loadAsync(url);
    const pivot = normalizeToUnit(gltf.scene, m.size ?? (count === 1 ? 1.45 : 1.05), m.x ?? 0);
    if (m.y) pivot.position.y = m.y;
    if (m.rotY) pivot.rotation.y = m.rotY;
    group.add(pivot);
  }
  currentRoot = group;
  scene.add(currentRoot);

  document.getElementById('kicker').textContent = cfg.kicker;
  document.getElementById('title').textContent = cfg.title;
  document.getElementById('meta').textContent = cfg.meta;
  document.getElementById('code').innerHTML = cfg.codeHtml;
  document.getElementById('s-sku').textContent = cfg.sku;
  document.getElementById('s-csi').textContent = cfg.csi;
  document.getElementById('s-price').textContent = cfg.price;
  document.getElementById('bpill').textContent = cfg.bpill;
  const hud = document.getElementById('hud');
  hud.innerHTML = '';
  for (const tag of cfg.tags) {
    const el = document.createElement('div');
    el.className = 'tag ' + (tag.cls || '');
    el.textContent = tag.text;
    hud.appendChild(el);
  }
};

window.__renderAngle = (angleRad, dist, elev, targetY) => {
  camera.position.set(Math.sin(angleRad) * dist, elev, Math.cos(angleRad) * dist);
  camera.lookAt(0, targetY, 0);
  renderer.render(scene, camera);
};

window.__ready = true;
</script>
</body>
</html>`
}

function outroHtml() {
  return `<!doctype html>
<html>
<head><meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1280px; height: 720px; overflow: hidden;
    background: radial-gradient(circle at 50% 35%, #16243d 0%, #070b14 78%);
    color: #f8fafc;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 20px;
    position: relative;
  }
  .grid {
    position: absolute; inset: 0;
    background-image: linear-gradient(rgba(52,211,153,0.06) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(52,211,153,0.06) 1px, transparent 1px);
    background-size: 36px 36px; pointer-events: none;
  }
  .pill {
    position: relative; z-index: 2;
    padding: 7px 16px; border-radius: 999px;
    background: rgba(52,211,153,0.16); border: 1px solid rgba(52,211,153,0.45);
    color: #34d399; font-size: 14px; font-weight: 800; letter-spacing: 0.05em;
  }
  h1 { position: relative; z-index: 2; font-size: 48px; font-weight: 800; letter-spacing: -0.025em; }
  h1 span { color: #34d399; }
  .sub { position: relative; z-index: 2; font-size: 19px; color: #cbd5e1; max-width: 820px; text-align: center; line-height: 1.45; }
  .cmd {
    position: relative; z-index: 2;
    background: #050811; border: 1px solid rgba(52,211,153,0.4); border-radius: 12px;
    padding: 15px 28px; font-family: "JetBrains Mono", ui-monospace, monospace;
    font-size: 20px; font-weight: 700; color: #4ade80;
  }
  .links {
    position: relative; z-index: 2; display: flex; gap: 26px; margin-top: 8px;
    font-size: 16px; font-weight: 700; color: #94a3b8;
  }
  .links strong { color: #f8fafc; }
</style>
</head>
<body>
  <div class="grid"></div>
  <div class="pill">MIT OPEN SOURCE · PASCAL PLUGIN API v1</div>
  <h1>Pascal <span>Plugin Catalog</span></h1>
  <div class="sub">Powered by SolidCraft GLB Forge · 733 Verified Real-World SKUs · 118 Parametric B-Rep CAD Families · 133 Brands · 8 Pure Zod Agent Tools</div>
  <div class="cmd">bun add @kruschdev/pascal-plugin-catalog</div>
  <div class="links">
    <div><strong>github.com/kruschdev/pascal-plugin-catalog</strong></div>
    <div>·</div>
    <div><strong>github.com/kruschdev/solidcraft-glb-forge</strong></div>
  </div>
</body>
</html>`
}

const STAGES = [
  {
    id: 'stage1_jbox',
    durationSec: 19.04, // Exact silence-locked window: 18.63s -> 37.67s
    fps: 12,
    frames: 228,
    startAngle: -0.35,
    dist: 3.4,
    elev: 1.15,
    targetY: 0.68,
    models: [{ file: 'sku-sqd-hom4080m200pc.glb', size: 1.42, x: 0 }],
    kicker: 'ELECTRICAL · 200A MAIN BREAKER LOAD CENTER',
    title: 'Square D Homeline 200A 40-Space Breaker Panel',
    meta: 'Parametric B-Rep load center with copper busbars, main disconnect & branch circuit breakers bound to a real SKU.',
    sku: 'SQD-HOM4080M200PC',
    csi: 'HD Stock · 26 24 16',
    price: '$269.00',
    bpill: 'sku-sqd-hom4080m200pc.glb · 32 KB Watertight B-Rep · Copper Busbars + Branch Breakers',
    tags: [
      { text: '✓ Recipe: electrical-breaker-panel-200a', cls: '' },
      { text: '200A Main Breaker · 40-Space / 80-Circuit', cls: 'sky' },
      { text: 'NEC 408 / 110.26 & CSI 26 24 16 BOM Ready', cls: 'amber' },
    ],
    codeHtml: `<span class="cm">// solidcraft-glb-forge -> POST /api/skus/register</span>
<span class="kw">export const</span> squareDPanelSku = {
  recipeId: <span class="str">'electrical-breaker-panel-200a'</span>,
  sku:      <span class="str">'SQD-HOM4080M200PC'</span>,
  brand:    <span class="str">'Square D Homeline'</span>,
  supplier: <span class="str">'Home Depot Stock / Graybar'</span>,
  csi:      <span class="str">'26 24 16'</span>,
  priceUsd: <span class="num">269.00</span>,
  params: {
    rating_a:  <span class="num">200</span>,  <span class="cm">// 200A main breaker + copper bus</span>
    spaces:    <span class="num">40</span>,   <span class="cm">// 40-space / 80-circuit interior</span>
    width_mm:  <span class="num">362</span>,  <span class="cm">// Fits 16" OC stud bay</span>
  },
}`,
  },
  {
    id: 'stage2_plumbing',
    durationSec: 15.79, // Exact silence-locked window: 37.67s -> 53.46s
    fps: 12,
    frames: 190,
    startAngle: -0.45,
    dist: 3.2,
    elev: 1.15,
    targetY: 0.5,
    models: [
      { file: 'sku-sc-pex-man8.glb', size: 1.18, x: -0.78 },
      { file: 'sku-chr-pvc-stee-3.glb', size: 1.05, x: 0.78 },
    ],
    kicker: 'PLUMBING · PEX MANIFOLDS & DWV PIPE FITTINGS',
    title: 'Sioux Chief 8-Port PEX Manifold + Charlotte 3" Tee',
    meta: 'Parametric copper-trunk PEX distribution manifolds, DWV pipe hubs, brass valves & ANSI flanges tied to Ferguson / Home Depot SKUs.',
    sku: 'SC-PEX-MAN8',
    csi: 'Ferguson · 22 11 16',
    price: '$62 / $8.98',
    bpill: 'sku-sc-pex-man8.glb (45 KB) + sku-chr-pvc-stee-3.glb (70 KB) · Real PEX & Pipe SKUs',
    tags: [
      { text: '✓ Left: Sioux Chief 8-Port Copper PEX Manifold', cls: '' },
      { text: '✓ Right: Charlotte Pipe 3" SCH 40 Sanitary Tee', cls: 'sky' },
      { text: 'Also: NIBCO Valves & Anvil ANSI Flanges', cls: 'amber' },
    ],
    codeHtml: `<span class="cm">// Real Plumbing SKUs -> Watertight B-Rep GLB + STEP</span>
<span class="kw">const</span> plumbingSkus = [
  {
    recipeId: <span class="str">'plumbing-pex-manifold'</span>,
    sku:      <span class="str">'SC-PEX-MAN8'</span>,     <span class="cm">// Sioux Chief</span>
    supplier: <span class="str">'Ferguson Plumbing Supply'</span>,
    params:   { ports: <span class="num">8</span>, trunk_in: <span class="num">1.0</span> },
    priceUsd: <span class="num">62.00</span>,
  },
  {
    recipeId: <span class="str">'plumbing-sanitary-tee'</span>,
    sku:      <span class="str">'CHR-PVC-STEE-3'</span>,  <span class="cm">// Charlotte Pipe</span>
    params:   { pipe_in: <span class="num">3</span>, schedule: <span class="num">40</span> },
    priceUsd: <span class="num">8.98</span>,
  },
]`,
  },
  {
    id: 'stage3_ducting',
    durationSec: 7.92, // Exact silence-locked window: 53.46s -> 61.38s
    fps: 12,
    frames: 95,
    startAngle: -0.55,
    dist: 3.2,
    elev: 1.15,
    targetY: 0.48,
    models: [
      { file: 'sku-mf-tr-14x8-8.glb', size: 1.12, x: -0.8 },
      { file: 'sku-imp-dmp-8in.glb', size: 1.0, x: 0.8 },
    ],
    kicker: 'HVAC · SHEET-METAL DUCTING & DAMPERS',
    title: 'Master Flow Duct Transition + Imperial Damper',
    meta: 'Rectangular-to-round galvanized transitions, inline balancing dampers & multi-louver registers forged to exact SMACNA dimensions.',
    sku: 'MF-TR-14X8-8',
    csi: 'HVAC · 23 31 13',
    price: '$28.98 / $18',
    bpill: 'sku-mf-tr-14x8-8.glb (47 KB) + sku-imp-dmp-8in.glb (32 KB) · SMACNA Duct SKUs',
    tags: [
      { text: '✓ Left: Master Flow 14"×8" -> 8" Round Transition', cls: '' },
      { text: '✓ Right: Imperial 8" Galvanized Volume Damper', cls: 'sky' },
      { text: 'Auto-Links to CSI 23 31 13 Duct BOM', cls: 'amber' },
    ],
    codeHtml: `<span class="cm">// Parametric Galvanized Ductwork & Dampers</span>
<span class="kw">const</span> hvacDuctSkus = [
  {
    recipeId: <span class="str">'hvac-duct-transition'</span>,
    sku:      <span class="str">'MF-TR-14X8-8'</span>,    <span class="cm">// Master Flow</span>
    params:   { rect_w: <span class="num">356</span>, rect_h: <span class="num">203</span>, round_d: <span class="num">203</span> },
    priceUsd: <span class="num">28.98</span>,
  },
  {
    recipeId: <span class="str">'hvac-volume-damper'</span>,
    sku:      <span class="str">'IMP-DMP-8IN'</span>,     <span class="cm">// Imperial</span>
    params:   { duct_d_mm: <span class="num">203</span>, blade_deg: <span class="num">45</span> },
    priceUsd: <span class="num">18.48</span>,
  },
]`,
  },
  {
    id: 'stage4_equipment',
    durationSec: 20.26, // Exact silence-locked window: 61.38s -> 81.64s
    fps: 12,
    frames: 243,
    startAngle: -0.35,
    dist: 4.15,
    elev: 1.35,
    targetY: 0.56,
    models: [
      { file: 'sku-car-24acc636.glb', size: 1.15, x: -0.92 },
      { url: '/hvac-cad/equip-mini-split-indoor.glb', size: 0.72, x: -0.92, y: 1.02 },
      { url: '/hvac-cad/equip-ac-condenser.glb', size: 1.15, x: 0.92 },
    ],
    kicker: 'HVAC EQUIPMENT · MINI-SPLITS, AC CONDENSERS & FURNACES',
    title: 'Mini-Split Heat Pump + AC Condenser · Custom Furnaces',
    meta: 'Drop side-discharge mini-split systems & top-discharge AC condensers, or register any Trane, Lennox, or Carrier furnace SKU live.',
    sku: 'CAR-24ACC636',
    csi: 'Pro HVAC · 23 81 26',
    price: '$2,290',
    bpill: 'Side-Discharge Mini-Split + Wall Head + Top-Discharge AC Condenser · + Real SKU Furnaces',
    tags: [
      { text: '✓ Left: Side-Discharge Mini-Split + Indoor Wall Head', cls: '' },
      { text: '✓ Right: Top-Discharge Air Conditioning Condenser', cls: 'sky' },
      { text: '+ Real SKU -> Any Trane / Lennox / Carrier Furnace', cls: 'amber' },
    ],
    codeHtml: `<span class="cm">// + Real SKU: Mini-Splits, AC Condensers & Furnaces</span>
<span class="kw">await</span> registerRealWorldSkuOnBridge({
  recipeId: <span class="str">'hvac-condenser-unit'</span>, <span class="cm">// mini-split / AC / furnace</span>
  sku:      <span class="str">'CAR-24ACC636'</span>,
  brand:    <span class="str">'Carrier'</span>,
  supplier: <span class="str">'Pro HVAC Supply / Ferguson'</span>,
  csi:      <span class="str">'23 81 26'</span>,
  priceUsd: <span class="num">2290</span>,
  <span class="cm">// Compiles watertight .glb + .step on demand,</span>
  <span class="cm">// verifies via Three.js, saves to user-skus.json</span>
})`,
  },
  {
    id: 'stage5_fenestration',
    durationSec: 13.17, // Exact silence-locked window: 81.64s -> 94.81s
    fps: 12,
    frames: 158,
    startAngle: -0.55,
    dist: 3.7,
    elev: 1.25,
    targetY: 0.62,
    models: [
      { file: 'sku-pel-250-dh-3048.glb', size: 1.12, x: -0.78 },
      { file: 'sku-tt-cc-crf-3680.glb', size: 1.32, x: 0.78 },
    ],
    kicker: 'FENESTRATION · 26 PARAMETRIC WINDOW & DOOR FAMILIES',
    title: 'Pella 250 Double-Hung + Therma-Tru Craftsman Door',
    meta: 'Exact rough-opening widths, jamb depths, mullions, glass lites & entry transoms across 207+ real window & door SKUs.',
    sku: 'PEL-250-DH-3048',
    csi: 'CSI 08 51 / 08 14',
    price: '$370 / $949',
    bpill: 'sku-pel-250-dh-3048.glb + sku-tt-cc-crf-3680.glb · 26 Parametric Window & Door Families',
    tags: [
      { text: '✓ Left: Pella 250 30"×48" Double-Hung Window', cls: '' },
      { text: '✓ Right: Therma-Tru 36"×80" 3-Lite Craftsman Door', cls: 'sky' },
      { text: 'Andersen, Marvin, Pella, JELD-WEN & Therma-Tru', cls: 'amber' },
    ],
    codeHtml: `<span class="cm">// Parametric Windows & Doors (26 B-Rep Families)</span>
<span class="kw">const</span> fenestrationSkus = [
  {
    recipeId: <span class="str">'window-double-hung'</span>,
    sku:      <span class="str">'PEL-250-DH-3048'</span>,  <span class="cm">// Pella 250 Series</span>
    params:   { ro_w_mm: <span class="num">762</span>, ro_h_mm: <span class="num">1219</span> },
    priceUsd: <span class="num">370</span>,
  },
  {
    recipeId: <span class="str">'door-craftsman-entry'</span>,
    sku:      <span class="str">'TT-CC-CRF-3680'</span>,   <span class="cm">// Therma-Tru Mahogany</span>
    params:   { door_w_mm: <span class="num">914</span>, door_h_mm: <span class="num">2032</span> },
    priceUsd: <span class="num">949</span>,
  },
]`,
  },
  {
    id: 'stage6_cabinetry',
    durationSec: 14.64, // Exact silence-locked window: 94.81s -> 109.45s
    fps: 12,
    frames: 176,
    startAngle: -0.55,
    dist: 3.7,
    elev: 1.28,
    targetY: 0.62,
    models: [
      { file: 'sku-km-3db24-shk.glb', size: 1.05, x: -0.78 },
      { file: 'sku-hb-wp3684-shk.glb', size: 1.38, x: 0.78 },
    ],
    kicker: 'CABINETRY · 71 KITCHEN & BATH CABINET SKUS',
    title: 'KraftMaid 3-Drawer Base + Hampton Bay Tall Pantry',
    meta: 'Base, wall, drawer-stack, sink-base, island & 84"/96" pantry cabinets ready to swap brands and widths live in 3D.',
    sku: 'KM-3DB24-SHK',
    csi: 'CSI 12 35 30',
    price: '$785 / $769',
    bpill: 'sku-km-3db24-shk.glb + sku-hb-wp3684-shk.glb · 71 Real-World Cabinetry SKUs',
    tags: [
      { text: '✓ Left: KraftMaid 24" 3-Drawer Shaker Base', cls: '' },
      { text: '✓ Right: Hampton Bay 36"×84" Tall Pantry', cls: 'sky' },
      { text: 'Swap KraftMaid, Hampton Bay, Thomasville & Diamond', cls: 'amber' },
    ],
    codeHtml: `<span class="cm">// Parametric Kitchen & Bath Cabinetry (71 SKUs)</span>
<span class="kw">const</span> cabinetrySkus = [
  {
    recipeId: <span class="str">'cabinet-drawer-base'</span>,
    sku:      <span class="str">'KM-3DB24-SHK'</span>,     <span class="cm">// KraftMaid Shaker</span>
    params:   { width_mm: <span class="num">610</span>, drawers: <span class="num">3</span> },
    priceUsd: <span class="num">785</span>,
  },
  {
    recipeId: <span class="str">'cabinet-tall-pantry'</span>,
    sku:      <span class="str">'HB-WP3684-SHK'</span>,    <span class="cm">// Hampton Bay 84"</span>
    params:   { width_mm: <span class="num">914</span>, height_mm: <span class="num">2134</span> },
    priceUsd: <span class="num">769</span>,
  },
]`,
  },
]

await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
const port = (server.address() as any).port
const baseUrl = `http://127.0.0.1:${port}`

try {
  // 1. Intro clip from social-preview.png (exact 18.63s silence-locked window: 0.00s -> 18.63s)
  ffmpeg(
    [
      '-loop', '1', '-i', SOCIAL_PNG,
      '-t', '18.63',
      '-vf', 'scale=1280:640,pad=1280:720:0:40:color=0x060b16,fps=24',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
      path.join(WORK_DIR, 'clips', '00_intro.mp4'),
    ],
    '00_intro.mp4 (18.63s)',
  )

  // 2. Render all 6 live Three.js WebGL CAD turntables + outro PNG in one browser session
  const outroPng = path.join(WORK_DIR, 'outro.png')
  await withBrowser(
    async (browser) => {
      const page = await browser.newPage()
      await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 })
      await page.goto(`${baseUrl}/viewer.html`, { waitUntil: 'networkidle0' })
      await page.waitForFunction(() => (window as any).__ready === true, { timeout: 30_000 })

      for (const stage of STAGES) {
        console.log(`[3D STUDIO] Rendering ${stage.id} (${stage.frames} frames for ${stage.durationSec}s)...`)
        const stageDir = path.join(WORK_DIR, 'frames', stage.id)
        fs.mkdirSync(stageDir, { recursive: true })
        await page.evaluate((cfg) => (window as any).__loadStage(cfg), stage)
        const baseA = stage.startAngle ?? -0.55
        for (let i = 0; i < stage.frames; i++) {
          const angle = baseA + (i / stage.frames) * Math.PI * 2.0
          await page.evaluate(
            (a, d, e, ty) => (window as any).__renderAngle(a, d, e, ty),
            angle,
            stage.dist,
            stage.elev,
            stage.targetY,
          )
          const fPath = path.join(stageDir, `f_${String(i).padStart(4, '0')}.png`)
          await page.screenshot({ path: fPath, type: 'png' })
        }
        ffmpeg(
          [
            '-framerate', String(stage.fps),
            '-i', path.join(stageDir, 'f_%04d.png'),
            '-t', String(stage.durationSec),
            '-vf', 'fps=24',
            '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
            path.join(WORK_DIR, 'clips', `${stage.id}.mp4`),
          ],
          `${stage.id}.mp4 (${stage.durationSec}s)`,
        )
      }

      // Render outro card
      await page.goto(`${baseUrl}/outro.html`, { waitUntil: 'networkidle0' })
      await page.screenshot({ path: outroPng, type: 'png' })
    },
    {
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-gpu-sandbox',
        '--use-gl=angle',
        '--use-angle=gl-egl',
        '--window-size=1280,720',
      ],
    },
  )

  // 3. Extract the 2 live Pascal Editor clips locked to their exact spoken windows
  //    109.45s -> 121.88s (12.43s): Inside Pascal Editor + Real SKU forging & 3D placement
  //    121.88s -> 137.52s (15.64s): Site-Built (16) sliders & CSI MasterFormat BOM CSV
  ffmpeg(
    [
      '-ss', '76', '-t', '12.43', '-i', EXISTING_LIVE_MP4,
      '-an', '-vf', 'scale=1280:720,fps=24',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
      path.join(WORK_DIR, 'clips', 'stage7_pascal_live.mp4'),
    ],
    'stage7_pascal_live.mp4 (12.43s)',
  )
  ffmpeg(
    [
      '-ss', '109', '-t', '15.64', '-i', EXISTING_LIVE_MP4,
      '-an', '-vf', 'scale=1280:720,fps=24',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
      path.join(WORK_DIR, 'clips', 'stage8_bom_live.mp4'),
    ],
    'stage8_bom_live.mp4 (15.64s)',
  )

  // 4. Outro clip (exact 15.82s window: 137.52s -> 153.34s)
  ffmpeg(
    [
      '-loop', '1', '-i', outroPng,
      '-t', '15.82',
      '-vf', 'fps=24',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
      path.join(WORK_DIR, 'clips', '99_outro.mp4'),
    ],
    '99_outro.mp4 (15.82s)',
  )

  // 5. Concat all clips into assets/demo-walkthrough-silent.mp4
  const clipOrder = [
    '00_intro.mp4',
    'stage1_jbox.mp4',
    'stage2_plumbing.mp4',
    'stage3_ducting.mp4',
    'stage4_equipment.mp4',
    'stage5_fenestration.mp4',
    'stage6_cabinetry.mp4',
    'stage7_pascal_live.mp4',
    'stage8_bom_live.mp4',
    '99_outro.mp4',
  ]
  const concatList = path.join(WORK_DIR, 'concat.txt')
  fs.writeFileSync(
    concatList,
    clipOrder.map((c) => `file '${path.join(WORK_DIR, 'clips', c)}'`).join('\n') + '\n',
  )
  ffmpeg(
    [
      '-f', 'concat', '-safe', '0', '-i', concatList,
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      OUT_SILENT,
    ],
    'concat -> demo-walkthrough-silent.mp4',
  )

  console.log(`Done: ${OUT_SILENT} (${(fs.statSync(OUT_SILENT).size / 1024 / 1024).toFixed(2)} MB)`)
} finally {
  server.close()
  fs.rmSync(WORK_DIR, { recursive: true, force: true })
}
