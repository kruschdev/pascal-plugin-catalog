# `@kruschdev/pascal-plugin-catalog`

I built `@kruschdev/pascal-plugin-catalog` as a standalone Pascal Editor Plugin API v1 package that turns Pascal into a live **3D Parametric B-Rep CAD Ingester & Real-World SKU Catalog**, bridging my [`solidcraft-glb-forge`](https://github.com/kruschdev/solidcraft-glb-forge) CAD engine (`733+` verified real-world manufacturer SKUs across `9` trades and `133` brands, plus `118` parametric B-rep recipes: `102` manufactured + `16` site-built assemblies) directly into 3D Pascal building scenes.

## Walkthrough Video (Recorded Live in Pascal Editor + SolidCraft 3D B-Rep Studio)

![Pascal Plugin Catalog Powered by SolidCraft GLB Forge: 733 Verified Real-World SKUs (J-Boxes, PVC/PEX Pipe, Duct Transitions, Condensers, HRVs & Custom Furnaces), Live + Real SKU Forging, Site-Built Raw Material Explosion, and Consolidated CSI Procurement BOM](https://github.com/kruschdev/pascal-plugin-catalog/releases/download/v0.2.0/demo-walkthrough.gif)

**[Watch Full 720p HD Narrated Launch Video (`v0.2.0` Release Asset)](https://github.com/kruschdev/pascal-plugin-catalog/releases/download/v0.2.0/demo-walkthrough.mp4)** · **[Read the Architecture Article](./docs/ARTICLE.md)** · **[Media Kit](./docs/MEDIA-KIT.md)**

## Features

- **733+ Real-World Manufacturer SKUs across 9 Trades & 133 Brands**: Windows & Doors (`26` B-rep families, including passive-house triple-pane fenestration plus a complete 3-part garage door system: insulated carriage garage doors with interior steel tracks & torsion springs, belt-drive smart garage door openers with T-rail/J-arm/dual LEDs/overhead tracks, and UL 325 side photoelectric safety reversing sensors mounted 6" AFF on both jambs), Lighting, Ceiling Fans & EV Chargers (`126+` SKUs including architectural fixtures and EVSE chargers that auto-coordinate with `@kruschdev/pascal-plugin-electrical`), Kitchen & Bath Fixtures, Cabinets & Appliances (real-world cabinetry from Hampton Bay, KraftMaid, Thomasville, American Woodmark, Diamond, and Home Decorators Collection plus appliances & bath fixtures), Lumber, Decking & Outdoor (`110`), Surfaces, Roofing, Siding, Masonry & Insulation (`80+`, cross-linked 1:1 via `pascalSkuId` to `@kruschdev/pascal-plugin-surfaces`), plus Plumbing, Electrical, HVAC (including Zehnder ComfoAir HRV & Luna diffusers) & Structural.
- **In-Pascal 3D Parametric B-Rep CAD Forging & Multi-Supplier SKU Registration (`+ Real SKU`)**: Every manufactured 3D item is grounded to a real Brand, SKU/MPN, and Supply House (not limited to Home Depot; supports Ferguson Plumbing Supply, Hajoca, Graybar, CED, Overhead Door Supply, Pro Garage Door Supply, ABC Supply, Beacon, Marvin/Pella Pro Dealers, Zehnder America, or direct manufacturer spec sheets). Use the **+ Real SKU** tab in `CatalogHostPanel` or `catalog_register_real_sku` to register any real product into `data/skus/user-skus.json`, forge its watertight `.glb` live via `POST /api/skus/register`, and place it directly into the scene and BOM. Ungrounded manufactured generations are refused (`manufactured_sku_required`).
- **Site-Built Assemblies & Automatic Raw Material Takeoffs (`Site-Built (16)`)**: The `16` site-built construction assemblies (cedar pergolas, composite decks, deck railings, privacy fences, stud wall bays, LVL beams, stair flights, drywall/insulation/wall cutaways, stone counter slabs, marble waterfall islands, and structural W-beam splices) automatically explode into real purchasable raw building materials (lumber, concrete, sheathing, insulation, drywall, stone slab, structural steel, Simpson Strong-Tie hardware, and fasteners) inside the Inspector, `buildCatalogBom()`, and CSV schedule exports.
- **Precision 3D Placement Controls**: `CatalogHostPanel` includes `Place X`, `Place Z`, a `0° / 90° / 180° / 270°` yaw rotation selector, and a `Focus` camera button (`emitter.emit('camera-controls:frame', ...)`) so you can inspect rough openings, orient doors/hardware flush with walls, and verify mounted assemblies live in 3D.
- **Zero-Bloat Configurable GLB Resolution**: Ships only the lightweight typed SKU + recipe manifests (`src/catalog/sku-manifest.ts`, `src/catalog/recipes-manifest.ts`), while resolving actual `.glb` binaries at runtime via `configureCatalogAssetResolver({ assetBaseUrl, forgeBridgeUrl })` (defaults to `/assets/skus/` and `http://127.0.0.1:4895`, works with Cloudflare R2/S3 CDNs or the local `solidcraft-glb-forge` HTTP bridge) with an instant grounded (`y = 0`) dimension-accurate architectural proxy box while loading.
- **Full Pascal Plugin API v1 Surface**:
  - `.`: `catalogPlugin` (`catalog:sku-item` + Inspector live size/brand swap, supplier provenance, and site-built raw material breakdown card), `catalogHostPanel` (3-tab rail: `Catalog (733)`, `+ Real SKU`, and `Site-Built (16)`), `catalogScheduleView` (multi-trade CSI-coded procurement BOM with automatic site-built raw material explosion + formula-safe CSV export), and `catalogChatExtension` (`catalog-search-place`, `catalog-register-sku`, `catalog-site-built`, `catalog-bom`).
  - `./render`: Strictly editor-free Three.js `GLTFLoader` plugin.
  - `./catalog`: Strictly framework-free TypeScript SKU search, `118`-recipe validator (`102` manufactured + `16` site-built), raw material takeoff engine (`site-built-materials.ts`), Forge HTTP bridge client, and BOM engine.
  - `./agent-tools`: Pure Zod-only `PluginAgentTools` (`catalog_search_skus`, `catalog_place_sku`, `catalog_swap_sku`, `catalog_schedule_bom`, `catalog_configure_source`, `catalog_list_recipes`, `catalog_register_real_sku`, `catalog_forge_custom_item`).
  - `./agent-operations`: Pure headless `AgentOperations`.

## Install & Commands

```bash
bun add @kruschdev/pascal-plugin-catalog
```

```bash
# Sync latest verified SKU + 118-recipe manifests from ../solidcraft-glb-forge
bun run sync:manifest

# Run full verification gate (tsc + 36 bun tests / 598 assertions + 4/4 entry boundary gates + production ESM/.d.ts build)
bun run check
```

## Media Kit

See [`docs/MEDIA-KIT.md`](./docs/MEDIA-KIT.md) for the `1280 x 640` social preview card, live Pascal Editor screenshots, narrated walkthrough video, and launch copy.

## License

MIT.
