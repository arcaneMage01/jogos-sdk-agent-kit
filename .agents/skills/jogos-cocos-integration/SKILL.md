---
name: jogos-cocos-integration
description: Integrate the Jogos SDK into Cocos Creator 2.x / 3.x games. Use when adding platform ads, cloud save, banner nodes, the pause overlay, or working with JogosSDK.ts / jogos-sdk.esm.ts / JogosBridge.ts, or when building web-mobile for upload. For vanilla H5 use jogos-h5-integration.
---

# Cocos Creator integration

> **SDK integration and the lifecycle are mandatory for every published game — only ad serving is
> optional.** Before changing code, confirm with the user whether the game serves ads (never guess).
> `isAdService` is linked to that initial ads confirmation: ads confirmed ⇒ MUST be enabled (`true`); ads
> declined ⇒ does not need to be enabled, but still load the SDK and run `init` → `loadingStart` →
> `loadingEnd`.
> **Already-published game (updates only):** skip this confirmation and keep the existing settings
> and ad behavior unless the user explicitly asks to change them.

Cocos uses the platform-provided TypeScript wrapper. **Do not** write raw `JOGOS_SDK.init` calls.
Read `jogos-sdk-core` first for the shared contract.

## 0. Page-first boot (parallel with the Cocos engine)

Cocos scene scripts do not run until the engine has booted, so a `jogos-sdk-v1.js` download or
`init` started from `JogosSDK.init()` / `JogosBridge.boot()` in the first scene is late by design.
Start the SDK from the page instead:

1. Copy `shared/jogos-boot.js` next to the built `index.html`.
   `examples/cocos-demo/build-templates/web-mobile/` is a ready reference (`index.html` +
   `jogos-boot.js`); copy that folder into your project's `build-templates/web-mobile/`. For Web
   Desktop previews, copy the same two files to `build-templates/web-desktop/` as well.
2. Make `<script src="jogos-boot.js"></script>` the **first script in `<head>`**, before any
   stylesheet (a pending stylesheet blocks script execution and delays the SDK request). If MD5 Cache
   is enabled or your Creator version differs, use the editor's "Create project build template" to
   generate an `index.html` matching your build, then add the same script tag first in `<head>` and
   copy `jogos-boot.js` next to it.
3. Build as usual. On page load the script starts the SDK download in the same tick (parallel with the
   Cocos engine/assets), then calls `init()` + `game.loadingStart()` on `DOMContentLoaded` and exposes
   `window.JOGOS_SDK_INIT_PROMISE` / `window.JOGOS_SDK_BOOT_PROMISE`.
4. The wrapper below reuses those promises: `jogos-sdk.esm.ts` only falls back to dynamic loading when
   the page boot is absent, `JogosSDK.ts` reuses the page-side `loadingStart`, and `JogosBridge.boot()`
   only waits for the page boot instead of downloading the SDK again.

Why: Cocos engine loading and SDK loading run in parallel; the platform loading time starts on
`DOMContentLoaded` and covers the engine/asset load, instead of adding a second serial wait after the
engine is up. Never download or initialize the SDK from scene/game code after the engine has booted.

## 1. Copy the wrapper

Copy these files from `examples/cocos-demo/assets/scripts/jogos/` into your project's `assets/scripts/jogos/`:

| File | Purpose |
|---|---|
| `jogos-sdk.esm.ts` | Reuses the page boot loader/init promises + full type definitions (falls back to dynamic loading only when no page boot is present) |
| `JogosSDK.ts` | Singleton wrapper: init dedupe, reuses page-side loadingStart, pause/resume, pause overlay, banner node math, toast |
| `JogosBridge.ts` | Thin facade: boot / loadingEnd / rewarded / interstitial / banner / ranking / save (same shape as the H5 bridge) |
| `view/JogosBannerUI.ts` | Banner component attached to a node |
| `PreOrderMgr.ts` | Order subscription / reconciliation / delivery |
| `OrderMgr.ts` | Order management (only a .meta exists in this project; add it if needed) |

Banner prefab: `examples/cocos-demo/assets/resources/prefab/BannerUI.prefab`.

## 2. Wire the first scene

```ts
import { JogosBridge } from './jogos/JogosBridge';

async onLoad() {
  // Page boot (jogos-boot.js in index.html) already started the SDK download and runs init +
  // loadingStart on DOMContentLoaded. boot() waits for those promises instead of loading again.
  const bootPromise = JogosBridge.boot();

  // ... load first bundle + first scene in parallel with the SDK boot ...

  const ok = await bootPromise;          // false when init failed
  if (!ok) return;                       // never let a failed init hang the game

  await JogosBridge.loadingEnd();        // required: once playable
  // enter the main menu / start the game
}
```

