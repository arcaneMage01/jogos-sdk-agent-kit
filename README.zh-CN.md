[English](README.md) | [**简体中文**](README.zh-CN.md)

# Jogos SDK Agent Kit

面向 **AI agent 与开发者**的 Jogos 平台 SDK 接入工具包：一份可执行的接入契约、可直接运行的示例、
踩坑清单，以及自检脚本。

官方文档是面向人编写的，分散在 10 多页里；本仓库把它们压缩为 **agent 可以直接执行**的结构：

- `.agents/skills/` — 按引擎划分的技能；agent 只需读一个文件即可完成接入
- `examples/` — 四个可运行工程（H5 / Cocos / three.js / Unity），复制后即可改造
- `shared/jogos-bridge.js` — 与引擎无关的接入层，封装生命周期 / 广告 / 存档 / Banner 的常见坑
- `tools/` — 本地静态服务器与接入自检脚本

> 官方文档：<https://docs.jogos.com/guide/sdk/introduction.html>
> 覆盖范围：**H5 / Cocos / three.js / Unity WebGL**；四个示例都是同一个可玩的金币游戏。

> 本文档为 [英文版 README](README.md) 的中文译本；如两版存在差异，以英文版为准。

---

## 仓库结构

```
.
├── .agents/skills/
│   ├── jogos-sdk-core/            # Shared integration contract (read this first)
│   ├── jogos-h5-integration/      # Vanilla H5 / Canvas / Phaser / Construct
│   ├── jogos-cocos-integration/   # Cocos Creator 2.x / 3.x
│   ├── jogos-threejs-integration/ # three.js / PlayCanvas and other WebGL engines
│   └── jogos-publish/             # Store publishing through the Jogos MCP server
├── shared/
│   ├── jogos-bridge.js            # Engine-agnostic layer (shared by H5/three.js examples)
│   └── page-shell.js              # Browser default-behavior fixes (scroll/context menu/selection)
├── examples/
│   ├── h5-canvas/                 # Vanilla Canvas playable example (Coin Rush)
│   ├── threejs-demo/              # three.js playable example (Coin Orbit)
│   ├── cocos-demo/                # Full Cocos Creator 3.8.7 project (runtime-built UI)
│   └── unity-demo/                # Unity SDK source project + playable IAA demo (Loading/Game)
├── docs/
│   ├── main-flow.md               # Main flow: ads / banner / ranking / cloud save / IAP dedupe
│   ├── quickstart.md              # 30-minute integration path
│   ├── pitfalls.md                # 33 real pitfalls (symptom / cause / fix)
│   ├── requirements.md            # Platform requirements + ad rules + bundle limits
│   ├── acceptance.md              # Pre-submission acceptance checklist
│   └── publish-mcp.md             # Store publishing through the Jogos MCP server
└── tools/
    ├── serve.py                   # Local static server (no-store so edits take effect)
    ├── verify_integration.py      # Static scan of build output for integration points
    ├── jogos_observer.js          # Injected runtime observer (init / storage / pause hooks)
    └── jogos_test.py              # Playwright runtime test for the three gate checks
```

---

## 5 分钟跑起来

```bash
# 1. Start the local server (HTTP is required; SDK behavior differs under file://)
python tools/serve.py            # http://127.0.0.1:8080

# 2. Open an example
#    H5        http://127.0.0.1:8080/examples/h5-canvas/
#    three.js  http://127.0.0.1:8080/examples/threejs-demo/
#    Cocos     open examples/cocos-demo/ with Cocos Creator 3.8.7
#    Unity     open examples/unity-demo/ with Unity 2021.3 and press Play

# 3. Offline / no CDN: force mock mode (ads, save and banner are simulated locally)
http://127.0.0.1:8080/examples/h5-canvas/?mock=1
```

在 `localhost` 上官方 SDK 已经会模拟广告。`?mock=1` 仅在 SDK 脚本完全无法加载时作为兜底，
**绝不能用作验收证据**。

---

## 集成契约（所有引擎一致）

只有 `init` 的顺序是硬性要求；加载上报属于推荐项：

```js
// 1. Load the SDK script (index.html)
// <script src="https://www.jogos.com/sdk/jogos-sdk-v1.js"></script>

// 2. Initialize and await completion; no other API may be called before this
const systemInfo = await window.JOGOS_SDK.init();

// 3. Recommended (not mandatory): tell the platform loading started
await window.JOGOS_SDK.game.loadingStart();

// 4. Recommended (not mandatory): first bundle + first scene loaded, player can act
await window.JOGOS_SDK.game.loadingEnd();

// 5. Pause/resume (level end, menu open, focus loss)
await window.JOGOS_SDK.game.pause();
await window.JOGOS_SDK.game.continuePlay();
```

三条硬性规则：

1. **在 `init` 之前调用任何接口都会抛 `460`**，且 `init` 只能执行一次（请缓存 Promise）。
2. **`loadingStart` / `loadingEnd` 已不是强制项**，但推荐使用：`loadingStart` 放在 `init` 之后，
   `loadingEnd` 放在首个 bundle 与首个场景都加载完成之后。如果要上报，`loadingEnd` 必须表示
   "真正可玩"，绝不能是首帧渲染。
