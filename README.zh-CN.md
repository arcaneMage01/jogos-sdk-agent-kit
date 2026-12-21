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
| Unity WebGL | ✅ | `JogosSDK` 源码工程（v1.4.0）+ 页面先行 `jogos-boot.js`（引擎启动前就开始下载 SDK 并 init）+ 可玩 IAA 示例 | `examples/unity-demo` |

---

## 完整流程（接入 → 提审上架）

一张图看完整条路径：接入 SDK → 过两道关卡 → 备好物料 → 通过 MCP 建游戏并提审。图中每个菱形都是真实的
分支，走错就会卡住。

```mermaid
flowchart TD
    START(["游戏准备接入"]) --> ENG{"引擎？"}
    ENG -->|"H5 / three.js / Cocos 2.x-3.x"| SK["对应引擎技能 jogos-ENGINE-integration<br/>+ jogos-sdk-core"]
    ENG -->|"Unity WebGL"| UNI["examples/unity-demo<br/>+ 页面侧 jogos-boot.js"]
    SK --> CORE
    UNI --> CORE
    CORE["init → loadingStart → 可玩 → loadingEnd<br/>广告 / 排行榜 / 存档 / Banner / 内购"]
    CORE --> ADS{"用 SDK 接广告？"}
    ADS -->|"接"| ADSY["isAdService: true<br/>自测多一项 SAVE_SDK，有广告收益"]
    ADS -->|"不接"| ADSN["isAdService: false<br/>照样能上架，但没有收益"]
    ADSY --> GATE
    ADSN --> GATE
    GATE["两道关卡<br/>python tools/verify_integration.py<br/>python tools/jogos_test.py"]
    GATE -->|"失败"| FIX["修复构建并重跑"]
    FIX --> GATE
    GATE -->|"通过"| ZIP["打包成 .zip<br/>首包 PC 50MB / 移动 25MB，总计 500MB"]
    ZIP --> ART["物料：封面 1920x1080 + 800x800，单张上限 2MB<br/>宣传 mp4 上限 50MB，并定好英文名"]
    ART --> NAME{"check_game_name 查重"}
    NAME -->|"DUPLICATE 重名"| RN["让用户换一个英文名"]
    RN --> NAME
    NAME -->|"available: true"| UP["upload_cover + upload_video<br/>视频 status 必须为 ready"]
    UP --> CG["create_game - 第一步<br/>isAiGame 必须先与用户确认"]
    CG --> SG["save_game_settings - 第二步<br/>引擎 / 平台 / V1.0.0<br/>isAdService 必须先与用户确认"]
    SG --> UG["upload_game_package<br/>4MB 分片 → completeUrl"]
    UG --> GD["轮询 get_game，等 gameFileUrl 变成真实路径<br/>errorCode 548 = 成功"]
    GD --> INREV{"get_publish_status<br/>是否在审核中？"}
    INREV -->|"否"| QA{"qa.checks 全部通过？"}
    INREV -->|"是，且可撤回"| WD["撤回待审版本<br/>MCP 撤回接口：待补充 PENDING"]
    WD --> QA
    INREV -->|"是，且不可撤回"| WAIT["等官方审核通过/驳回<br/>不要重复提交"]
    WAIT --> RV
    QA -->|"否"| CS["后台自测页保存<br/>SAVE_OPTION / SAVE_SDK / demo 两项"]
    CS --> QA
    QA -->|"是"| PG["publish_game<br/>只提交审核，不会直接上线"]
    PG --> RV{"审核结果"}
    RV -->|"通过"| LIVE(["商店上架"])
    RV -->|"驳回"| FIX
```

各分支对应动作：

| 分支 | 走向 | 处理方式 |
|---|---|---|
| 引擎 | H5 / three.js / Cocos / Unity | 读对应引擎技能——API 一致，封装不同 |
| 广告 | 接 / 不接 | `save_game_settings` 的 `isAdService`；只有 `true` 且真接了 SDK 才有收益，也只有 `true` 会让自测多出 `SAVE_SDK` |
| 两道关卡 | 通过 / 失败 | 非零退出即停；每个 FAIL 都要解释清楚再继续 |
| `check_game_name` | 可用 / 重名 | 重名就停下、什么都不传，先换名——重名只会在后面的 `create_game` 才被拒 |
| 已在审核中（`versionStatus = 0`） | 可撤回 / 不可撤回 | 可撤回：先撤回再提审（MCP 暂无撤回接口，先用后台撤回，再轮询到 `versionStatus` 离开 `0`）；不可撤回：只能等官方通过或驳回，绝不重复提交 |
| `qa.checks` | 通过 / 缺项 | 缺项是后台操作（`SAVE_OPTION`、`SAVE_SDK`、demo 两项），否则 `publish_game` 返回 `GAME_VERSION_QA_ERROR` |
| 审核 | 通过 / 驳回 | 驳回读 `refuseMessage`，修完重传新版本再提审 |

各阶段细节：接入 → [docs/main-flow.md](docs/main-flow.md)；关卡 → [docs/acceptance.md](docs/acceptance.md)；
发布 → [docs/publish-mcp.md](docs/publish-mcp.md) 与
[.agents/skills/jogos-publish/SKILL.md](.agents/skills/jogos-publish/SKILL.md)。

### 几条容易踩的说明

- 不确定 token 属于哪个开发者账号时，先调 `whoami` / `get_user_info`。
- `check_game_name` 要在**任何**封面、视频、游戏包上传之前跑；`create_game` 提交时还会再校验一次。
- `isAiGame`（建游戏）和 `isAdService`（第二步）必须问用户，别照抄示例。
- 已提交过的游戏迭代：提审前先 `get_publish_status`；审核中（`versionStatus = 0`、`pendingReview: true`）
  绝不能再提交一次——仍可撤回就去后台撤回，不可撤回就等官方通过或驳回。
- `publish_game` 只进审核，是否上架由平台决定。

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
