// @ts-nocheck
/**
 * Assembles the 1:1 Code-to-Visual Aymeric House GLB Forge + Pascal Catalog Launch Video
 * (1280x720 24fps H.264 + broadcast-normalized Gemini 3.8 Flash TTS Charon voiceover).
 *
 * Every described action is backed 1:1 on screen:
 *   - Real SolidCraft B-rep CAD code beside live 3D studio turntables
 *     (Clopay Carriage Garage Door, LiftMaster 87504-267 Belt-Drive Opener,
 *      LiftMaster 41A5034 UL 325 Side Photoelectric Safety Sensors)
 *   - Live frame-by-frame "+ Real SKU" interactive registration & flush placement
 *     directly onto Aymeric House Garage 2 (exterior + interior cutaway above the red car)
 *   - Live "Site-Built (16)" Cedar Pergola slider takeoff & poolside placement
 *   - Live Multi-Supplier + Exploded Raw-Materials CSI MasterFormat Procurement BOM
 *
 * Strictly uses `@krusch/toolkit/browser` `withBrowser` for overlays/outro and `ffmpeg` for muxing.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const REPO_ROOT = path.resolve(import.meta.dirname, '..')
const TOOLKIT_BROWSER = process.env.KRUSCH_TOOLKIT_BROWSER || '@krusch/toolkit/browser'
const { withBrowser } = await import(TOOLKIT_BROWSER)

const SCRATCH_DIR = process.env.DEMO_SCRATCH_DIR || path.join(REPO_ROOT, '.demo-scratch')
const SHOTS_DIR = path.join(SCRATCH_DIR, 'demo_shots')
const FRAMES_DIR = path.join(SCRATCH_DIR, 'demo_frames')
const WORK_DIR = path.join(SCRATCH_DIR, 'video_work')
const VO_WAV = path.join(WORK_DIR, 'vo.wav')
const VO_FAST_WAV = path.join(WORK_DIR, 'vo_fast.wav')
const OUT_MP4 = process.env.DEMO_OUT_MP4 || path.join(REPO_ROOT, 'assets', 'aymeric-house-glb-forge-demo.mp4')
const ARTIFACT_MP4 = process.env.DEMO_ARTIFACT_MP4 || ''
const TEMPO = 1.18

fs.mkdirSync(path.dirname(OUT_MP4), { recursive: true })
fs.mkdirSync(path.join(WORK_DIR, 'overlays'), { recursive: true })
fs.mkdirSync(path.join(WORK_DIR, 'clips'), { recursive: true })

function runFfmpeg(args: string[], label: string) {
  console.log(`[FFMPEG] ${label}`)
  execFileSync('ffmpeg', ['-nostdin', '-y', '-loglevel', 'error', ...args], {
    stdio: ['ignore', 'inherit', 'inherit'],
  })
}

function badgeHtml(opts: {
  pill: string
  color: string
  title: string
  sub: string
  chips?: string[]
  align?: 'left' | 'right'
}) {
  const pos = opts.align === 'right' ? 'right: 22px; align-items: flex-end;' : 'left: 22px; align-items: flex-start;'
  return `<!doctype html>
<html>
<head><meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1280px; height: 720px; background: transparent; overflow: hidden;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  .wrap {
    position: absolute; bottom: 18px; ${pos} max-width: 720px;
    display: flex; flex-direction: column; gap: 7px;
  }
  .bar {
    display: flex; align-items: center; gap: 11px;
    background: rgba(8, 12, 22, 0.93);
    border: 1px solid rgba(255,255,255,0.16);
    border-left: 4px solid ${opts.color};
    border-radius: 12px;
    padding: 10px 15px;
    box-shadow: 0 12px 28px rgba(0,0,0,0.68);
  }
  .pill {
    background: ${opts.color}24;
    color: ${opts.color};
    border: 1px solid ${opts.color}66;
    font-size: 10.5px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase;
    padding: 5px 9px; border-radius: 999px; white-space: nowrap;
  }
  .copy { display: flex; flex-direction: column; gap: 2px; }
  .title { color: #f8fafc; font-size: 15.5px; font-weight: 700; letter-spacing: -0.01em; }
  .sub { color: #cbd5e1; font-size: 12px; line-height: 1.3; }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .chip {
    background: rgba(8, 12, 22, 0.90);
    border: 1px solid rgba(56, 189, 248, 0.42);
    color: #7dd3fc; font-size: 11px; font-weight: 700;
    padding: 4px 9px; border-radius: 8px;
    box-shadow: 0 6px 16px rgba(0,0,0,0.5);
  }
</style>
</head>
<body>
  <div class="wrap">
    ${opts.chips?.length ? `<div class="chips">${opts.chips.map((c) => `<div class="chip">${c}</div>`).join('')}</div>` : ''}
    <div class="bar">
      <div class="pill">${opts.pill}</div>
      <div class="copy">
        <div class="title">${opts.title}</div>
        <div class="sub">${opts.sub}</div>
      </div>
    </div>
  </div>
</body>
</html>`
}

function outroCardHtml() {
  return `<!doctype html>
<html>
<head><meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1280px; height: 720px;
    background: radial-gradient(circle at 25% 20%, #10203a 0%, #070b14 65%);
    color: #f8fafc;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    display: flex; flex-direction: column; justify-content: center; align-items: center;
    padding: 48px; gap: 28px;
  }
  .kicker {
    padding: 6px 14px; border-radius: 999px;
    background: rgba(45,212,191,0.16); border: 1px solid rgba(45,212,191,0.5);
    color: #5eead4; font-size: 13px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase;
  }
  h1 { font-size: 45px; font-weight: 800; letter-spacing: -0.03em; text-align: center; line-height: 1.12; }
  .cards { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; width: 920px; }
  .card {
    background: rgba(15, 23, 42, 0.82); border: 1px solid rgba(148,163,184,0.22);
    border-radius: 14px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px;
  }
  .top { display: flex; justify-content: space-between; align-items: center; }
  .name { font-size: 17px; font-weight: 700; color: #f8fafc; font-family: ui-monospace, monospace; }
  .lic {
    font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 6px;
    background: rgba(74,222,128,0.16); color: #4ade80; border: 1px solid rgba(74,222,128,0.4);
  }
  .desc { font-size: 13.5px; color: #94a3b8; line-height: 1.35; }
  .footer { font-size: 15px; color: #7dd3fc; font-weight: 600; font-family: ui-monospace, monospace; }
</style>
</head>
<body>
  <div class="kicker">100% Open-Source 1:1 Code-to-Visual 3D Building &amp; CAD Stack</div>
  <h1>Real SKUs From Any Supply House +<br/>Site-Built Raw Material Takeoffs</h1>
  <div class="cards">
    <div class="card">
      <div class="top"><span class="name">pascalorg/editor</span><span class="lic">MIT</span></div>
      <div class="desc">Open-source 3D architectural editor &amp; Plugin API v1 host running Aymeric House</div>
    </div>
    <div class="card">
      <div class="top"><span class="name">tangency-labs/solidcraft</span><span class="lic">MIT / Apache-2.0</span></div>
      <div class="desc">Parametric B-rep solid modeling kernel compiling watertight .glb &amp; .step geometry</div>
    </div>
    <div class="card">
      <div class="top"><span class="name">@kruschdev/pascal-plugin-catalog</span><span class="lic">MIT</span></div>
      <div class="desc">606+ SKUs, + Real SKU (any supplier), Site-Built (16) raw materials &amp; CSI BOM CSV</div>
    </div>
    <div class="card">
      <div class="top"><span class="name">@kruschdev/solidcraft-glb-forge</span><span class="lic">MIT</span></div>
      <div class="desc">9-trade 92-family B-rep forge, POST /api/skus/register persistence &amp; live HTTP bridge</div>
    </div>
  </div>
  <div class="footer">github.com/kruschdev · Zero Fake Products · True 1:1 Code-to-Visual 3D CAD</div>
</body>
</html>`
}

// 1. Render transparent lower-third badges + outro card via hardware Chrome
const overlaysDir = path.join(WORK_DIR, 'overlays')
await withBrowser(
  async (browser: any) => {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 })

    const badges = [
      {
        name: 'b1-intro',
        html: badgeHtml({
          pill: 'LIVE IN PASCAL · MIT',
          color: '#38bdf8',
          title: 'Aymeric House: True 1:1 Code-to-Visual 3D CAD',
          sub: 'Every object compiled from parametric SolidCraft B-rep code and placed directly on the house',
          chips: ['Pascal Editor (MIT)', 'SolidCraft CAD (MIT / Apache-2.0)'],
          align: 'left',
        }),
      },
      {
        name: 'b3-place-door',
        html: badgeHtml({
          pill: '+ REAL SKU · GARAGE 2',
          color: '#4ade80',
          title: 'Register & Mount Clopay CLO-GD40-1108 Carriage Door',
          sub: 'Pro Garage Door Supply ($2,190) -> 3450 x 2400 mm door snaps flush into Garage 2 opening',
          chips: ['X=6.85, Z=-11.95, Rot=180°', 'Watertight B-Rep .glb'],
          align: 'right',
        }),
      },
      {
        name: 'b4-garage-ext',
        html: badgeHtml({
          pill: 'GARAGE 2 · EXTERIOR',
          color: '#38bdf8',
          title: 'Clopay Coachman 11x8 Mounted Flush in Exterior Stucco Wall',
          sub: '4 insulated carriage sections, 4 glass transom lites, forged strap hinges & handles',
          chips: ['Zero Proxy Boxes', 'Real Millimeter Fit'],
          align: 'left',
        }),
      },
      {
        name: 'b7-place-opener-sensors',
        html: badgeHtml({
          pill: '+ REAL SKU · OVERHEAD DOOR SUPPLY',
          color: '#4ade80',
          title: 'Mount LiftMaster 87504-267 Opener + 41A5034 Side Sensors',
          sub: 'Belt-drive T-rail, J-arm & tracks above red car + UL 325 reversing sensors 6" AFF on both jambs',
          chips: ['LM-87504-267 ($599)', 'LM-41A5034 ($68)'],
          align: 'right',
        }),
      },
      {
        name: 'b8-garage-int',
        html: badgeHtml({
          pill: 'GARAGE 2 · 3-PART SYSTEM',
          color: '#2dd4bf',
          title: 'Door + Overhead Belt-Drive Opener + Both Side Safety Sensors',
          sub: 'Interior cutaway orbit inside Aymeric House Garage 2: torsion tracks, dual LEDs, J-arm & jamb sensors',
          chips: ['Clopay Carriage Door', 'LiftMaster Belt-Drive Opener', 'Left & Right UL 325 Sensors'],
          align: 'left',
        }),
      },
      {
        name: 'b9-site-built',
        html: badgeHtml({
          pill: 'SITE-BUILT · 16 ASSEMBLIES',
          color: '#2dd4bf',
          title: 'Western Red Cedar Pergola Explodes Into 7 Real Material SKUs',
          sub: 'Drag width/depth sliders -> live Cedar, Simpson Strong-Tie & GRK takeoff -> place on poolside patio',
          chips: ['Live Slider Recalc', 'Zero Generic $0 Placeholders'],
          align: 'right',
        }),
      },
      {
        name: 'b10-bom',
        html: badgeHtml({
          pill: 'CSI PROCUREMENT BOM',
          color: '#fbbf24',
          title: 'Multi-Supplier Garage System + Site-Built Raw Materials in One Schedule',
          sub: 'Clopay (Pro Garage Door) + LiftMaster (Overhead Door) + 7 Cedar, Simpson & GRK lines -> CSV',
          chips: ['CSI MasterFormat', 'Formula-Safe CSV Export'],
          align: 'right',
        }),
      },
    ]

    for (const b of badges) {
      await page.setContent(b.html, { waitUntil: 'load' })
      await page.screenshot({ path: path.join(overlaysDir, `${b.name}.png`), omitBackground: true })
    }

    await page.setContent(outroCardHtml(), { waitUntil: 'load' })
    await page.screenshot({ path: path.join(overlaysDir, 'outro-card.png') })
  },
  { headless: true, maxLifetimeMs: 60_000 },
)

// 2. Time-compress voiceover cleanly at 1.18x natural crisp broadcast pacing
runFfmpeg(
  ['-i', VO_WAV, '-filter:a', `atempo=${TEMPO},loudnorm=I=-16:TP=-1.5:LRA=11`, '-ar', '48000', VO_FAST_WAV],
  'prepare broadcast-paced voiceover',
)
const audDur = Number(
  execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', VO_FAST_WAV], {
    encoding: 'utf8',
  }).trim(),
)

const clipsDir = path.join(WORK_DIR, 'clips')
const scale1280 = 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=#070b14,setsar=1'

function buildSeqClip(seqDir: string, outPath: string, durationSec: number, overlayPng?: string) {
  const frames = fs.readdirSync(seqDir).filter((f) => f.endsWith('.jpg') || f.endsWith('.png')).sort()
  if (frames.length === 0) throw new Error(`No frames in ${seqDir}`)
  const ext = frames[0].endsWith('.jpg') ? 'jpg' : 'png'
  const subDir = path.join(WORK_DIR, `seq_${path.basename(outPath, '.mp4')}`)
  fs.rmSync(subDir, { recursive: true, force: true })
  fs.mkdirSync(subDir, { recursive: true })
  frames.forEach((f, idx) => {
    fs.copyFileSync(path.join(seqDir, f), path.join(subDir, `f_${String(idx).padStart(4, '0')}.${ext}`))
  })
  const srcFps = Math.max(1.2, frames.length / durationSec)
  const inputs = ['-framerate', srcFps.toFixed(4), '-i', path.join(subDir, `f_%04d.${ext}`)]
  let filter = `[0:v]${scale1280},fps=24`
  if (overlayPng) {
    inputs.push('-loop', '1', '-i', overlayPng)
    filter += `[base];[base][1:v]overlay=0:0:shortest=1[v]`
  } else {
    filter += `[v]`
  }
  runFfmpeg(
    [...inputs, '-filter_complex', filter, '-map', '[v]', '-t', durationSec.toFixed(2), '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', outPath],
    `${path.basename(outPath)} (${frames.length}f -> ${durationSec.toFixed(2)}s)`,
  )
}

function buildStillClip(imgPath: string, outPath: string, durationSec: number, overlayPng?: string, zoomDelta = 0.025) {
  const totalFrames = Math.max(24, Math.round(durationSec * 24))
  const inputs = ['-loop', '1', '-i', imgPath]
  const zp =
    zoomDelta > 0
      ? `scale=1600:900,zoompan=z='1+${zoomDelta.toFixed(4)}*(on/${totalFrames})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=1280x720:fps=24,setsar=1`
      : `${scale1280},fps=24`
  let filter = `[0:v]${zp}`
  if (overlayPng) {
    inputs.push('-loop', '1', '-i', overlayPng)
    filter += `[base];[base][1:v]overlay=0:0:shortest=1[v]`
  } else {
    filter += `[v]`
  }
  runFfmpeg(
    [...inputs, '-filter_complex', filter, '-map', '[v]', '-t', durationSec.toFixed(2), '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', outPath],
    `${path.basename(outPath)} (${durationSec.toFixed(2)}s)`,
  )
}

// Exact chapter durations locked 1:1 to vo.wav paragraph silence boundaries / TEMPO (1.18x)
const s = (origSec: number) => Number((origSec / TEMPO).toFixed(2))

const c1 = path.join(clipsDir, '01_intro_orbit.mp4')
const c2 = path.join(clipsDir, '02_cad_garage_door.mp4')
const c3 = path.join(clipsDir, '03_action_place_door.mp4')
const c4 = path.join(clipsDir, '04_orbit_garage_exterior.mp4')
const c5 = path.join(clipsDir, '05_cad_garage_opener.mp4')
const c6 = path.join(clipsDir, '06_cad_garage_sensors.mp4')
const c7 = path.join(clipsDir, '07_action_place_opener_sensors.mp4')
const c8 = path.join(clipsDir, '08_orbit_garage_interior.mp4')
const c9 = path.join(clipsDir, '09_action_site_built_pergola.mp4')
const c10 = path.join(clipsDir, '10_live_bom.mp4')
const c11 = path.join(clipsDir, '11_outro.mp4')

buildSeqClip(path.join(FRAMES_DIR, 'orbit-intro'), c1, s(14.0), path.join(overlaysDir, 'b1-intro.png'))
buildSeqClip(path.join(FRAMES_DIR, 'cad-garage-door'), c2, s(19.0))
buildSeqClip(path.join(FRAMES_DIR, 'action-place-garage-door'), c3, s(11.2), path.join(overlaysDir, 'b3-place-door.png'))
buildSeqClip(path.join(FRAMES_DIR, 'orbit-garage-exterior'), c4, s(10.4), path.join(overlaysDir, 'b4-garage-ext.png'))
buildSeqClip(path.join(FRAMES_DIR, 'cad-garage-opener'), c5, s(13.9))
buildSeqClip(path.join(FRAMES_DIR, 'cad-garage-sensors'), c6, s(15.7))
buildSeqClip(path.join(FRAMES_DIR, 'action-place-opener-and-sensors'), c7, s(19.4), path.join(overlaysDir, 'b7-place-opener-sensors.png'))
buildSeqClip(path.join(FRAMES_DIR, 'orbit-garage-interior'), c8, s(18.6), path.join(overlaysDir, 'b8-garage-int.png'))
buildSeqClip(path.join(FRAMES_DIR, 'action-site-built-pergola'), c9, s(11.7), path.join(overlaysDir, 'b9-site-built.png'))
buildStillClip(path.join(SHOTS_DIR, '06-live-bom-schedule.png'), c10, s(18.3), path.join(overlaysDir, 'b10-bom.png'), 0.02)
buildStillClip(path.join(overlaysDir, 'outro-card.png'), c11, s(10.8), undefined, 0)

const allClips = [c1, c2, c3, c4, c5, c6, c7, c8, c9, c10, c11]
const concatList = path.join(WORK_DIR, 'concat.txt')
fs.writeFileSync(concatList, allClips.map((p) => `file '${p}'`).join('\n') + '\n')

const silentMp4 = path.join(WORK_DIR, 'silent.mp4')
runFfmpeg(['-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', silentMp4], 'concat silent video')

const vidDur = Number(
  execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', silentMp4], {
    encoding: 'utf8',
  }).trim(),
)
const targetDur = Math.max(vidDur, audDur + 0.6)
const ptsScale = Math.max(1.0, targetDur / vidDur)
console.log(`[MUX] Video=${vidDur.toFixed(2)}s | Audio=${audDur.toFixed(2)}s | Target=${targetDur.toFixed(2)}s | ptsScale=${ptsScale.toFixed(4)}`)

runFfmpeg(
  [
    '-i', silentMp4,
    '-i', VO_FAST_WAV,
    '-filter_complex', `[0:v]setpts=${ptsScale.toFixed(4)}*PTS,fps=24[v]`,
    '-map', '[v]',
    '-map', '1:a',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-t', targetDur.toFixed(2),
    '-movflags', '+faststart',
    OUT_MP4,
  ],
  'mux final broadcast MP4',
)

if (ARTIFACT_MP4) fs.copyFileSync(OUT_MP4, ARTIFACT_MP4)
const sizeMb = (fs.statSync(OUT_MP4).size / (1024 * 1024)).toFixed(2)
console.log(`[DONE] Rendered ${OUT_MP4} (${sizeMb} MB)${ARTIFACT_MP4 ? ` & copied to ${ARTIFACT_MP4}` : ''}`)
