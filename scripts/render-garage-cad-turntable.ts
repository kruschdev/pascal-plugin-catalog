// @ts-nocheck
/**
 * Renders real hardware-EGL Three.js WebGL 1:1 Code-to-Visual 3D CAD turntable footage
 * of our freshly forged Garage Door System `.glb` models:
 *   1. Clopay Carriage Garage Door (`door-garage-sectional`, exterior + interior tracks & torsion springs)
 *   2. LiftMaster 87504-267 Belt-Drive Smart Opener (`door-garage-opener`, T-rail, J-arm, motor head, LEDs, overhead tracks)
 *   3. LiftMaster 41A5034 UL 325 Safety Reversing Sensors (`door-garage-safety-sensors`, Left Amber + Right Green 6" AFF)
 *
 * Uses `@krusch/toolkit/browser` `withBrowser` with hardware EGL (`--use-angle=gl-egl`).
 */
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const REPO_ROOT = path.resolve(import.meta.dirname, '..')
const TOOLKIT_BROWSER = process.env.KRUSCH_TOOLKIT_BROWSER || '@krusch/toolkit/browser'
const { withBrowser } = await import(TOOLKIT_BROWSER)

const SCRATCH_DIR = process.env.DEMO_SCRATCH_DIR || path.join(REPO_ROOT, '.demo-scratch')
const GARAGE_CAD_DIR = path.join(SCRATCH_DIR, 'garage_cad')
const FRAMES_ROOT = path.join(SCRATCH_DIR, 'demo_frames')
const THREE_DIR = path.join(REPO_ROOT, 'node_modules', 'three')

