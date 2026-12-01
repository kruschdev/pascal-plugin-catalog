# Media Kit and Launch Package (`@kruschdev/pascal-plugin-catalog` + `@kruschdev/solidcraft-glb-forge`)

Ready-to-share narrated walkthrough video, high-resolution live Pascal Editor screenshots, `1280 x 640` OpenGraph hero banner, and launch copy for [`@kruschdev/pascal-plugin-catalog`](https://github.com/kruschdev/pascal-plugin-catalog) and [`@kruschdev/solidcraft-glb-forge`](https://github.com/kruschdev/solidcraft-glb-forge).

## Included Visual Assets

| Asset | Resolution / Format | Best Use |
|---|---|---|
| [`assets/social-preview.png`](https://github.com/kruschdev/pascal-plugin-catalog/releases/download/v0.2.0/social-preview.png) | `1280 x 640` PNG | GitHub Social Preview, OpenGraph card, LinkedIn/X link banner |
| [`assets/demo-walkthrough.mp4`](https://github.com/kruschdev/pascal-plugin-catalog/releases/download/v0.2.0/demo-walkthrough.mp4) | `1280 x 720` H.264 MP4 (narrated 48 kHz AAC + `+faststart`) | X video post, LinkedIn native video, YouTube, GitHub Release |
| [`assets/demo-walkthrough.gif`](https://github.com/kruschdev/pascal-plugin-catalog/releases/download/v0.2.0/demo-walkthrough.gif) | `640px` palette-optimized GIF | README preview, Reddit, Discord, Slack |
| [`assets/demo-cad-brep-code.png`](https://github.com/kruschdev/pascal-plugin-catalog/releases/download/v0.2.0/demo-cad-brep-code.png) | `1280 x 720` PNG | Parametric SolidCraft B-Rep CAD recipe code beside live 3D watertight `.glb` turntable |
| [`assets/demo-3d-live-forge.png`](https://github.com/kruschdev/pascal-plugin-catalog/releases/download/v0.2.0/demo-3d-live-forge.png) | `1280 x 720` PNG | Live Pascal Editor `+ Real SKU` forging panel & flush 3D garage hardware placement |
| [`assets/demo-procurement-bom.png`](https://github.com/kruschdev/pascal-plugin-catalog/releases/download/v0.2.0/demo-procurement-bom.png) | `1280 x 720` PNG | Live `Site-Built (16)` raw material takeoff & consolidated CSI MasterFormat BOM CSV |
| [`docs/WALKTHROUGH-SCRIPT.md`](./WALKTHROUGH-SCRIPT.md) | Markdown Script | Full narration script for Gemini 3.8 Flash TTS (`Charon`) |
| [`docs/ARTICLE.md`](./ARTICLE.md) | Full Engineering Article | Deep-dive technical article on Pascal Plugin Catalog + SolidCraft GLB Forge |

## Project Facts (Quick Reference)

- **Plugin Repository**: `https://github.com/kruschdev/pascal-plugin-catalog`
- **CAD Forge Engine**: `https://github.com/kruschdev/solidcraft-glb-forge`
- **npm Package**: `https://www.npmjs.com/package/@kruschdev/pascal-plugin-catalog` (`@kruschdev/pascal-plugin-catalog`)
- **License**: MIT (parametric SolidCraft B-Rep CAD geometry, zero third-party scraped meshes)
- **Host Compatibility**: Pascal Editor Plugin API v1 (`E-014`, `E-016`, `E-017`), zero upstream core changes required
- **Real-World Catalog**: `733` verified real-world manufacturer SKUs across `9` trades and `133` brands
- **Parametric B-Rep CAD Recipes**: `118` declarative B-Rep families (`102` manufactured product templates + `16` site-built construction assemblies with automatic raw-material takeoffs)
- **Zero-Bloat npm Architecture**: Ships typed SKU and recipe manifests while resolving `.glb` binaries at runtime from static `/assets/skus/`, Cloudflare R2/S3 CDNs, or the live local `solidcraft-glb-forge` HTTP Forge Bridge (`http://127.0.0.1:4895`), with grounded (`y = 0`) dimension-accurate proxy geometry while loading
- **Verification**: `36/36` catalog unit/audit/boundary tests (`598` assertions), `4/4` entry boundary gates (`.`, `./render`, `./catalog`, `./agent-tools`, `./agent-operations`), `tsc --noEmit` clean, compiled Node 22 ESM + Bun `dist/` build, plus `35/35` `solidcraft-glb-forge` tests

## Ready-to-Post Copy

### X / Twitter Launch Post (Attach `assets/demo-walkthrough.mp4`)

Introducing Pascal Plugin Catalog, powered by SolidCraft GLB Forge (`@kruschdev/pascal-plugin-catalog` + `solidcraft-glb-forge`).

Now that I finished the four-trade MEP suite (Structural, Plumbing, Electrical, and HVAC), I wanted to show how I actually make and ingest real-world 3D parametric B-Rep CAD models right inside Pascal and attach every part to a real manufacturer SKU.

Need an nVent Hoffman NEMA-1 steel J-box (`HOF-A1084SC`), a Charlotte Pipe 3-inch PVC sanitary tee (`CHR-PVC-STEE-3`) or Sioux Chief 8-port PEX manifold (`SC-PEX-MAN8`), a Master Flow 14x8-to-8 galvanized duct transition (`MF-TR-14X8-8`) or Imperial volume damper (`IMP-DMP-8IN`), or a Carrier condenser (`CAR-24ACC636`), Zehnder HRV (`ZEH-CA-Q350TR`), or custom furnace from Ferguson or Graybar? Pick from 733 verified SKUs across 133 brands, or open the + Real SKU tab, pick one of 118 SolidCraft B-Rep recipes, dial in exact millimeter specs, attach the real brand, MPN, and supply house, and compile a watertight .glb + .step model in half a second.

Every placed item flows straight into a live CSI MasterFormat procurement BOM with one-click CSV export, and site-built assemblies like cedar pergolas and LVL beams automatically explode into raw lumber, hardware, and fasteners. MIT open source with 8 pure Zod agent tools.

Plugin: https://github.com/kruschdev/pascal-plugin-catalog
Forge engine: https://github.com/kruschdev/solidcraft-glb-forge

### LinkedIn Post (Attach `assets/demo-walkthrough.mp4` or `assets/social-preview.png`)

Following up on my open-source Structural, Plumbing, Electrical, and HVAC plugins for Pascal Editor, today I am launching Pascal Plugin Catalog, powered by SolidCraft GLB Forge (`@kruschdev/pascal-plugin-catalog` + `solidcraft-glb-forge`).

One of the hardest problems in browser-based 3D architecture and BIM is getting accurate, watertight, dimensionally true building products into a scene without hand-modeling every single SKU or bloating the app with gigabytes of static meshes. I solved this by wiring Pascal Editor's Plugin API v1 directly to SolidCraft, an open-source parametric B-Rep CAD compiler.

Inside Pascal, you can drop verified real-world items straight into 3D and bind every single geometry node to a real manufacturer SKU and supply house. That covers everything from nVent Hoffman NEMA-1 steel J-boxes (`HOF-A1084SC`) and Halex EMT conduit bodies, to Charlotte Pipe PVC DWV fittings, Sioux Chief PEX manifolds, and Anvil ANSI steel pipe flanges, to Master Flow rectangular-to-round galvanized duct transitions, Imperial volume dampers, Carrier condensers, Zehnder ComfoAir HRVs, and custom furnaces or equipment specs registered directly from Ferguson, Graybar, CED, or Pro HVAC Supply.

Open the + Real SKU tab, choose from 118 parametric B-Rep CAD families, dial in exact millimeter dimensions, attach the Brand, MPN, supplier, and CSI division, and SolidCraft compiles and Three.js-verifies a watertight .glb and .step part on demand. For the 16 site-built assemblies like pergolas, decks, and framing bays, the plugin automatically explodes the 3D model into purchasable raw materials and rolls the whole building into a formula-safe CSI MasterFormat procurement BOM and CSV export.

Both the Pascal plugin (733 verified SKUs across 9 trades and 133 brands) and the SolidCraft GLB Forge engine are MIT open source with zero core changes required in Pascal.

Plugin repo: https://github.com/kruschdev/pascal-plugin-catalog
SolidCraft GLB Forge: https://github.com/kruschdev/solidcraft-glb-forge

### Pascal GitHub Discussions (`pascalorg/editor` -> `Show and tell`)

**Category**: `Show and tell` (`https://github.com/pascalorg/editor/discussions/categories/show-and-tell`)

**Title**: `MIT Parametric 3D B-Rep CAD Ingester & 733-SKU Real-World Catalog Plugin (@kruschdev/pascal-plugin-catalog + solidcraft-glb-forge)`

**Attachments to drag-and-drop into the GitHub Discussion editor**:
1. `assets/demo-walkthrough.mp4` (renders an inline native video player in GitHub Discussions)
2. `assets/demo-cad-brep-code.png`

**Body**:

I built a standalone, MIT-licensed **Parametric 3D B-Rep CAD Ingester and Real-World Manufacturer SKU Catalog** plugin for Pascal Editor (`@kruschdev/pascal-plugin-catalog`) paired with my open-source CAD compiler bridge (`solidcraft-glb-forge`), implementing Pascal's Plugin API v1 (`E-014`, `E-016`, `E-017`) with zero upstream core changes.

It lets you both drop verified real-world building products into a 3D Pascal scene and forge brand-new watertight `.glb` + `.step` CAD models live from parametric B-Rep recipes right inside the editor, with every manufactured part anchored to a real Brand, SKU/MPN, and supply house.

**Concrete MEP & Real-World SKU Examples Included**

- **Electrical J-Boxes, Conduit & Panels**: nVent Hoffman NEMA-1 steel junction boxes (`HOF-A1084SC`, `HOF-A16126SC` via `electrical-nema-box`), Halex 1/2"–1" LB EMT conduit bodies (`HLX-58607-LB34`), Leviton/RACO 1-gang steel duplex boxes (`LEV-5320-BOX`), and Square D / Siemens 100A–200A load centers.
- **Plumbing Pipe, Fittings & Manifolds**: Charlotte Pipe 1-1/2"–4" PVC SCH 40 DWV sanitary tees and long-sweep 90° elbows (`CHR-PVC-STEE-3`, `CHR-PVC-LS90-2`), Sioux Chief 6-port & 8-port copper-trunk PEX manifolds (`SC-PEX-MAN6`, `SC-PEX-MAN8`), NIBCO forged brass ball valves (`NIB-T585-70-1IN`), and Anvil Class 150 steel ANSI pipe flanges (`ANV-FLG-150-3` via Ferguson).
- **HVAC Ducting, Dampers, Condensers & HRVs**: Master Flow 10"×6"→6" & 14"×8"→8" rectangular-to-round galvanized duct transitions (`MF-TR-10X6-6`, `MF-TR-14X8-8`), Imperial 6"–8" inline volume balancing dampers (`IMP-DMP-8IN`), Hart & Cooley supply registers (`HC-672-12X6`), Carrier 3-ton inverter condensers (`CAR-24ACC636`), and Zehnder ComfoAir Q350 TR HRVs (`ZEH-CA-Q350TR`), plus live `+ Real SKU` ingestion for any furnace, air handler, or specialty SKU from your supply house.
- **Architectural, Fenestration & Site-Built Assemblies**: 733 total verified SKUs across 9 trades and 133 brands (Andersen/Pella/Marvin windows, Clopay + LiftMaster 3-part garage systems, cabinetry, lighting, EV chargers, surfaces) plus 16 site-built assemblies (cedar pergolas, decks, stud wall bays, LVL beams) that automatically explode into real purchasable raw materials in the CSI MasterFormat BOM CSV.

**How Real-SKU CAD Ingestion Works Inside Pascal (`+ Real SKU` / `catalog_register_real_sku`)**

1. Pick any of `118` declarative SolidCraft B-Rep CAD families (`102` manufactured templates + `16` site-built assemblies) in the left rail or via the `catalog_list_recipes` agent tool.
2. Dial in exact millimeter dimensions (`width_mm`, `height_mm`, `depth_mm`, port/collar diameters) and attach real manufacturer metadata (Brand, SKU/MPN, Supply House like Ferguson, Graybar, CED, Pro HVAC Supply, or Home Depot Pro, unit price, and CSI division).
3. Click **Save SKU, Forge & Place** (or call `catalog_register_real_sku`): `solidcraft-glb-forge` compiles a watertight `.glb` + `.step` solid, runs a Three.js `GLTFLoader` verification gate, persists the SKU to `data/skus/user-skus.json`, streams the mesh straight into Pascal's 3D scene, and adds the line item to the CSI Procurement BOM.

**Zero-Bloat Packaging & 8 Pure Zod Agent Tools**

Ships only typed manifests in npm while resolving `.glb` assets at runtime from static folders, R2/S3 CDNs, or the local Forge HTTP bridge (`127.0.0.1:4895`), with grounded (`y = 0`) proxy geometry while loading. Exposes `catalog_search_skus`, `catalog_place_sku`, `catalog_swap_sku`, `catalog_schedule_bom`, `catalog_configure_source`, `catalog_list_recipes`, `catalog_register_real_sku`, and `catalog_forge_custom_item`.

**Try it**

```bash
bun add @kruschdev/pascal-plugin-catalog
```

```ts
import { extendPluginDiscovery } from '@pascal-app/core'
import { registerEditorHostPanel, registerEditorHostView, registerPluginChatExtension } from '@pascal-app/editor'
import {
  catalogChatExtension,
  catalogHostPanel,
  catalogPlugin,
  catalogScheduleView,
} from '@kruschdev/pascal-plugin-catalog'

extendPluginDiscovery(async () => [catalogPlugin])
registerEditorHostPanel(catalogHostPanel)
registerEditorHostView(catalogScheduleView)
registerPluginChatExtension(catalogChatExtension)
```

Or run both repos locally (`36/36` catalog tests / `598` assertions + `35/35` forge tests):

```bash
git clone https://github.com/kruschdev/pascal-plugin-catalog.git
cd pascal-plugin-catalog && bun install && bun run check
```

Plugin Repo (MIT): https://github.com/kruschdev/pascal-plugin-catalog
SolidCraft Forge Repo (MIT): https://github.com/kruschdev/solidcraft-glb-forge

### Pascal Discord (`https://discord.gg/XRKsDcpqgS`)

Attach `assets/demo-walkthrough.mp4` or `assets/demo-walkthrough.gif`:

Hey everyone! After wrapping up my four MEP plugins, I wanted to share the open-source 3D CAD Ingester and Real-World SKU Catalog plugin I built for Pascal Editor (`@kruschdev/pascal-plugin-catalog` + `solidcraft-glb-forge`, MIT, Plugin API v1 with zero core changes).

It connects Pascal directly to SolidCraft's parametric B-Rep CAD engine so you can drop verified real-world parts into 3D and attach every model to a real manufacturer SKU and supply house: nVent Hoffman steel J-boxes, Charlotte Pipe PVC DWV fittings, Sioux Chief PEX manifolds, Master Flow rectangular-to-round duct transitions, Imperial dampers, Carrier condensers, Zehnder HRVs, or any custom furnace or fixture you register from Ferguson, Graybar, or Pro HVAC Supply. You get 733 verified SKUs across 9 trades and 133 brands, 118 parametric B-Rep recipes that compile watertight .glb + .step files on demand, 16 site-built assemblies that explode into raw lumber and hardware inside a live CSI MasterFormat BOM CSV, and 8 pure Zod agent tools.

Plugin (MIT): https://github.com/kruschdev/pascal-plugin-catalog
Forge engine (MIT): https://github.com/kruschdev/solidcraft-glb-forge

Would love feedback from anyone trying custom B-Rep recipes or supplier catalogs!

### OSArch Community (`https://community.osarch.org`)

**Title**: `Open-source MIT Parametric B-Rep CAD Ingester & 733-SKU Real-World Catalog Plugin for Pascal Editor`

**Body**:

I built and open-sourced `@kruschdev/pascal-plugin-catalog` and `solidcraft-glb-forge`, an MIT-licensed parametric B-Rep CAD forging bridge and real-world manufacturer SKU catalog for Pascal Editor (open-source browser-first 3D AECO editor on React Three Fiber and WebGPU).

Key architecture notes for OpenBIM / AECO builders:

- **Declarative B-Rep to glTF 2.0 + ISO 10303-21 STEP (`solidcraft-glb-forge`)**: Compiles `118` parametric B-Rep families (`102` manufactured + `16` site-built) and `733` real-world SKUs across `9` trades and `133` brands into verified watertight `.glb` and optional `.step` files, with Three.js `GLTFLoader` verification and a local CORS-enabled HTTP Forge Bridge (`127.0.0.1:4895`).
- **Zero-bloat runtime resolution (`./render` + `./catalog`)**: Keeps binary meshes out of npm while resolving `.glb` files at runtime from static paths, CDN buckets, or the local forge bridge, falling back cleanly to grounded (`y = 0`) dimension-accurate proxy geometry while streaming.
- **Grounded procurement & site-built material explosion**: Manufactured parts require real Brand, MPN, and supply-house provenance; site-built assemblies automatically explode into purchasable lumber, concrete, sheathing, insulation, structural steel, hardware, and fasteners in a CSI MasterFormat BOM with formula-safe CSV export.
- **Strict runtime boundary gates**: Verified across `.`, `./render` (editor-free), `./catalog` (framework-free), `./agent-tools` (Zod-only), and `./agent-operations` (headless), passing `36/36` catalog tests (`598` assertions) and `35/35` forge tests.

Plugin Repo: https://github.com/kruschdev/pascal-plugin-catalog
Forge Engine: https://github.com/kruschdev/solidcraft-glb-forge
