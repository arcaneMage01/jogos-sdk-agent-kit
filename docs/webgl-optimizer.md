[**English**](webgl-optimizer.md) | [简体中文](webgl-optimizer.zh-CN.md)

# Unity WebGL Optimizer Guide

`WebGL Optimizer` is a Unity Editor extension bundled with the example project. It adds the menu item
**`Tools -> WebGL Optimizer`** and lets you one-click check and optimize a WebGL project's build settings,
texture compression formats, and audio import settings to reduce build size and runtime memory usage.

> **Recommendation: import this tool together with the JogosSDK.**
> It is a pure Editor tool (all scripts live under `Editor/`). It only modifies project or asset import
> settings when you explicitly click a button. It is never included in the WebGL build and does not affect
> SDK runtime behavior.

---

## 1. Importing and Opening the Tool

1. **Copy the tool folder into your project's `Assets` folder**
   Copy this folder from this repository:
   `examples/unity-demo/Assets/JogosOptimizer`
   into your game project:
   `Assets/JogosOptimizer`
   (It contains C# Editor source code and must live under `Assets/` to be compiled by Unity — do **not**
   put it in the project's `Tools/` folder, and there is no need to place it inside `Assets/_JogosSDK` or
   `_EngineBase`.)
2. **Wait for compilation**
   Switch back to Unity and wait for script compilation and domain reload to finish with no Console errors.
3. **Open the window**
   Click Unity's top menu: **`Tools` -> `WebGL Optimizer`** to open the `OptimizerWindow`.

**Before you click anything:**
- Simply opening the window **does not modify any settings**. Changes only happen when you click a
  `Fix` or `SetAll...` button inside the window.
- Run optimizations on a clean SVN / Git working copy so you can diff and selectively revert changes.
- The `Gloabl` tab label is spelled that way in the tool's source code — it is the Global settings tab.

---

## 2. Tab 1: `Gloabl` (Global WebGL Settings Check)

![Gloabl tab](images/webgl-optimizer/global-tab.png)

**Core rule: settings marked with a green `OK` are the recommended configuration — keep them at `OK`.**
If an item that should be enabled is not green `OK`, click that row's `Fix` button to fix just that item
(you do not need to click `Fix` on every non-green row).

| Check item | Recommended state | What it does |
| --- | --- | --- |
| **Brotli compression** | Green `OK` (keep enabled) | Compresses WebGL `.wasm` / `.data` outputs with Brotli, greatly reducing network transfer size. |
| **Name file as hashes** | Green `OK` (keep enabled) | Names build files by content hash (e.g. `<hash>.js.br`), which helps CDN caching and version separation. |
| **Exception support** | Safe to ignore (often red `FAIL`) | The tool expects `Explicitly thrown exceptions only`. **You do not have to change this or click `Fix`** — keeping the project's existing exception setting is fine (some projects' build scripts also override this setting at build time). |
| **Decompression Fallback** | Green `OK` (keep fallback off) | `OK` means `decompressionFallback = false` (no extra decompression fallback code packed into the loader). Requires your server to return `Content-Encoding: br` for `.br` files (handled automatically when testing with `tools/serve.py` / `jogos_test.py` from this repo). |
| **Optimize Mesh Data** | Green `OK` (keep enabled) | Enables `stripUnusedMeshComponents` to strip unused vertex attributes from meshes and reduce build size. |
| **Texture MipMap Stripping** | Green `OK` (keep enabled) | Enables `mipStripping` to strip unused mipmap levels from textures during the build. |
| **Strip engine code** | Off by default (safe to ignore yellow `WARN`) | Engine code stripping (`stripEngineCode`). **Keep it off by default and do not click `Fix`** — on projects using heavy reflection or dynamic loading, turning it on can cause stripped classes/methods to fail at runtime. |
| **Api Compatibility Level** | Green `OK` (keep) | Sets WebGL .NET API compatibility to `.NET Standard 2.0`. |

**In short:** keep the green `OK` items enabled; ignore `FAIL` on `Exception support` and `WARN` on
`Strip engine code` without clicking `Fix`. (Any `INFO` items further down the window, such as URP or
preloaded shader tips, are informational only and are never applied automatically.)

---

## 3. Tab 2: `Texture` (One-Click Texture Compression — Strongly Recommended)

![Texture tab](images/webgl-optimizer/texture-tab.png)

**What it does:**
Delivers a major improvement to **both runtime memory usage and build size**. It standardizes WebGL
texture compression to **ASTC**, which GPUs decode natively (dramatically lower VRAM usage compared to
uncompressed RGBA textures, and predictable compression on mobile and WebGL compared to the default
automatic format).

