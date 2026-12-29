---
name: jogos-cover-art
description: Generate Jogos store cover art (game key visual) from in-game screenshots - landscape 1920x1080 (16:9), square 800x800 (1:1), and optional portrait 1080x1920 (9:16). Use when the task asks for a game cover, key visual, store image, 1920x1080 or 800x800 cover, a cover-generation prompt, fixing cover dimensions/composition, or compressing covers under 2 MB. Uploading covers is covered by jogos-publish.
---

# Jogos cover art (game key visual)

Generate original, commercial-quality cover art that matches the game's screenshots and is ready for
the Jogos store. The store requires **two** cover images; uploading them is covered by
`jogos-publish`.

## Output formats (exact)

| Slot | Aspect | Exact pixels (W×H) | Required |
|---|---|---|---|
| Landscape cover | 16:9 | 1920×1080 | **Yes** |
| Square cover | 1:1 | 800×800 | **Yes** |
| Portrait / vertical | 9:16 | 1080×1920 | No (optional) |

- `upload_cover` requires exactly two images: **landscape 1920×1080 first, then square 800×800**;
  `jpg` / `jpeg` / `png`, each ≤ 2MB.
- 16:9 = landscape **1920×1080**; 9:16 = portrait **1080×1920**. Never label 1920×1080 as 9:16 and
  never submit a 9:16 image for the required landscape slot.
- The platform does not require a 9:16 cover — generate it only when the user asks for vertical/social
  use.
- Never crop or stretch the landscape into the square or portrait. Recompose each format from the same
  screenshots: same game/title/style, different layout.
- Each cover is one complete image. No collage, grid, multi-panel, picture-in-picture, or multiple
  schemes in one image.

## 1. Collect inputs

Ask only for what is missing:

1. Exact game title (spelling, case, word order) — the logo must render it unchanged.
2. One or more in-game screenshots — the only visual/style reference. If none are provided, stop and
   ask; do not invent the game's art style from the title alone.
3. Which formats: default = landscape 1920×1080 + square 800×800 (both store-required). Add portrait
   1080×1920 only if requested.

## 2. Composition per format

- **Landscape 1920×1080 (16:9):** cinematic wide key visual; clear foreground / midground / background
  depth; confident focal subject; natural open area for the logo. Avoid a tiny subject or a hollow
  center.
- **Square 800×800 (1:1):** compact, centered, icon-like composition; one dominant subject; less
  background clutter; subject and logo enlarged so both stay readable at thumbnail size (~200px). Do
  not reuse a wide panorama layout.
- **Portrait 1080×1920 (9:16):** vertical stack — logo in the upper third, subject in the
  center/lower-middle, environment stacked with depth; keep critical content clear of the top and
  bottom edges. Do not squash or extend the landscape.
- **All formats:** keep the logo and key subject inside the central safe area (≥ 8% margin from every
  edge); the logo must not overlap faces/action or be cut off; exactly one logo; clear focal point and
  readable hierarchy.

## 3. Image prompt template

Fill `{...}` and send **one prompt per output image/format**. Keep `{GAME_NAME}` exactly as given and
attach the screenshots to the image-generation request.

| Placeholder | Values |
|---|---|
| `{ASPECT}` | `16:9`, `1:1`, `9:16` |
| `{DIMENSIONS}` | `1920×1080`, `800×800`, `1080×1920` |
| `{ORIENTATION}` | `landscape`, `square`, `portrait` |
| `{FORMAT_GUIDANCE}` | matching sentence from Format guidance below |