// Tiny local static server serving three.js ES modules + freshly forged .glb files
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
  let full: string | null = null
  if (urlPath.startsWith('/three/')) {
    const rel = path.normalize(urlPath.slice('/three/'.length)).replace(/^(\.\.(\/|\\|$))+/, '')
    full = path.join(THREE_DIR, rel)
  } else if (urlPath.startsWith('/cad/')) {
    const rel = path.basename(urlPath.slice('/cad/'.length))
    full = path.join(GARAGE_CAD_DIR, rel)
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
    width: 1600px; height: 900px; overflow: hidden;
    background: #070b14; color: #f8fafc;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  .layout { display: grid; grid-template-columns: 560px 1fr; width: 1600px; height: 900px; }
  .code-pane {
    background: linear-gradient(180deg, #0b1120 0%, #090e1a 100%);
    border-right: 1px solid rgba(148,163,184,0.22);
    padding: 24px 22px 110px 22px;
    display: flex; flex-direction: column; gap: 14px;
  }
  .kicker {
    display: inline-flex; align-items: center; gap: 8px; align-self: flex-start;
    padding: 5px 12px; border-radius: 999px;
    background: rgba(56,189,248,0.16); border: 1px solid rgba(56,189,248,0.45);
    color: #7dd3fc; font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase;
  }
  .title { font-size: 22px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.2; }
  .meta { font-size: 12.5px; color: #94a3b8; line-height: 1.4; }
  .code-box {
    flex: 1; background: #060913; border: 1px solid rgba(148,163,184,0.2);
    border-radius: 12px; padding: 14px 16px;
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;
    font-size: 12px; line-height: 1.55; color: #e2e8f0;
    white-space: pre-wrap; overflow: hidden;
  }
  .kw { color: #38bdf8; font-weight: 700; }
  .str { color: #4ade80; }
  .num { color: #fbbf24; }
  .cm { color: #64748b; }
  .stats {
    display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;
  }
  .stat {
    background: rgba(15,23,42,0.85); border: 1px solid rgba(148,163,184,0.18);
    border-radius: 8px; padding: 8px 10px;
  }
  .stat-k { font-size: 10px; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.06em; }
  .stat-v { font-size: 14px; font-weight: 800; color: #4ade80; margin-top: 2px; font-family: ui-monospace, monospace; }
  .view-pane { position: relative; background: radial-gradient(circle at 50% 35%, #162238 0%, #090d17 75%); }
  canvas { display: block; width: 100%; height: 100%; }
  .hud {
    position: absolute; top: 18px; right: 18px; display: flex; flex-direction: column; gap: 8px; align-items: flex-end;
  }
  .tag {
    background: rgba(8,12,22,0.88); border: 1px solid rgba(56,189,248,0.45);
    color: #e2e8f0; font-size: 12px; font-weight: 700; padding: 6px 12px; border-radius: 8px;
  }
  .tag.active { border-color: #4ade80; color: #86efac; }
  .tag.amber { border-color: #f59e0b; color: #fde68a; }
</style>
</head>
<body>
<div class="layout">
  <div class="code-pane">
    <div class="kicker" id="kicker">SOLIDCRAFT B-REP CAD · 1:1 CODE TO 3D</div>
    <div class="title" id="title">Garage Door System Assembly</div>
    <div class="meta" id="meta">Watertight SolidCraft B-rep geometry verified via Three.js GLTFLoader</div>
    <div class="code-box" id="code"></div>
    <div class="stats">
      <div class="stat"><div class="stat-k">SKU / Brand</div><div class="stat-v" id="s-sku">CLO-GD40</div></div>
      <div class="stat"><div class="stat-k">GLB / Tris</div><div class="stat-v" id="s-tris">51.9 KB · 480</div></div>
      <div class="stat"><div class="stat-k">Dimensions</div><div class="stat-v" id="s-dims">3.59×2.55m</div></div>
    </div>
  </div>
  <div class="view-pane" id="vp">
    <div class="hud">
      <div class="tag active" id="hud-door">✓ Clopay Insulated Carriage Door + Torsion Springs</div>
      <div class="tag" id="hud-opener" style="opacity:0.35">○ LiftMaster 87504-267 Belt-Drive Opener &amp; J-Arm</div>
      <div class="tag amber" id="hud-sensors" style="opacity:0.35">○ LiftMaster 41A5034 UL 325 Side Safety Sensors (6&quot; AFF)</div>
    </div>
  </div>
</div>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const vp = document.getElementById('vp');
const w = 1040, h = 900;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(w, h);
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.enabled = true;
vp.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0c1322');

const camera = new THREE.PerspectiveCamera(36, w / h, 0.05, 80);

// Crisp 3-point studio lighting + floor grid
scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.35));
const key = new THREE.DirectionalLight(0xffffff, 2.2);
key.position.set(6, 9, 7);
key.castShadow = true;
scene.add(key);
const fill = new THREE.DirectionalLight(0x93c5fd, 1.15);
fill.position.set(-7, 5, -6);
scene.add(fill);
const rim = new THREE.DirectionalLight(0xfef3c7, 0.9);
rim.position.set(2, 4, -8);
scene.add(rim);

const grid = new THREE.GridHelper(10, 20, 0x38bdf8, 0x1e293b);
grid.position.y = 0.001;
scene.add(grid);

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(14, 14),
  new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, metalness: 0.08 })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

// Subtle dashed infrared beam visualization line ONLY when sensors stage is active (real 6" AFF alignment)
const beamGeo = new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(-1.75, 0.152, -0.14),
  new THREE.Vector3(1.75, 0.152, -0.14),
]);
const beamMat = new THREE.LineDashedMaterial({ color: 0x22c55e, dashSize: 0.08, gapSize: 0.05, transparent: true, opacity: 0.85 });
const beamLine = new THREE.Line(beamGeo, beamMat);
beamLine.computeLineDistances();
beamLine.visible = false;
scene.add(beamLine);

const loader = new GLTFLoader();
const assembly = new THREE.Group();
scene.add(assembly);

const [doorGltf, openerGltf, sensorsGltf] = await Promise.all([
  loader.loadAsync('/cad/garage-door-3450x2400.glb'),
  loader.loadAsync('/cad/garage-opener-3450.glb'),
  loader.loadAsync('/cad/garage-sensors-3450.glb'),
]);

// Align all 3 centered B-rep GLBs on the exact garage threshold datum (z = 0)
// SolidCraft +Y (interior) maps to glTF -Z!
const doorGroup = doorGltf.scene;
doorGroup.position.set(0, 0, -0.046);
assembly.add(doorGroup);

const openerGroup = openerGltf.scene;
openerGroup.position.set(0, 0, -1.7105);
openerGroup.visible = false;
assembly.add(openerGroup);

const sensorsGroup = sensorsGltf.scene;
sensorsGroup.position.set(0, 0, -0.095);
sensorsGroup.visible = false;
assembly.add(sensorsGroup);

window.__setStage = (cfg) => {
  doorGroup.visible = cfg.showDoor;
  openerGroup.visible = cfg.showOpener;
  sensorsGroup.visible = cfg.showSensors;
  beamLine.visible = Boolean(cfg.showBeam);

  document.getElementById('kicker').textContent = cfg.kicker;
  document.getElementById('title').textContent = cfg.title;
  document.getElementById('meta').textContent = cfg.meta;
  document.getElementById('code').innerHTML = cfg.codeHtml;
  document.getElementById('s-sku').textContent = cfg.sku;
  document.getElementById('s-tris').textContent = cfg.tris;
  document.getElementById('s-dims').textContent = cfg.dims;

  const hDoor = document.getElementById('hud-door');
  const hOp = document.getElementById('hud-opener');
  const hSen = document.getElementById('hud-sensors');
  hDoor.style.opacity = cfg.showDoor ? '1' : '0.35';
  hOp.style.opacity = cfg.showOpener ? '1' : '0.35';
  hOp.textContent = cfg.showOpener ? '✓ LiftMaster 87504-267 Belt-Drive Opener & J-Arm' : '○ LiftMaster 87504-267 Belt-Drive Opener & J-Arm';
  hOp.classList.toggle('active', cfg.showOpener);
  hSen.style.opacity = cfg.showSensors ? '1' : '0.35';
  hSen.textContent = cfg.showSensors ? '✓ LiftMaster 41A5034 UL 325 Side Safety Sensors (6" AFF)' : '○ LiftMaster 41A5034 UL 325 Side Safety Sensors (6" AFF)';

  camera.position.set(cfg.cam[0], cfg.cam[1], cfg.cam[2]);
  camera.lookAt(cfg.target[0], cfg.target[1], cfg.target[2]);
  renderer.render(scene, camera);
};

window.__ready = true;
</script>
</body>
</html>`
}

const CODE_DOOR = `<span class="cm">// solidcraft-glb-forge/src/recipes/fenestration.js</span>
<span class="kw">export const</span> doorGarageSectionalRecipe = {
  id: <span class="str">'door-garage-sectional'</span>,
  codeRef: <span class="str">'DASMA 108 / IRC R309'</span>,
  params: {
    door_w: <span class="num">3450</span>,   <span class="cm">// Aymeric Garage 2 width (mm)</span>
    door_h: <span class="num">2400</span>,   <span class="cm">// Opening height (mm)</span>
    sections: <span class="num">4</span>,    <span class="cm">// Insulated steel carriage panels</span>
  },
  <span class="cm">// Compiles watertight B-rep solids:</span>
  <span class="cm">//  • 4 carriage panels + 4 top glass lites</span>
  <span class="cm">//  • Matte-black strap hinges &amp; handles</span>
  <span class="cm">//  • Interior galvanized vertical tracks</span>
  <span class="cm">//  • Torsion shaft, dual springs &amp; cable drums</span>
}`

const CODE_OPENER = `<span class="cm">// POST /api/skus/register -> LiftMaster 87504-267</span>
<span class="kw">export const</span> doorGarageOpenerRecipe = {
  id: <span class="str">'door-garage-opener'</span>,
  sku: <span class="str">'LM-87504-267'</span>,
  supplier: <span class="str">'Overhead Door Supply'</span>,
  params: {
    door_w: <span class="num">3450</span>,   <span class="cm">// Overhead horizontal tracks</span>
    door_h: <span class="num">2400</span>,   <span class="cm">// J-arm &amp; header bracket</span>
    rail_len: <span class="num">3050</span>, <span class="cm">// Belt-drive steel T-rail</span>
    mount_h: <span class="num">2580</span>,  <span class="cm">// Ceiling hanger struts</span>
  },
  <span class="cm">// Watertight B-rep opener assembly:</span>
  <span class="cm">//  • Dual-LED ceiling motor powerhead + camera</span>
  <span class="cm">//  • Trolley carriage, curved J-arm &amp; red release</span>
}`

const CODE_SENSORS = `<span class="cm">// POST /api/skus/register -> LiftMaster 41A5034</span>
<span class="kw">export const</span> doorGarageSafetySensorsRecipe = {
  id: <span class="str">'door-garage-safety-sensors'</span>,
  sku: <span class="str">'LM-41A5034'</span>,
  codeRef: <span class="str">'UL 325 §31.1 (Max 6" AFF)'</span>,
  params: {
    opening_w: <span class="num">3450</span>, <span class="cm">// Symmetrical Left + Right</span>
    mount_h: <span class="num">152</span>,    <span class="cm">// Exactly 6" above slab</span>
    jamb_offset: <span class="num">70</span>, <span class="cm">// Track C-bracket mount</span>
  },
  <span class="cm">// Watertight B-rep safety sensor pair:</span>
  <span class="cm">//  • Left Amber IR Emitter + Right Green Receiver</span>
  <span class="cm">//  • UL 325 caution brackets + jamb conduit</span>
}`

await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
const port = (server.address() as any).port
const baseUrl = `http://127.0.0.1:${port}`

try {
  await withBrowser(
    async (browser: any) => {
      const page = await browser.newPage()
      await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 })
      await page.goto(`${baseUrl}/viewer.html`, { waitUntil: 'networkidle0', timeout: 30000 })
      await page.waitForFunction(() => (window as any).__ready === true, { timeout: 20000 })

      const renderSeq = async (dirName: string, count: number, fn: (t: number) => any) => {
        const dir = path.join(FRAMES_ROOT, dirName)
        fs.rmSync(dir, { recursive: true, force: true })
        fs.mkdirSync(dir, { recursive: true })
        for (let i = 0; i < count; i++) {
          const t = count <= 1 ? 0 : i / (count - 1)
          const cfg = fn(t)
          await page.evaluate((c: any) => (window as any).__setStage(c), cfg)
          await page.screenshot({ path: path.join(dir, `frame_${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 })
        }
        console.log(`[CAD-TURNTABLE] Rendered ${count} frames -> ${dir}`)
      }

      // 1. Garage Door Turntable: smooth orbit from exterior carriage front (+Z) around to interior tracks & torsion springs (-Z)!
      await renderSeq('cad-garage-door', 42, (t) => {
        const angle = -0.35 + t * 2.85 // front-left exterior -> right interior showing tracks & torsion shaft!
        const rad = 5.4
        return {
          showDoor: true,
          showOpener: false,
          showSensors: false,
          showBeam: false,
          kicker: 'STEP 1 · SOLIDCRAFT B-REP CAD -> CLOPAY GARAGE DOOR',
          title: 'Clopay 11×8 Insulated Carriage Garage Door',
          meta: 'Exterior glass transom lites & strap hinges + interior steel jamb tracks & torsion spring shaft',
          codeHtml: CODE_DOOR,
          sku: 'CLO-GD40-1108',
          tris: '51.9 KB · 480',
          dims: '3.59×2.55m',
          cam: [Math.sin(angle) * rad, 1.85 + Math.sin(t * Math.PI) * 0.45, Math.cos(angle) * rad],
          target: [0, 1.25, -0.05],
        }
      })

      // 2. Garage Door Opener Reveal: interior 3/4 sweep showing ceiling LiftMaster 87504-267 motor head, T-rail, J-arm & horizontal tracks!
      await renderSeq('cad-garage-opener', 42, (t) => {
        const angle = 2.05 + t * 1.45 // sweeping right-rear to left-rear inside garage
        const rad = 5.6
        return {
          showDoor: true,
          showOpener: true,
          showSensors: false,
          showBeam: false,
          kicker: 'STEP 2 · + REAL SKU (OVERHEAD DOOR SUPPLY) -> BELT-DRIVE OPENER',
          title: 'LiftMaster 87504-267 Smart Belt-Drive Opener',
          meta: 'Ceiling motor head w/ dual LED lenses, T-rail, trolley, curved J-arm, red release & overhead tracks',
          codeHtml: CODE_OPENER,
          sku: 'LM-87504-267',
          tris: '30.3 KB · 276',
          dims: '3.55×3.34m',
          cam: [Math.sin(angle) * rad, 2.35 - t * 0.25, -1.55 + Math.cos(angle) * rad],
          target: [0, 1.85, -1.45],
        }
      })

      // 3. Safety Sensors Close-Up Sweep: sweeps across BOTH sides at 6" AFF highlighting Left Amber Sender & Right Green Receiver!
      await renderSeq('cad-garage-sensors', 42, (t) => {
        // Sweep from left sender close-up across full opening to right receiver close-up, then pull back to full system
        let cam: [number, number, number]
        let target: [number, number, number]
        if (t < 0.65) {
          const u = t / 0.65
          const x = -2.35 + u * 4.7
          cam = [x, 0.58, -1.85]
          target = [x * 0.72, 0.22, -0.1]
        } else {
          const u = (t - 0.65) / 0.35
          const ease = u * u * (3 - 2 * u)
          cam = [2.35 + ease * 1.65, 0.58 + ease * 1.62, -1.85 - ease * 3.1]
          target = [1.7 * (1 - ease), 0.22 + ease * 1.28, -0.1 - ease * 1.15]
        }
        return {
          showDoor: true,
          showOpener: true,
          showSensors: true,
          showBeam: true,
          kicker: 'STEP 3 · + REAL SKU (UL 325) -> SIDE PHOTOELECTRIC SENSORS',
          title: 'LiftMaster 41A5034 Safety Reversing Sensors',
          meta: 'Left Amber Emitter + Right Green Receiver mounted 6" (152 mm) above garage floor on both tracks',
          codeHtml: CODE_SENSORS,
          sku: 'LM-41A5034',
          tris: '16.5 KB · 144',
          dims: '3.70×1.20m',
          cam,
          target,
        }
      })
    },
    {
      headless: true,
      maxLifetimeMs: 120_000,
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
  server.closeAllConnections?.()
  await new Promise((r) => server.close(r))
}
