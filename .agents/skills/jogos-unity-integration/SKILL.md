---
name: "jogos-unity-integration"
description: "Minimal Jogos SDK integration for Unity WebGL: page-first SDK preload and init, C# init/loadingEnd, rewarded and interstitial ads, PlayerPrefs cloud save, banner and ranking. Invoke when the user asks to integrate the Jogos SDK into a Unity WebGL game."
---

# Unity Jogos SDK Integration

> **SDK integration and the lifecycle are mandatory for every published game — only ad serving is
> optional.** Before changing code, confirm with the user whether the game serves ads (never guess).
> `isAdService` is linked to that initial ads confirmation: ads confirmed ⇒ MUST be enabled (`true`); ads
> declined ⇒ does not need to be enabled, but still load the SDK and run `init` → `loadingStart` →
> `loadingEnd`.
> **Already-published game (updates only):** skip this confirmation and keep the existing settings
> and ad behavior unless the user explicitly asks to change them.

Minimal integration only: init, loading order, ads, save, banner and ranking. Do not copy internal
project pipelines or framework-specific code.

## 1. Import the SDK

- **Baseline first:** build a clean WebGL player of the project and fix any existing
  compile/link/template errors before integrating. Never debug the SDK on a project that cannot build.
- **Adapting an existing project:**
  - The Jogos build must not run third-party ad SDKs or external promotion; only Jogos SDK ads are
    allowed. Multi-platform projects may keep other SDKs behind platform macros as long as they are
    compiled out/disabled in the Jogos build. Align the game's ad flow to `JogosSDK.Ad.RequestAd`
    (grant only on `onFinished`, never on `onError`).
  - Keep the existing scene flow: Unity WebGL scene loading (BuildIndex or scene name) is unchanged;
    integrate in the first startup scene, load the first playable scene as usual, and call
    `LoadingEnd` once it is playable (or add `JogosGamePlayable`).
  - Save with `PlayerPrefs` (the only auto-synced key, see §4); migrate existing file/custom IndexedDB
    saves or configure them in the developer console, and gate existing save/ad calls behind
    `JogosSDK.IsInitialized`.
  - If the project has GM/debug panels or analytics that touch saves or SDK APIs, gate them behind
    `JogosSDK.IsInitialized` and keep debug/GM UI out of release builds.
  - For concrete patterns (ad button lock, no-fill recovery, `JogosBanner` anchoring) see
    `examples/unity-demo/Assets/Demo/IAA/Scripts/CoinRushGame.cs`.
- Copy `Assets/_JogosSDK` from `examples/unity-demo/Assets/_JogosSDK` into your project's `Assets/`
  folder (the folder is the SDK source; no separate `.unitypackage` is required).
- WebGL only. In the editor `JogosSDK.Init` calls back synchronously with an empty `SystemInfo`, so
  game code must tolerate that.
- Scripts using the SDK need `using JogosGames.Engine.SDK;`.

## 2. Page-first load and init

Unity does not run C# until wasm/data is downloaded, compiled and the first scene booted. Loading
`jogos-sdk-v1.js` from `JogosSDK.Init` therefore starts the SDK request at the end of the loading
funnel: the player waits for Unity first and for the SDK afterwards.

Start both the download and `init` from the page. In the integrator's **own** `index.html`, as the
first script of `<head>` (before any stylesheet and before the Unity loader):

```html
<script src="jogos-boot.js"></script>
```

- Copy `jogos-boot.js` from
  `examples/unity-demo/Assets/WebGLTemplates/Jogos/TemplateData/jogos-boot.js`. This Unity variant
  calls `init('Unity')`; do not use `shared/jogos-boot.js` (H5 / three.js / Cocos).
- The script starts the SDK request in the same tick (parallel with `.wasm`/`.data`), then on
  `DOMContentLoaded` calls `init('Unity')` and immediately `game.loadingStart()`. C# does not download
  the SDK again, but it still calls `JogosSDK.Init` in the first scene to consume
  `window.JOGOS_SDK_INIT_PROMISE` and initialize the C# singleton/modules/state (see below); that call
  normally resolves in the first frame. It does not trigger a second JS SDK download or `init('Unity')`;
  keep the SDK bootstrap in the page and never move it into C# after the engine has booted.
- **Do not force the integrator to replace the existing template**; a custom template, preprocessor
  or post-build injection is equally valid. `examples/unity-demo/Assets/WebGLTemplates/Jogos/` is
  only a reference example.
- If you reuse the demo's Player Settings, keep `webGLTemplate: PROJECT:Jogos`; `APPLICATION:`
  resolves to Unity's built-in template directory and fails with `Invalid WebGL template path`.
