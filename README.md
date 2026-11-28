# `@kruschdev/pascal-plugin-catalog`

I built `@kruschdev/pascal-plugin-catalog` as a standalone Pascal Editor Plugin API v1 package that bridges my `solidcraft-glb-forge` parametric B-rep CAD catalog (`606+` verified real-world manufacturer SKUs across `9` trades and `108` brands, plus `92` parametric B-rep recipes) directly into 3D Pascal building scenes.

## Walkthrough Video (Recorded Live in Pascal Editor)

![Live Pascal Editor Walkthrough: SolidCraft GLB Forge & SKU Catalog Plugin on Aymeric House with 606+ Real-World Manufacturer B-Rep SKUs, Live Size & Brand Swapping, + Real SKU Registration, Site-Built Raw Material Explosion, and Consolidated CSI Procurement BOM](https://github.com/kruschdev/pascal-plugin-catalog/releases/download/v0.1.0/aymeric-house-glb-forge-demo.gif)

**[Watch Full 720p HD Narrated Walkthrough Video Recorded in Pascal Editor (`v0.1.0` Release Asset, 2m 18s)](https://github.com/kruschdev/pascal-plugin-catalog/releases/download/v0.1.0/aymeric-house-glb-forge-demo.mp4)**

## Features

- **606+ Real-World Manufacturer SKUs across 9 Trades**: Windows & Doors (`207` SKUs across `24` B-rep families, including a complete 3-part garage door system: insulated carriage garage doors with interior steel tracks & torsion springs, belt-drive smart garage door openers with T-rail/J-arm/dual LEDs/overhead tracks, and UL 325 side photoelectric safety reversing sensors mounted 6" AFF on both jambs), Lumber, Decking & Outdoor (`110`), Lighting, Ceiling Fans & EV Chargers (`90`), Surfaces, Roofing, Siding, Masonry & Insulation (`80`, cross-linked 1:1 via `pascalSkuId` to `@kruschdev/pascal-plugin-surfaces`), Kitchen & Bath Fixtures, Cabinets & Appliances (`75`), plus Plumbing, Electrical, HVAC & Structural (`44`).
- **Real-World Multi-Supplier SKU Registration (`+ Real SKU`)**: Every manufactured 3D item must be grounded to a real Brand, SKU/MPN, and Supply House (not limited to Home Depot; supports Ferguson Plumbing Supply, Hajoca, Graybar, CED, Overhead Door Supply, Pro Garage Door Supply, ABC Supply, Beacon, Marvin/Pella Pro Dealers, or direct manufacturer spec sheets). Use the **+ Real SKU** tab in `CatalogHostPanel` or `catalog_register_real_sku` to register any real product into `data/skus/user-skus.json`, forge its watertight `.glb` live via `POST /api/skus/register`, and place it directly into the scene and BOM. Ungrounded manufactured generations are refused (`manufactured_sku_required`).
- **Site-Built Assemblies & Automatic Raw Material Takeoffs (`Site-Built (16)`)**: The `16` site-built construction assemblies (cedar pergolas, composite decks, deck railings, privacy fences, stud wall bays, LVL beams, stair flights, drywall/insulation/wall cutaways, stone counter slabs, marble waterfall islands, and structural W-beam splices) automatically explode into real purchasable raw building materials (lumber, concrete, sheathing, insulation, drywall, stone slab, structural steel, Simpson Strong-Tie hardware, and fasteners) inside the Inspector, `buildCatalogBom()`, and CSV schedule exports.
- **Precision 3D Placement Controls**: `CatalogHostPanel` includes `Place X`, `Place Z`, a `0° / 90° / 180° / 270°` yaw rotation selector, and a `Focus` camera button (`emitter.emit('camera-controls:frame', ...)`) so you can inspect rough openings, orient doors/hardware flush with walls, and verify mounted assemblies live in 3D.
- **Zero-Bloat Configurable GLB Resolution**: Ships only the lightweight typed SKU + recipe manifests (`src/catalog/sku-manifest.ts`, `src/catalog/recipes-manifest.ts`), while resolving actual `.glb` binaries at runtime via `configureCatalogAssetResolver({ assetBaseUrl, forgeBridgeUrl })` (defaults to `/assets/skus/` and `http://127.0.0.1:4895`, works with Cloudflare R2/S3 CDNs or the local `solidcraft-glb-forge` HTTP bridge) with an instant grounded (`y = 0`) dimension-accurate architectural proxy box while loading.
- **Full Pascal Plugin API v1 Surface**:
  - `.`: `catalogPlugin` (`catalog:sku-item` + Inspector live size/brand swap, supplier provenance, and site-built raw material breakdown card), `catalogHostPanel` (3-tab rail: `Catalog (606)`, `+ Real SKU`, and `Site-Built (16)`), `catalogScheduleView` (multi-trade CSI-coded procurement BOM with automatic site-built raw material explosion + formula-safe CSV export), and `catalogChatExtension` (`/sku`, `/sku-custom`, `/sku-bom`).
  - `./render`: Strictly editor-free Three.js `GLTFLoader` plugin.
  - `./catalog`: Strictly framework-free TypeScript SKU search, `92`-recipe validator (`76` manufactured + `16` site-built), raw material takeoff engine (`site-built-materials.ts`), Forge HTTP bridge client, and BOM engine.
  - `./agent-tools`: Pure Zod-only `PluginAgentTools` (`catalog_search_skus`, `catalog_place_sku`, `catalog_swap_sku`, `catalog_schedule_bom`, `catalog_configure_source`, `catalog_list_recipes`, `catalog_register_real_sku`, `catalog_forge_custom_item`).
  - `./agent-operations`: Pure headless `AgentOperations`.

## Commands

```bash
# Sync latest verified SKU + 92-recipe manifests from ../solidcraft-glb-forge
bun run sync:manifest

# Run full verification gate (tsc + 19 bun tests + 4/4 entry boundary gates + production ESM/.d.ts build)
bun run check
```

## License

MIT.