3. **激励广告只在 `onfinished` 发放奖励**，绝不能在 `onerror` 发放；不要依赖
   `onstarted → onfinished` 的顺序（存在直接走 `finished` 的路径）。

---

## 主流程（从这里开始）

95% 的接入方只需要下面四件事。完整细节、代码与坑点见 [docs/main-flow.md](docs/main-flow.md)。

| 能力 | 要点 |
|---|---|
| 激励 / 插屏 | 只在 `onfinished` 发放奖励；插屏只在关卡结束 / 死亡时展示；广告期间暂停 + 静音 + 屏蔽输入 |
| Banner | **Unity 使用 `JogosBanner` 预制体 / 组件；Cocos 使用 `JogosBannerUI` + `BannerUI.prefab`**；只有这两者之外的引擎才使用 H5 的 `banner.requestBanner`，且必须在尺寸变化时重新同步位置 |
| 排行榜 | 榜单名与数据类型必须与后台配置一致；第二个参数是 `{ dataType: value }`，例如 `{ "number": 1200 }` |
| 云存档 | Unity 使用 IndexedDB 并**保留 key `PlayerPrefs`**（其他 key 需要在后台配置）；localStorage 只能在 `init` 成功之后读写 |
| 内购 | 先写本地预订单，启动时对账并配合轮询兜底，游戏发放道具后再调用 `deliverGoods`（见 `PreOrderMgr.ts`） |

为什么 Banner 不能走 H5 方案：**Web 层广告不会跟随引擎 canvas**，视口变化时页面与游戏内布局会漂移。
必须由引擎组件把新的位置 / 尺寸推给页面；Unity / Cocos 的封装已经处理了这一点。

---

## 使用技能（面向 agent）

**方式 A：让 agent 直接读取本仓库**

把仓库路径告诉 agent，例如：

```
Before integrating the Jogos SDK, read jogos-sdk-agent-kit/.agents/skills/jogos-sdk-core/SKILL.md,
then follow .agents/skills/jogos-cocos-integration/SKILL.md.
Run tools/verify_integration.py when done.
```

**方式 B：把技能复制到你的游戏仓库（长期推荐）**

```bash
# Neutral cross-tool directory recognized by Claude Code / Cursor / Trae / Codex
cp -r .agents/skills/jogos-sdk-core .agents/skills/jogos-h5-integration <your-game>/.agents/skills/
```

> 注意：技能请放在 `.agents/skills/`（或 `.agent/skills/`），**不要只放在 `.trae/` / `.cursor/`**，
> 否则其他工具链将找不到它们。

**方式 C：一行式任务模板**

把下面这段直接交给 agent：

```
Integrate the Jogos SDK into the current game following .agents/skills/jogos-sdk-core/SKILL.md:
- init first, then loadingStart; loadingEnd once assets are ready
- pause/continuePlay on blur/focus; pause and mute during ads
- grant rewarded ads only on onfinished; interstitial only on level end
- save with a stable localStorage key; do not call synchronizeToCloud frequently
- run python tools/verify_integration.py <build-dir> when done
```

---

## 引擎支持矩阵

| 引擎 | 状态 | 接入方式 | 示例 |
|---|---|---|---|
| 纯 H5 / Canvas / Phaser / Construct | ✅ | HTML5 SDK + `shared/jogos-bridge.js` | `examples/h5-canvas` |
| three.js / PlayCanvas / Babylon | ✅ | 与 H5 相同 | `examples/threejs-demo` |
| Cocos Creator 3.x | ✅ | 平台 TypeScript 封装 + `JogosBridge.ts` | `examples/cocos-demo` |
| Cocos Creator 2.x | ✅ | 同一个 HTML5 SDK（API 完全一致） | 见 `jogos-cocos-integration` |
| Unity WebGL | ✅ | `JogosSDK` 源码工程（v1.3.1）+ 页面侧 `jogos-boot.js` + 可玩 IAA 示例 | `examples/unity-demo` |

---

## 提交前检查

两道关卡：对构建产物做静态扫描，以及在真实浏览器里做运行时测试。任一项需要修复时都会以非零码退出。

### 1. 静态扫描

```bash
python tools/verify_integration.py <your-build-dir>
```

检查内容包括：SDK 是否引入、init / loading 顺序、pause / continuePlay、激励奖励发放时机、Banner
容器、存档 key、移动端 CSS，以及遗留的调试代码。

### 2. 运行时测试（注入式观察器）

```bash
pip install playwright && playwright install chromium    # once
python tools/jogos_test.py <your-build-dir>
```

`tools/jogos_observer.js` 通过 Playwright 的 `addInitScript` 注入，因此会在页面每个脚本之前执行，
**无需改动任何游戏代码**。它会 hook `JOGOS_SDK.init`、`game.loadingStart`、`game.loadingEnd`、
`game.pause`、`game.continuePlay`、`Storage.prototype.*` 与 `IDBFactory.open`，然后只上报事实
（绝不重试或伪造调用）：