- A pending stylesheet blocks script execution, so the boot script must come before `style.css`.
- Multi-platform switch: `window.JOGOS_ENABLED = false`, or `?jogos=0` / `?platform=<other>`.
- Funnel timestamps for debugging: `window.JOGOS_BOOT` (`sdkUrl`, `startedAt`, `sdkLoadedAt`,
  `initResolvedAt`, `loadingStartedAt`, `error`); `?jogos_debug=1` prints them.
- Bound every layer with a timeout: the script request (10 s), `init` (12 s) and a C# guard
  (`WaitForSecondsRealtime`, 15 s) that fires `JSLibCallback_InitError` even if the JS callback is
  lost. `init` only resolves: when an embedded host never answers `@sdk/init`, the promise stays
  pending forever and the loading screen never ends.

## 3. Initialization and loading order

```csharp
using JogosGames.Engine.SDK;

JogosSDK.Init(
    () =>
    {
        // loadingStart was already reported by the page boot script.
        // Load the first playable scene here.
    },
    error =>
    {
        // Fail-safe: never leave the player on the loading screen.
        Debug.LogWarning("JogosSDK init failed: " + error);
        // Load the first playable scene anyway, without ads.
    });
```

- `Init` must complete before any other API, otherwise calls throw `460`.
- **Keep `JogosSDK.Init(...)` in the first scene even with page-first boot.** Page boot only runs the
  JS SDK's `init()` and keeps the promises on `window`; the C# `JogosSDK.Init` is the handshake that
  consumes `window.JOGOS_SDK_INIT_PROMISE`, creates the C# singleton and modules
  (`User` / `Game` / `Ad` / `Banner` / `Data` / `Goods` / `Friend`), copies `SystemInfo`, reads
  `JogosSDK_IsEnabled()` and sets `IsInitialized`. Without it, `IsInitialized` stays false and every
  other C# SDK API throws / becomes unusable. What is removed by page-first boot is only the second
  SDK download and JS `init()` — not the C# init call itself.
- Prefer the two-argument overload so failures (offline page, ad blocker, opened outside the platform)
  report a reason. The single-argument overload also invokes its callback on failure (without a
  reason); check `JogosSDK.IsInitialized` before SDK-driven UI.
- `loadingStart` (from the page boot script) and `loadingEnd` are mandatory. Call `loadingEnd` once
  when the player can start playing - in `Start`, after the first playable scene loads, or any
  equivalent game-ready point:

```csharp
JogosSDK.LoadingEnd();
```

- You can also attach the `JogosGamePlayable` component (only `JogosSDK.LoadingEnd();` inside) to the
  first playable scene. Duplicate calls are idempotent, and the call is a no-op when init failed.
- Check `JogosSDK.IsInitialized` before SDK-driven UI (ads, ranking, banner) and hide those entries
  when init failed.

## 4. Main-flow APIs

### Rewarded ads

```csharp
JogosSDK.Ad.RequestAd(
    JogosAdType.Rewarded,
    () => { /* onStarted */ },
    error => { /* onFailed: never grant */ },
    () => { /* onFinished: grant here only */ });
```

- Grant only in `onFinished`; never in `onError`.
- One request at a time; disable the button while a request is in flight.

### Interstitial ads

```csharp
JogosSDK.Ad.RequestAd(JogosAdType.Midgame, null, null, null);
```

- Only on level end, death or load; never on clicks or during combat.

### Save

- Use `PlayerPrefs` and call `PlayerPrefs.Save()`.
- Only the `PlayerPrefs` key syncs automatically; do not call `synchronizeToCloud` frequently.

```csharp
PlayerPrefs.SetInt("coins", coins);
PlayerPrefs.Save();
```

### Banner

- Use the `JogosBanner` component or `Resources/JogosBanner.prefab`, created after init succeeded.
- Do not call the H5 `banner.requestBanner` in Unity; a web-layer banner does not follow the canvas.

### Ranking

```csharp
JogosSDK.Game.CommitRankingData(rankName, "{\"number\":" + score + "}", success => { });
JogosSDK.Game.OpenRankingDialog(rankName, success => { });
```

- The ranking name and data type must match the developer console.

## 5. Verification

- `python tools/verify_integration.py <build-dir>`: static integration scan. For a Unity build
  output it only verifies the page side; for a Unity project folder it also scans game C# (not the
  SDK). Confirm `JogosSDK.Init`, `LoadingEnd`, `PlayerPrefs` and ad callbacks in the game code.
- `python tools/jogos_test.py <build-dir>`: runtime checks for init, required loading order and pause/resume.
- No `Uncaught` in the browser console; confirm the required `loadingStart` → `loadingEnd` order.
- The Network panel must show `jogos-sdk-v1.js` requested **before** the Unity loader finishes (the
  request must not be started by C#), and init + loadingStart trigger on `DOMContentLoaded` while
  wasm/data keeps loading in parallel.
- Official docs: <https://docs.jogos.com/guide/sdk/introduction.html>
- Runnable example: `examples/unity-demo/` (its `WebGLTemplates/Jogos/` is only a reference example).
