# Table Mate A2 — approved 2026-12-06

Approved SVG and derived PNG/ICO bytes are preserved in approved-a2.json (SHA-256). Do not restyle, recolor or redraw. SVG paths include the Libre Baskerville Bold wordmark; PNGs come from the same vector sources. favicon-16.svg is the approved optical small-size variant.

- Header: logo-header.png (960×180), contain, up to 190×40 CSS px.
- Account: logo-horizontal.png (960×224), contain, up to 240×56 CSS px.
- Startup: splash-brand.png (640×528), contain; charcoal #151719.
- App/PWA/Apple: icon-1024/512/192/180.png.
- Maskable: maskable-512.png; foreground stays within central 40% radius.
- Android: separate adaptive foreground/background/monochrome.
- Font: Libre Baskerville Bold, SIL OFL 1.1, see OFL.txt. Source: https://github.com/impallari/Libre-Baskerville/tree/master/fonts/ttf . The logo uses outlines, no runtime font dependency. Existing UI fonts remain unchanged.

Public copies are synchronized by scripts/generate-web-icons.cjs. No image generation or redesign happens during sync. splash-1080x1920 is an approved composition reference; native configuration uses the transparent splash-brand image with contain.

## Source and derivative management

Final design and product integration approved 2026-12-07. Keep all approved bytes unchanged; a new visual revision requires separate approval. `approved-a2.json` records SHA-256 for 33 approved files including OFL.txt. Do not update hashes merely to hide an unintended change.

SVG is the editable source of truth. Matching-name PNG files are raster derivatives; `app-icon.svg` supplies icon-1024/512/192/180.png, `favicon.svg` supplies favicon-32.png, and `favicon-16.svg` supplies the optical 16px image. favicon.ico packages approved 16px/32px rasters. Keep SVG viewBox/aspect ratio, sRGB palette, alpha and target dimensions. Android foreground/background/monochrome and maskable sources remain separate platform compositions of the approved symbol. splash-1080x1920 is a review composition, retained intentionally rather than loaded at runtime. symbol/wordmark/stacked vectors and PNGs are retained reusable brand masters, not obsolete placeholders.

After a separately approved source revision, export all dependent rasters from that vector with a pinned SVG renderer, visually review native-size 16/32/180/192/512/1024 output, verify maskable/adaptive safety and transparent padding, then record the reviewed hashes. The shipped approved exports are authoritative; this repository intentionally does not regenerate artwork automatically. `node scripts/generate-web-icons.cjs` only copies 8 approved files to public; run from repository root and follow with `node --test apps/mobile/test/branding.test.cjs`. Never edit public copies independently.

Libre Baskerville Bold is outlined in SVG, so font installation is unnecessary at runtime. Retain the full copyright and SIL Open Font License 1.1 in OFL.txt with these sources and any redistributed font files. The font is not sold by itself; font-software modifications and redistribution must follow OFL, including applicable reserved-name conditions. No TTF is bundled in the app. UI typography is unchanged.

Git attributes preserve SVG and upstream OFL bytes without line-ending conversion. OFL retains its original trailing spaces; only that upstream license is exempt from end-of-line whitespace checks.