| 编号 | 检查项 | FAIL 含义 |
|---|---|---|
| 1.1–1.2 | `init()` 被调用并 resolve | SDK 缺失、被拦截，或 init 永不结束 |
| 1.3 | init resolve 之前没有存档访问 | 业务代码过早访问了 localStorage / IndexedDB |
| 2.1 | init 之后调用 `loadingStart`，之后调用 `loadingEnd` | 顺序错误；缺少 `loadingEnd` 仅为警告（上报是可选行为） |
| 3.1 / 3.3 | 失焦 → `game.pause()`，聚焦 → `game.continuePlay()` | 缺少焦点处理 |
| 3.2 / 3.4 | 游戏真的停下来并能恢复 | 调用了 `pause()` 但游戏仍在运行 |
| 3.5 | visibilitychange 暂停 / 恢复 | window blur 与标签切换都无法暂停游戏 |

```bash
python tools/jogos_test.py examples/h5-canvas --root .          # page loads ../../shared/*
python tools/jogos_test.py examples/cocos-demo/build/web-desktop
python tools/jogos_test.py http://127.0.0.1:8080/my-game/
python tools/jogos_test.py dist --headful --json report.json
```

`--root` 用于把父目录作为服务根（当页面引用 `../shared/...` 时需要）。

引擎暂停状态从 `JogosBridge.isPaused`、`cc.game` / `cc.director`、Phaser 的 `game.loop.running`，
或你自己提供的 `window.__JOGOS_GAME__.isPaused` 读取。**Unity WebGL 这些信号都不暴露**
（`Time.timeScale` 不向 JS 开放），因此检查 3.2 只能降级为 WARN，需要人工确认游戏是否真的停止、
音频是否静音。另外，只要观察到 `game.pause()` 调用，工具会额外记录一条 3.2b（INFO 级，
不参与 PASS/FAIL 判定）：间隔约 350ms 截两张页面截图逐字节比较——完全相同提示画面可能已冻结，
有差异则不代表任何结论（游戏逻辑停止后 UI/CSS 动画仍可能在动）。

即使没有 Playwright，也可以手动使用观察器——在 `<head>` 中最先加载它，并加上 `data-ui="1"`
显示屏幕角标：

```html
<script src="/tools/jogos_observer.js" data-ui="1"></script>
```

人工检查清单：[docs/acceptance.md](docs/acceptance.md)。历史坑点：[docs/pitfalls.md](docs/pitfalls.md)。

---

## 发布到商店（MCP）

通过两道关卡只证明构建产物**能跑**，并不等于把游戏上架。平台为后一半工作提供了 MCP server：

```
https://www.jogos.com/api/mcp           # production
```

十五个工具、三个权限范围（`games:read` / `games:write` / `games:publish`）：

```text
get_guidelines → list_catalog → check_game_name → upload_cover → create_game
              → upload_game_package → get_publish_status (qa) → publish_game
```

开始前需要知道五件事：

- **先查游戏名**：在传任何封面、视频、游戏包之前，`check_game_name` 必须返回 `available: true`；
  重名只会在后面的 `create_game` 才被拒，那时物料已经白传了
- 上传是**两步票据**：工具返回一次性 URL，文件字节 POST 到该 URL，绝不要把字节放进工具参数
- `publish_game` 仅提交审核，不会直接发布
- 提审会被后台自测拦截（`qa.checks`）：`SAVE_OPTION`，买断制游戏还需 demo 两项；
  缺失项会以 `GAME_VERSION_QA_ERROR` 返回
- `create_game` 的 `isAiGame` 由开发者自行设置（`1` = AI 游戏）：纯粹是游戏类型标记，便于平台归类，无其他行为

广告收益：游戏不接 Jogos SDK 也能通过 MCP 提交上架，但没有收益。要做广告变现，必须接入 SDK，
并在 `save_game_settings` 传 `"isAdService": true`，否则游戏内广告接口无法调用。

安装配置、已验证的响应结构、状态码、OAuth discovery 的坑，以及留给平台的待确认问题：
[docs/publish-mcp.md](docs/publish-mcp.md)。
面向 agent 的流程：[.agents/skills/jogos-publish/SKILL.md](.agents/skills/jogos-publish/SKILL.md)。

---

## 平台要求（摘要）

- 广告只能通过 Jogos SDK 请求；**禁止使用任何第三方广告 SDK**
- 插屏仅用于关卡切换 / 玩家死亡 / 地图加载；绝不能在按钮点击或战斗过程中展示
- 每个游戏都必须调用 `init`；`loadingStart` / `loadingEnd` 为推荐项，非强制
- 首包：PC ≤ 50MB，移动端 ≤ 25MB；总包体：PC ≤ 500MB，移动端 ≤ 250MB
- 必须支持 Chrome / Edge 以及移动端触摸；桌面端默认横屏
- 必须支持英文（排名前三的驳回原因）

完整要求：[docs/requirements.md](docs/requirements.md)。
