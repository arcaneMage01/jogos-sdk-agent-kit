---
name: "jogos-unity-integration"
description: "Minimal Jogos SDK integration for Unity WebGL: page-first SDK preload and init, C# init/loadingEnd, rewarded and interstitial ads, PlayerPrefs cloud save, banner and ranking. Invoke when the user asks to integrate the Jogos SDK into a Unity WebGL game."
---

# Unity Jogos SDK Integration

Minimal integration only: init, loading order, ads, save, banner and ranking. Do not copy internal
project pipelines or framework-specific code.

## 1. Import the SDK

- Import `Assets/_JogosSDK` (the official `.unitypackage`, or copy it from
  `examples/unity-demo/Assets/_JogosSDK`).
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
  `examples/unity-demo/Assets/WebGLTemplates/Jogos/TemplateData/jogos-boot.js`.
- The script starts the SDK request in the same tick (parallel with `.wasm`/`.data`), calls
  `init('Unity')`, then `game.loadingStart()`. The C# side only consumes
  `window.JOGOS_SDK_INIT_PROMISE`, so it resolves in the first frame instead of downloading.
- **Do not force the integrator to replace the existing template**; a custom template, preprocessor
  or post-build injection is equally valid. `examples/unity-demo/Assets/WebGLTemplates/Jogos/` is
  only a reference example.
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
- The two-argument overload is required in practice: a failed init (offline page, ad blocker, game
  opened outside the platform) must be reported instead of hanging.
- `loadingEnd` is called once when the player can start playing - in `Start`, after the first
  playable scene loads, or any equivalent game-ready point:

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

- `python tools/verify_integration.py <build-dir>`: static integration scan.
- `python tools/jogos_test.py <build-dir>`: runtime checks for init, loading order and pause/resume.
- No `Uncaught` in the browser console; if loading is reported, confirm `loadingStart` → `loadingEnd`.
- The Network panel must show `jogos-sdk-v1.js` requested **before** the Unity loader finishes (the
  request must not be started by C#).
- Official docs: <https://docs.jogos.com/guide/sdk/introduction.html>
- Runnable example: `examples/unity-demo/` (its `WebGLTemplates/Jogos/` is only a reference example).