**Steps (one-click recommended):**
1. Click **`Analyze Assets`** to scan project textures and read their current format settings.
   - The table lists each texture's `Type` (Sprite/Default, etc.), `Max size`, and WebGL `Format`.
   - Textures without an explicit WebGL format override show yellow `AutomaticCompressed` in `Format`.
     That is Unity's normal default state — leave them ready for the one-click pass.
2. Click **`SetAllTexture`**.
   - Converts every scanned texture that is **not already ASTC** to **`ASTC 8×8`** by default and triggers
     texture reimport/compression (a progress bar runs while many textures are processed — let it finish).
   - Textures that are **already another ASTC size** (such as `ASTC 6×6` or `ASTC 4×4`) are **left unchanged**
     and will not be downgraded or overwritten.

**Results and edge cases:**
- **In normal gameplay there are no issues — using `SetAllTexture` directly is recommended.**
- In rare cases, individual textures (such as thin-line UI art or very subtle color gradients) may show
  slight noise or color banding after compression. If you spot this during pre-release checks, select
  that texture in the Project window and switch its WebGL format in the Inspector to a finer block size
  like `ASTC 6×6` or `ASTC 4×4` (also recognized as valid ASTC by the tool), or restore its previous format.

**Two practical tips:**
1. **Watch the scan scope (especially for AssetBundle-based games):**
   `Analyze Assets` scans only: dependencies of scenes checked in Build Settings + dependencies of all
   `Resources` folders under `Assets` + **folders manually dragged into `Analyze Assets Select`** (the
   `In Scene` / `In Resource Fold` checkboxes in this version do not affect the scan scope).
   - If many of your textures are loaded through **AssetBundles** and are not directly referenced by
     scenes or `Resources`, expand **`Analyze Assets Select`** and **drag the source texture folders**
     from the Project window into that list before clicking `Analyze Assets`.
   - If clicking `SetAllTexture` seems to do nothing, check first whether you ran `Analyze Assets` and
     whether the list actually contains textures.
2. **Rebuild to take effect:**
   `SetAllTexture` changes source texture import settings, so you **must rebuild AssetBundles (and the
   Player)** for the published build size to shrink. When committing to SVN/Git, include the modified
   texture `.meta` import settings.

---

## 4. Tab 3: `Audio` (Audio Compression — Optional)

![Audio tab](images/webgl-optimizer/audio-tab.png)

**What it does:**
Audio optimization also reduces memory usage and build size, but the benefit depends on how many audio
clips your game has. **Leave the choice to the developer:**
- **Few sound effects:** the impact on total size and memory is limited — **you can leave audio untouched**
  and skip this tab.
- **Many sound effects:** click **`Analyze Assets`** first to scan the clips and verify the list, then
  click **`SetAllAudios`** to optimize them in one pass.

**What `SetAllAudios` actually changes (important to know before running it):**
- Turns **`Force To Mono`** **on** for every scanned audio clip (the `Mono` column becomes `True`).
- Sets the WebGL sample **Quality to the lowest setting (`0`)**.
- **Does not change `Load type`** (for example, it will not switch `Decompress on load` to a compressed
  in-memory mode, even though the help text at the bottom of the panel discusses it).

**Listening check after running it:**
- For **short sound effects** (UI clicks, pops, collisions, etc.), mono and low bitrate usually sound very
  close to the original while saving noticeable size and memory.
- For **music (BGM), voice-over/dialogue, and stereo ambience**, Quality `0` and forced mono can cause
  audible quality loss or change the stereo image.
- If you choose to run `SetAllAudios`, play the game and listen to the BGM and key voice lines afterward.
  If any specific clip sounds worse, select it in the Project window and raise its WebGL Quality or turn
  off Force To Mono in the Audio Importer (use the WebGL platform override for precise per-clip rollback).

---

## 5. Final Checklist After Optimizing

1. **Settings review:** green `OK` items on `Gloabl` remain enabled; `Exception support` and
   `Strip engine code` were not changed unintentionally.
2. **Rebuild outputs:** after changing texture or audio import settings, run a full **AssetBundle build
   and WebGL Player build** — do not only replace partial files.
3. **Browser verification:** serve the build (with `Content-Encoding: br` on `.br` files) and play it once:
   - The game passes Loading into the main scene with no new runtime errors.
   - Spot-check main UI, character/environment materials, and VFX textures for color banding or noise.
   - If you ran audio optimization, listen to BGM and main sound effects to confirm they sound acceptable.