```
Create a professional commercial game key visual (store cover) for the game "{GAME_NAME}" in {ASPECT} {ORIENTATION} format, final design canvas {DIMENSIONS} pixels.

Analyze the attached in-game screenshot(s) thoroughly: game genre, core gameplay, character design, scene and environment, props, color palette, shape language, materials, rendering method, and overall art style. Treat the screenshots as the only visual reference. Strictly preserve the game's original art style, character traits, world setting, and visual identity, including 2D/3D rendering, cartoon level, geometry, line style, material feel, and color tendency. Do not change or replace the original art style or rendering method. Enhance design quality, polish, lighting, spatial depth, color relationships, and visual impact to professional game-studio promotional key-art quality.

Distill the most representative, fun, and visually appealing elements of the actual gameplay shown in the screenshots, and design a new original composition that clearly communicates the game's genre, core gameplay, and fun at first glance. Use character poses and actions, scene layout, prop interaction, camera language, and visual rhythm to show the gameplay. Recreate the composition rather than copying a screenshot. Artistic exaggeration of poses, camera angle, perspective, and scene arrangement is allowed only within the original game's setting. Do not add characters, props, scenes, or gameplay unrelated to the game.

Use professional commercial key-art composition with a clear focal point, readable primary/secondary hierarchy, natural visual flow, balanced density, and complete foreground/midground/background depth. Reserve natural, uncluttered space for the game logo. Keep the composition rich but not cluttered; avoid a tiny subject, empty composition, or competing focal points. Use lighting, color contrast, warm/cool relationships, and atmosphere to strengthen the visual; integrate the logo, subject, and scene into one coherent promotional image.

Include exactly one professionally designed game title logo. The logo text must be exactly "{GAME_NAME}", with correct spelling, letter case, and word order; do not add, omit, or duplicate any letter or word. Design custom typography that fits the game's theme, gameplay, art style, shapes, colors, and materials, with tasteful lettering distortion, outline, 3D form, material treatment, lighting, and decorative details. The logo must be distinctive, readable, unified with the image, high-contrast against its background, placed inside the safe area with margins, not cropped, not overlapping the main subject or action, and appear exactly once in the entire image.

{FORMAT_GUIDANCE}

The image must contain no other text or UI: no additional Chinese or English words, slogans, subtitles, watermarks, signatures, platform marks, buttons, menus, HUD, score, coins, health bars, progress bars, loading indicators, frames, or interface elements. No collage, grid, multi-panel layout, picture-in-picture, or multiple images.

High-definition, highly polished commercial game key art: clean edges, accurate anatomy (faces, bodies, limbs, hands, fingers), correct poses, props, object connections, perspective, motion direction, and physical interaction. No structural errors, extra or missing limbs, deformation, clipping, floating objects, merged objects, repeated objects, wrong occlusion, broken perspective, cut-off edges, blur, low resolution, over-sharpening, overexposure, oversaturation, cheap glow, or meaningless particle effects.

Priority when requirements conflict: fidelity to the game's original art style > clear communication of core gameplay > coherent composition and polish > visual effects. Use only the attached screenshots and the game title above; ignore any previous conversation, other games, or earlier reference/generated images. Output one single finished {ASPECT} cover image with no explanation or analysis.
```

**Format guidance** (replace `{FORMAT_GUIDANCE}` with the matching sentence):

- **16:9:** `Composition guidance (16:9 landscape): build a cinematic wide composition with strong foreground-midground-background depth, a clear focal subject, and a natural open area for the logo; the subject should confidently fill the frame without crowding the edges.`
- **1:1:** `Composition guidance (1:1 square): build a compact, centered, icon-like composition with one dominant subject and minimal background clutter; enlarge the subject and logo so both stay readable at small thumbnail sizes; do not use a wide panorama layout.`
- **9:16:** `Composition guidance (9:16 portrait): build a vertical composition with the logo in the upper third, the main subject in the center or lower-middle, and stacked depth in the environment; keep critical content clear of the top and bottom edges; do not reuse a landscape layout.`

## 4. Optional creative directions

When the user asks for alternatives, produce separate image sets with these directions; never merge
directions into one image:

1. **Commercial hero:** core subject and proven key-art composition.
2. **Dynamic impact:** dramatic camera angle, action moment, strong perspective.
3. **Immersive world:** environment, level features, spatial depth, atmosphere.
4. **Playful / creative:** imaginative layout, fun interaction, memorable gameplay moment.

Each direction still needs its own landscape 1920×1080 and square 800×800 (plus portrait 1080×1920 if
requested).

## 5. Verify and deliver

- Exact pixel dimensions: 1920×1080, 800×800 (and 1080×1920 if requested); no borders.
- **Recommended format: JPG/JPEG** — smaller than PNG for painted key art and easiest to stay under
  the 2MB upload limit. Use PNG only if transparency is genuinely required; each file ≤ 2MB.
- **Compression:** from the kit root run `python tools/compress_covers.py <files-or-dir> -o <out-dir>`
  ([tools/compress_covers.py](../../../tools/compress_covers.py)) to strip metadata, compress JPEG
  progressively, apply TinyPNG-style PNG palette quantization, and enforce the 2MB limit without
  resizing. Requires Pillow (`pip install pillow`); optional `pip install imagequant` enables
  libimagequant (the pngquant engine TinyPNG uses) for PNG quantization.
- Title logo is spelled letter-perfect, appears once, is readable and unclipped; no other text, UI, or
  watermark.
- Art style matches the screenshots; core gameplay is recognizable at a glance.
- Anatomy, props, perspective, and lighting are clean; no artifacts.
- Landscape and square are separate, recomposed images — the square is not a crop.
- **Title fallback:** if the image generator cannot render the title reliably (misspelled or garbled
  text), generate the artwork with reserved logo space and composite the exact title logo in a design
  tool; recreate the logo as vector text in matching style, then re-check the checklist. Never ship
  misspelled or gibberish title text.
- **Size fallback:** if the generated pixel size is off, fit to the target aspect and resize/crop to
  the exact size without stretching; confirm the logo and subject survive the crop. Prefer exact-size
  export when the tool supports it.
- Recommended filenames: `cover_landscape_1920x1080.jpg`, `cover_square_800x800.jpg`,
  `cover_portrait_1080x1920.jpg`. Upload both store covers through `jogos-publish` (landscape first,
  then square).