`init`, `loadingStart` and `loadingEnd` are all mandatory, in that order (the first two run page-side
on `DOMContentLoaded`). Do not put `loadingEnd` in `start()`; call it when the loading screen is gone
and the player can act. Without the page boot script `boot()` falls back to loading/initializing inside
the game — it works, but it is serial and not the recommended flow.

## 3. Ads

Prefer `JogosBridge` (callbacks are wrapped into a promise that resolves true only on `onfinished`):

```ts
const ok = await JogosBridge.showRewarded();
if (ok) { /* grant reward */ }

JogosBridge.showInterstitial();   // only on level end / death / load
```

Calling `JogosSDK.requestAd` directly is also fine:

```ts
JogosSDK.requestAd('rewarded', {
  onstarted: () => {},
  onfinished: () => { /* grant only here */ },
  onerror: (err) => { /* no reward */ },
});
```

The wrapper already handles:

- `onstarted` → `onBlur()` (pause + overlay)
- `onfinished` → `onFocus()` (resume)
- `onerror` → resume + toast (`error` may be a string or `{code,message}`)

So **do not** call `pause/continuePlay` again in game code, otherwise you pause twice.

Interstitial only on level end / death; requesting again within 60 s makes the platform return 500.

## 4. Banner

> **Never** call the H5 `banner.requestBanner` inside Cocos. A web-layer ad does not follow the
> Cocos canvas, so the engine must re-sync position whenever the resolution changes — the component
> already does this.

1. Drag `BannerUI.prefab` into the scene, place it where it covers no controls, and set its size.
2. The component waits for init in `onEnable`, then calls `requestBannerWithNode(node)`.
3. Window resize automatically calls `refreshBanner(true)`.
4. `onDisable` automatically calls `clearBanner`.

Notes:

- **Once `JogosBannerUI` is attached, do not call `requestBannerWithNode` manually.** Two requests
  within 60 s raise `Each requestBanner call must ≤ 60 seconds.`
- Position math uses `node.getBoundingBoxToWorld()` + `canvas.getBoundingClientRect()` and
  **already multiplies DPR — do not multiply again**.
- The 60 s local throttle only exists in release builds; no throttle in dev builds is expected.
- On a `developer.jogos*` hostname the node's placeholder image is shown to help with positioning.

## 5. Engine-side notes

- `JogosSDK.onBlur()` calls `cc.game.pause()`; it is skipped in `CC_DEV` so debugging is not frozen.
- **Blur before `loadingEnd` is ignored**, so a lost focus during loading cannot freeze the whole game
  after `cc.game.pause()`.
- The pause overlay is appended to the first existing container among
  `GameDiv / Cocos3dGameContainer / Cocos2dGameContainer / layaContainer / egret-player`,
  falling back to the canvas parent; the container is temporarily set to `position: relative`.
- Cocos 2.x: `jogos-sdk.esm.ts` and `JogosSDK.ts` APIs work the same, but the `_uiProps` branch in
  `requestBannerWithNode` is 3.x-only; 2.x uses `getBoundingBoxToWorld`.
- Never call `cc.game.pause()` in `onLoad` to emulate pause; the platform only recognizes `JogosSDK.pause()`.

## 6. Build and upload

1. Build → **Web Mobile** → `build/web-mobile/`
2. Zip the whole directory (including `index.html`, `cocos-js/`, `assets/`, `src/`)
3. Developer console → Upload game → after the first upload use the QA preview environment to verify real ads
4. First bundle ≤50MB (PC) / ≤25MB (mobile); use remote assets / subpackages when exceeding

## 7. Self-check

```bash
python tools/serve.py --root examples/cocos-demo/build   # build output directory
python tools/jogos_test.py examples/cocos-demo/build/web-desktop
```

- [ ] `init` resolves and no save access happens before it
- [ ] `jogos-sdk-v1.js` is requested from `<head>` in parallel with the Cocos engine/assets, and
      `init` + `loadingStart` happen on `DOMContentLoaded` (not after the engine boots)
- [ ] Preview/build logs show required `loadingStart` and `loadingEnd` once each
- [ ] Switching windows pauses the game and shows the overlay; switching back resumes
- [ ] `cc.director.isPaused()` is true while the window is blurred (the platform `pause()` does not stop the game loop by itself)
- [ ] Game state is correct around ads, no duplicated dialogs
- [ ] Banner follows window changes and covers no buttons
- [ ] Saves survive a restart
- [ ] Console has no `Uncaught` and no `460`

## Reference implementations

- Full project: `examples/cocos-demo/` (Cocos Creator 3.8.7)
- Entry script: `examples/cocos-demo/assets/scripts/JogosSDKDemo.ts`
- Official docs: <https://docs.jogos.com/guide/sdk/introduction.html>
