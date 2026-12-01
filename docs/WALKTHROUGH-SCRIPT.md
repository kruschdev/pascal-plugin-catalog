# Launch Walkthrough Script (`@kruschdev/pascal-plugin-catalog`, Powered by SolidCraft GLB Forge)

> Target length: ~2m 35s (`1280 x 720`, `24fps` H.264 + `48 kHz` broadcast-normalized AAC).
> Voice: `Charon` (`gemini-3.8-flash-tts`), calm singular first-person engineering walkthrough.

```text
Introducing Pascal Plugin Catalog, powered by SolidCraft GLB Forge. After wrapping up my four-trade MEP suite for Pascal Editor, Structural, Plumbing, Electrical, and HVAC, I wanted to show how I actually build and ingest real-world 3D parametric B-Rep CAD models right inside Pascal and attach every part to a real manufacturer SKU.

Start with electrical. Here is a Square D Homeline 200-amp, 40-space main breaker load center compiled straight from a parametric SolidCraft B-Rep recipe, complete with its copper busbars, main disconnect, and branch circuit breakers. Its exact millimeter dimensions, brand, and two-hundred-sixty-nine dollar Home Depot SKU are bound directly to the watertight GLB mesh.

Same workflow for plumbing. Here is a Sioux Chief eight-port copper-trunk PEX distribution manifold beside a Charlotte Pipe three-inch Schedule 40 PVC sanitary tee. Pick the port count or pipe size, attach the real manufacturer MPN from Ferguson or Home Depot, and SolidCraft compiles the verified 3D solid on demand.

For HVAC ducting, here is a Master Flow fourteen-by-eight to eight-inch galvanized rectangular-to-round transition beside an Imperial eight-inch inline volume damper, followed by full mechanical equipment like a side-discharge mini-split heat pump and wall head beside a top-discharge Carrier air conditioning condenser. Need a specific Trane, Lennox, or Carrier furnace that is not in the 733 built-in SKUs? Open the plus Real SKU tab, choose from 118 parametric B-Rep families, enter the supply-house MPN and exact dimensions, and click Save SKU, Forge, and Place.

It goes far beyond MEP too. You can generate parametric windows and doors like this Pella 250 double-hung window and Therma-Tru three-lite Craftsman mahogany entry door, complete with exact rough-opening dimensions, jamb depths, and mullions across 26 fenestration families.

And you can generate full kitchen and bath cabinetry, like this KraftMaid three-drawer Shaker base cabinet and Hampton Bay thirty-six by eighty-four inch double-door tall pantry, ready to swap brands and widths live in 3D across 71 built-in cabinetry SKUs.

Inside Pascal Editor, the plugin compiles every watertight GLB through the local SolidCraft Forge bridge in half a second, streams it straight into 3D with zero bloated meshes in npm, and keeps every item tied to real procurement metadata. For the 16 site-built assemblies like cedar pergolas, decks, and LVL beams, dragging the millimeter sliders automatically explodes the assembly into purchasable lumber, Simpson Strong-Tie hardware, and fasteners, rolling the entire building into a formula-safe CSI MasterFormat BOM with one-click CSV export.

Both Pascal Plugin Catalog and SolidCraft GLB Forge are MIT open source, with 733 verified SKUs across 133 brands and 8 pure Zod agent tools. Install with bun add @kruschdev/pascal-plugin-catalog and start forging real 3D CAD inside Pascal.
```
