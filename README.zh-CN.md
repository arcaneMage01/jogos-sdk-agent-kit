[English](README.md) | [**简体中文**](README.zh-CN.md)

# Jogos SDK Agent Kit

面向 **AI agent 与开发者**的 Jogos 平台 SDK 接入工具包：一份可执行的接入契约、可直接运行的示例、
踩坑清单，以及自检脚本。

官方文档是面向人编写的，分散在 10 多页里；本仓库把它们压缩为 **agent 可以直接执行**的结构：

- `.agents/skills/` — 按引擎划分的技能；agent 只需读一个文件即可完成接入
- `examples/` — 四个可运行工程（H5 / Cocos / three.js / Unity），复制后即可改造
- `shared/jogos-boot.js` + `shared/jogos-bridge.js` — 页面先行 SDK 启动（在 `<head>` 中立即开始下载，`DOMContentLoaded` 时触发 `init` + `loadingStart`）以及与引擎无关的接入层，封装生命周期 / 广告 / 存档 / Banner 的常见坑
- `tools/` — 本地静态服务器与接入自检脚本

> 官方文档：<https://docs.jogos.com/guide/sdk/introduction.html>
> 覆盖范围：**H5 / Cocos / three.js / Unity WebGL**；四个示例都是同一个可玩的金币游戏。

> **平台 SDK 接入是所有上架游戏都必须的——可选的是“是否接入广告”。** 每个游戏都必须加载 SDK
> 并完成规定的生命周期（`init` → `loadingStart` → `loadingEnd`），即使是永远不展示广告的免费游戏
> 也一样。唯一**必须由用户确认、禁止盲猜**的是：这个游戏是否需要接入广告（广告变现）。请在改动
> 代码前和 `save_game_settings` 前向用户确认。`isAdService` 与初始广告确认联动：确认接入广告时**必须
> 开启**（`true`）；不接广告时**不需要开启**。
>
> **已上线游戏（仅接入/更新）：** 如果用户只是接入或更新已上线的游戏，跳过广告设置询问，不要修改
> 任何已有设置（`save_game_settings`、`isAdService` 等），除非用户明确要求；保持现有设置和广告行为。
> **更新例外——新增广告接入：** 如果更新版本新增了广告接入，而该游戏之前的上架配置没有开启广告服务，
> 则必须明确询问用户是否开启广告服务——仅询问，不自行判定；不开启会导致审核被拒。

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
│   ├── jogos-publish/             # Store publishing through the Jogos MCP server
│   ├── jogos-online-qa/           # Manual online QA (QATool) gate: hand-off card + steps
│   └── jogos-cover-art/           # Store cover / key visual generation (1920x1080 + 800x800)
├── shared/
│   ├── jogos-boot.js              # Page-first SDK boot (download in head, init+loadingStart on DOMContentLoaded)
│   ├── jogos-bridge.js            # Engine-agnostic layer (reuses jogos-boot; shared by H5/three.js examples)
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
│   ├── publish-mcp.md             # Store publishing through the Jogos MCP server
│   ├── online-qa.md               # First-submission online QA manual (QATool) + agent hand-off card — English + 中文
│   ├── webgl-optimizer.md         # Unity WebGL Optimizer guide (ASTC 8x8 / global settings / audio) — English + 中文
│   └── ChangeLogs/                # Dated change log, one file per day (YYYY-MM-DD.md)
└── tools/
    ├── serve.py                   # Local static server (no-store, Content-Encoding for .br/.gz WebGL builds)
    ├── compress_covers.py         # Cover compression for upload (JPG/JPEG or PNG, <= 2 MB, TinyPNG-style)
    ├── verify_integration.py      # Static scan of build output (Unity: project source too) for integration points
    ├── jogos_observer.js          # Injected runtime observer (init / storage / pause hooks)
    ├── jogos_test.py              # Playwright runtime test for the three gate checks
    ├── build_unity_jslib.py       # Rebuild Unity jslib into the Emscripten-safe __postset layout
    └── test_unity_jslib.js        # Simulated Emscripten linking check for the Unity jslib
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

所有游戏都必须走完生命周期：`init` → `loadingStart` → 首个 bundle / 场景加载完成 → `loadingEnd`。

```js
// 1. index.html <head>：立即开始下载 SDK，并在 DOMContentLoaded 时调用 init + loadingStart，
//    与引擎 / 游戏资源并行加载（禁止在引擎启动后再由游戏代码下载或初始化 SDK，否则会变成串行等待）
// <script src="shared/jogos-boot.js"></script>

// 2. 游戏代码：与 SDK 启动并行加载资源，然后等待页面侧启动 Promise
await loadAssets();
const systemInfo = await window.JOGOS_SDK_BOOT_PROMISE; // init 与 loadingStart 已经在页面侧完成

// 3. 必须：首个 bundle + 首个场景就绪、真正可玩后上报
await window.JOGOS_SDK.game.loadingEnd();

// 4. 暂停 / 恢复（关卡结束、菜单、失焦）
await window.JOGOS_SDK.game.pause();
await window.JOGOS_SDK.game.continuePlay();
```

如果没有使用启动脚本，请从 `index.html` 加载 SDK，并在
`document.addEventListener('DOMContentLoaded', ...)` 里调用 `init()` + `loadingStart()`。Unity 使用
自带的 `jogos-boot.js`；Cocos 通过 `build-templates/web-mobile/` 复用同一个页面启动脚本（参考
`examples/cocos-demo/`）。

四条硬性规则：

1. **页面先行启动**：在 `index.html` `<head>` 中开始下载 SDK，`DOMContentLoaded` 时调用 `init()` +
   `loadingStart()`，与引擎 / 资源并行。`init` 之前调用任何接口都会抛 `460`，且 `init` 只能执行一次
   （复用页面侧 Promise / 缓存 Promise）。
2. **`loadingStart` 与 `loadingEnd` 都是必须的**：`loadingStart` 紧跟在 `init` 之后，`loadingEnd`
   放在首个 bundle 与首个场景加载完成之后。`loadingEnd` 必须表示"真正可玩"，绝不能是首帧渲染。
3. **激励广告只在 `onfinished` 发放奖励**，绝不能在 `onerror` 发放；不要依赖
   `onstarted → onfinished` 的顺序（存在直接走 `finished` 的路径）。
4. **是否接入广告是可选项，但必须由用户明确确认（禁止盲猜）。** 最初的广告确认直接决定
   `isAdService`：确认接广告必须开启（`true`），不接广告不需要开启。不接广告不会免除 SDK 接入与
   生命周期，只是不调用广告接口。已上线游戏如果只是接入或更新，跳过该确认，保持现有设置和广告行为，
   除非用户明确要求修改——**例外**：若更新版本新增广告接入而原配置未开启广告服务，必须明确询问用户
   是否开启广告服务（仅询问，不自行判定）。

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
先确认本游戏是否接入广告——禁止盲猜（SDK 接入本身是必须的）。已上线游戏如果只是接入或更新，跳过
询问，保持现有设置，除非用户明确要求修改。例外：若更新新增广告接入而原配置未开启广告服务，必须
询问用户是否开启广告服务——仅询问，不自行判定。
随后按以下技能把 Jogos SDK 接入当前游戏：.agents/skills/jogos-sdk-core/SKILL.md
- 页面先行启动：index.html <head> 中引入 jogos-boot.js，DOMContentLoaded 时 init + loadingStart，与资源并行
- 可玩后调用 loadingEnd（所有生命周期调用均为必须）
- pause/continuePlay on blur/focus; pause and mute during ads
- grant rewarded ads only on onfinished; interstitial only on level end
- save with a stable localStorage key; do not call synchronizeToCloud frequently
- run python tools/verify_integration.py <build-dir> when done
```

生成商店封面图请阅读
[.agents/skills/jogos-cover-art/SKILL.md](.agents/skills/jogos-cover-art/SKILL.md)——1920×1080 横版与
800×800 方形为必需，1080×1920 竖版为可选。封面建议使用 **JPG/JPEG**；生成后用
`python tools/compress_covers.py <files-or-dir> -o <out-dir>` 压缩（需 Pillow，可选
`pip install imagequant` 获得 TinyPNG 级 PNG 压缩）。

---

## 引擎支持矩阵

| 引擎 | 状态 | 接入方式 | 示例 |
|---|---|---|---|
| 纯 H5 / Canvas / Phaser / Construct | ✅ | 页面先行 `shared/jogos-boot.js` + HTML5 SDK + `shared/jogos-bridge.js` | `examples/h5-canvas` |
| three.js / PlayCanvas / Babylon | ✅ | 与 H5 相同（页面先行 `jogos-boot.js`） | `examples/threejs-demo` |
| Cocos Creator 3.x | ✅ | 页面先行 `jogos-boot.js` 构建模板 + 平台 TypeScript 封装 + `JogosBridge.ts` | `examples/cocos-demo` |
| Cocos Creator 2.x | ✅ | 同一个 HTML5 SDK（API 完全一致）+ 页面先行 `jogos-boot.js` | 见 `jogos-cocos-integration` |
| Unity WebGL | ✅ | `JogosSDK` 源码工程（v1.4.1）+ 页面先行 `jogos-boot.js`（`<head>` 中开始下载，`DOMContentLoaded` 时 `init` + `loadingStart`）+ 可玩 IAA 示例（`webGLTemplate: PROJECT:Jogos`） | `examples/unity-demo` |

---

## 完整流程（确认广告 → 接入 SDK → 提审上架）

一张图看完整条路径：**先问用户本游戏是否接入广告（禁止盲猜）**，然后接入必须的 SDK 生命周期、过两道
关卡、备好物料，再通过 MCP 建游戏并提审。图中每个菱形都是真实的分支，走错就会卡住。已上线游戏如果
只是接入或更新，跳过广告询问，保持现有设置（`isAdService`、`save_game_settings` 等），除非用户明确要求修改。
**例外：** 若更新新增广告接入而原配置未开启广告服务，必须明确询问用户是否开启广告服务（仅询问，
不自行判定）。

```mermaid
flowchart TD
    START(["游戏准备接入"]) --> ASK{"先向用户确认：<br/>本游戏是否接入广告？"}
    ASK -->|"接"| ADSY["接入广告<br/>isAdService: true<br/>SDK 接入仍然必须"]
    ASK -->|"不接"| ADSN["不调用广告 / 无广告收益<br/>isAdService 无需开启<br/>SDK 接入仍然必须"]
    ADSY --> ENG{"引擎？"}
    ADSN --> ENG
    ENG -->|"H5 / three.js / Cocos 2.x-3.x"| SK["对应引擎技能 jogos-ENGINE-integration<br/>+ jogos-sdk-core"]
    ENG -->|"Unity WebGL"| UNI["examples/unity-demo<br/>+ 页面侧 jogos-boot.js"]
    SK --> CORE
    UNI --> CORE
    CORE["必须：页面先行启动（<head> 下载，DOMContentLoaded 时 init+loadingStart）<br/>init → loadingStart → 可玩 → loadingEnd<br/>广告（仅已确认时）/ 排行榜 / 存档 / Banner / 内购"]
    CORE --> GATE["两道关卡<br/>python tools/verify_integration.py<br/>python tools/jogos_test.py"]
    GATE -->|"失败"| FIX["修复构建并重跑"]
    FIX --> GATE
    GATE -->|"通过"| ZIP["打包成 .zip<br/>首包 PC 50MB / 移动 25MB，总计 500MB"]
    ZIP --> ART["物料：封面 1920x1080 + 800x800（用 jogos-cover-art），单张上限 2MB<br/>宣传 mp4 上限 50MB，并定好英文名"]
    ART --> NAME{"check_game_name 查重"}
    NAME -->|"DUPLICATE 重名"| RN["让用户换一个英文名"]
    RN --> NAME
    NAME -->|"available: true"| UP["upload_cover + upload_video<br/>视频 status 必须为 ready"]
    UP --> CG["create_game - 第一步<br/>isAiGame 必须先与用户确认"]
    CG --> SG["save_game_settings - 第二步<br/>引擎 / 平台 / V1.0.0<br/>isAdService 与初始广告确认联动<br/>（接广告必须 true，不接无需开启）"]
    SG --> UG["upload_game_package<br/>4MB 分片 → completeUrl"]
    UG --> GD["轮询 get_game，等 gameFileUrl 变成真实路径<br/>errorCode 548 = 成功"]
    GD --> INREV{"get_publish_status<br/>是否在审核中？"}
    INREV -->|"否"| QA{"qa.checks 全部通过？"}
    INREV -->|"是，且可撤回"| WD["撤回待审版本<br/>MCP 撤回接口：待补充 PENDING"]
    WD --> QA
    INREV -->|"是，且不可撤回"| WAIT["等官方审核通过/驳回<br/>不要重复提交"]
    WAIT --> RV
    QA -->|"否"| CS["后台手动在线 QA<br/>Preview with QATool → Options 保存 → Side columns 保存 → Submit<br/>agent 输出 QA 信息卡 + 链接"]
    CS --> QA
    QA -->|"是"| PG["publish_game<br/>只提交审核，不会直接上线"]
    PG --> RV{"审核结果"}
    RV -->|"通过"| LIVE(["商店上架"])
    RV -->|"驳回"| FIX
```

各分支对应动作：

| 分支 | 走向 | 处理方式 |
|---|---|---|
| 广告 | 接 / 不接 | **先问用户，禁止盲猜。** 两个分支都必须接入 SDK 并走完生命周期；`save_game_settings` 的 `isAdService` 与初始广告确认联动——接广告必须开启（`true`），不接广告不需要开启。只有 `true` 且真实接入广告才有收益，也只有 `true` 会让自测多出 `SAVE_SDK`。已上线更新保持现有设置/广告行为，跳过询问，除非用户明确要求修改——**例外**：若更新新增广告接入而原配置未开启广告服务，必须询问用户是否开启（仅询问，不自行判定） |
| 更新新增广告接入 | 原配置未开启广告服务 | 停止并明确询问用户是否开启广告服务——仅询问，不自行判定；不开启会导致审核被拒 |
| 引擎 | H5 / three.js / Cocos / Unity | 读对应引擎技能——API 一致，封装不同 |
| 两道关卡 | 通过 / 失败 | 非零退出即停；每个 FAIL 都要解释清楚再继续 |
| `check_game_name` | 可用 / 重名 | 重名就停下、什么都不传，先换名——重名只会在后面的 `create_game` 才被拒 |
| 已在审核中（`versionStatus = 0`） | 可撤回 / 不可撤回 | 可撤回：先撤回再提审（MCP 暂无撤回接口，先用后台撤回，再轮询到 `versionStatus` 离开 `0`）；不可撤回：只能等官方通过或驳回，绝不重复提交 |
| `qa.checks` | 通过 / 缺项 | 缺项需要在后台手动完成在线 QA（`Preview with QATool` → Options **Save** → Side columns **Save** → **Submit**；`SAVE_OPTION`、`SAVE_SDK`、demo 两项）。agent 必须按 [docs/online-qa.zh-CN.md](docs/online-qa.zh-CN.md) 输出交接信息卡 + QA 链接；在此之前 `publish_game` 返回 `GAME_VERSION_QA_ERROR` |
| 审核 | 通过 / 驳回 | 驳回读 `refuseMessage`，修完重传新版本再提审 |

各阶段细节：接入 → [docs/main-flow.md](docs/main-flow.md)；关卡 → [docs/acceptance.md](docs/acceptance.md)；
发布 → [docs/publish-mcp.md](docs/publish-mcp.md) 与
[.agents/skills/jogos-publish/SKILL.md](.agents/skills/jogos-publish/SKILL.md)；在线 QA →
[docs/online-qa.zh-CN.md](docs/online-qa.zh-CN.md) 与
[.agents/skills/jogos-online-qa/SKILL.md](.agents/skills/jogos-online-qa/SKILL.md)。

### 几条容易踩的说明

- **改动代码前和发布前先向用户确认本游戏是否接入广告，禁止盲猜。** 不接广告仍然必须接入 SDK 并完成
  `init` → `loadingStart` → `loadingEnd`，只是不调用广告接口，`isAdService` 无需开启。已上线游戏如果
  只是接入或更新，跳过该确认，保持现有设置，除非用户明确要求修改——**例外**：若更新版本新增广告
  接入而原配置未开启广告服务，必须明确询问用户是否开启广告服务（仅询问，不自行判定）。
- **页面先行启动**：在 `<head>` 中引入 `jogos-boot.js`，立即开始下载 SDK，并在 `DOMContentLoaded` 时
  调用 `init` + `loadingStart`，与引擎 / 资源并行加载。禁止在引擎启动后再由游戏代码下载或初始化 SDK，
  否则会变成串行等待。
- 不确定 token 属于哪个开发者账号时，先调 `whoami` / `get_user_info`。
- `check_game_name` 要在**任何**封面、视频、游戏包上传之前跑；`create_game` 提交时还会再校验一次。
- `isAiGame`（建游戏）和广告接入决定（联动第二步的 `isAdService`）必须问用户，别照抄示例；已上线更新复用现有设置，跳过询问，除非用户明确要求修改——**例外**：若更新新增广告接入而原配置未开启广告服务，必须询问用户是否开启广告服务（仅询问，不自行判定）。
- 如果无法明确用户是创建新游戏还是更新已有游戏（例如只提供了压缩包或工程目录），禁止自行猜测，先询问用户。
- 已提交过的游戏迭代：提审前先 `get_publish_status`；审核中（`versionStatus = 0`、`pendingReview: true`）
  绝不能再提交一次——仍可撤回就去后台撤回，不可撤回就等官方通过或驳回。
- `publish_game` 只进审核，是否上架由平台决定。
- **在线 QA 是最后一道手动关卡**：MCP 最后一步处理完（`get_publish_status` / `publish_game` 返回
  `GAME_VERSION_QA_ERROR`）后，agent 必须输出交接信息卡与链接
  `https://developer.jogos.com/qa?gid={gid}&version=V1.0.0&project=reserveProject&tid={tid}`——`gid`
  = MCP `gameId`，`tid` = `whoami` / `get_user_info` 的 `userId`（禁止猜测）。操作手册：
  [docs/online-qa.zh-CN.md](docs/online-qa.zh-CN.md)。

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
pip install playwright    # once；优先用本机 Chrome/Edge，没有则 playwright install chromium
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
| 2.1 | init 之后调用 `loadingStart`，之后调用 `loadingEnd` | 顺序错误或缺少任一调用（两者均为必须） |
| 3.1 / 3.3 | 失焦 → `game.pause()`，聚焦 → `game.continuePlay()` | 缺少焦点处理 |
| 3.2 / 3.4 | 游戏真的停下来并能恢复 | 调用了 `pause()` 但游戏仍在运行 |
| 3.5 | visibilitychange 暂停 / 恢复 | window blur 与标签切换都无法暂停游戏 |

`jogos_test.py` 会把 Unity 的 `/idbfs` 与 `UnityCache` IndexedDB 作为引擎存储单独报告（`1.3a`/`1.3b` WARN/INFO，不算 `1.3` FAIL），避免误判为业务存档。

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

> **MCP server 只负责发布，不负责也不教授 SDK 接入。**
> 在连接、上传或调用任何发布工具之前，必须先按本仓库完成接入：从 [`AGENTS.md`](AGENTS.md)
> （agent 路由入口）开始，或把本 README 当开发者总览，并遵循其指引的接入流程。不要从
> MCP 的工具描述里推断 SDK 接入规则。

```
https://www.jogos.com/api/mcp           # production
```

十五个工具、三个权限范围（`games:read` / `games:write` / `games:publish`）：

```text
get_guidelines → list_catalog → check_game_name → upload_cover → create_game
              → upload_game_package → get_publish_status (qa) → publish_game
```

封面素材：使用 [`jogos-cover-art` skill](.agents/skills/jogos-cover-art/SKILL.md) 生成——横版 16:9
1920×1080 与方形 1:1 800×800 为必需（横版在前，建议 **JPG/JPEG**，单张 ≤ 2MB）。生成后用
`python tools/compress_covers.py <files-or-dir> -o <out-dir>` 压缩。

开始前需要知道七件事：

- **先向用户确认是否接入广告（禁止盲猜）**：改动代码前和 `save_game_settings` 前都要问；无论接不接
  广告，SDK 接入与生命周期都是必须的；`isAdService` 与初始广告确认联动（接广告必须开启 `true` /
  不接无需开启）；已上线更新跳过询问并保持现有设置，除非用户明确要求修改——**例外**：若更新新增
  广告接入而原配置未开启广告服务，必须明确询问用户是否开启广告服务（仅询问，不自行判定）
- **先查游戏名**：在传任何封面、视频、游戏包之前，`check_game_name` 必须返回 `available: true`；
  重名只会在后面的 `create_game` 才被拒，那时物料已经白传了
- 上传是**两步票据**：工具返回一次性 URL，文件字节 POST 到该 URL，绝不要把字节放进工具参数
- `publish_game` 仅提交审核，不会直接发布
- 提审会被后台**手动在线 QA** 拦截（`qa.checks`）：`SAVE_OPTION`（Options 已保存）、接入广告时的
  `SAVE_SDK`（Side columns SDK 检测），买断制游戏还需 demo 两项；缺项时（或 `publish_game` 返回
  `GAME_VERSION_QA_ERROR`），agent 必须输出交接信息卡 + 链接
  `https://developer.jogos.com/qa?gid={gid}&version=V1.0.0&project=reserveProject&tid={tid}`——
  手册：[docs/online-qa.zh-CN.md](docs/online-qa.zh-CN.md)
- `create_game` 的 `isAiGame` 由开发者自行设置（`1` = AI 游戏）：纯粹是游戏类型标记，便于平台归类，无其他行为
- **`save_game_settings` 的可选模块默认关闭**：在 `save_game_settings` 里只有广告决策需要向用户确认，
  其余可选模块不需要逐项询问；用户模块选项仅当游戏确实使用道具商城、好友关系，或游戏有自己服务端时
  才启用，启用后必须接入 [Jogos 用户系统](https://docs.jogos.com/guide/sdk/user.html)

广告收益：**所有游戏都必须接入 Jogos SDK**，但不接广告就没有收益。要做广告变现，必须由用户确认
需要广告，接入 SDK + 广告调用，并在 `save_game_settings` 传 `"isAdService": true`，否则游戏内广告接口
无法调用。用户不接广告时，保留必须的 SDK 接入、不调用广告接口，`isAdService` 无需开启。已上线更新
保持现有 `isAdService` 设置和广告行为，除非用户明确要求修改。**例外：** 若更新版本新增广告接入而
原上架配置未开启广告服务，必须明确询问用户是否开启广告服务——仅询问，不自行判定；不开启会导致审核
被拒。

安装配置、已验证的响应结构、状态码，以及留给平台的待确认问题：
[docs/publish-mcp.md](docs/publish-mcp.md)。
面向 agent 的流程：[.agents/skills/jogos-publish/SKILL.md](.agents/skills/jogos-publish/SKILL.md)；
在线 QA：[.agents/skills/jogos-online-qa/SKILL.md](.agents/skills/jogos-online-qa/SKILL.md)；
封面素材：[.agents/skills/jogos-cover-art/SKILL.md](.agents/skills/jogos-cover-art/SKILL.md)。

---

## 平台要求（摘要）

- 商店封面：横版 1920×1080 + 方形 800×800，建议 **JPG/JPEG**，单张 ≤ 2MB
- **所有游戏都必须接入 Jogos SDK**——是否接入广告可选项，但新接入必须向用户确认（禁止盲猜）：只有用户
  确认接入广告时才开启 `isAdService`，禁止自行假定；已上线更新保持现有设置——**例外**：若更新新增
  广告接入而原配置未开启广告服务，必须明确询问用户是否开启广告服务（仅询问，不自行判定）
- 广告只能通过 Jogos SDK 请求；**禁止使用任何第三方广告 SDK**
- 插屏仅用于关卡切换 / 玩家死亡 / 地图加载；绝不能在按钮点击或战斗过程中展示
- 每个游戏都必须调用 `init` 并完成 `loadingStart` → `loadingEnd`；免费无广告的游戏同样要接入 SDK
  与生命周期，只是不调用广告接口
- 首包：PC ≤ 50MB，移动端 ≤ 25MB；总包体：PC ≤ 500MB，移动端 ≤ 250MB
- 必须支持 Chrome / Edge 以及移动端触摸；桌面端默认横屏
- 必须支持英文（排名前三的驳回原因）

完整要求：[docs/requirements.md](docs/requirements.md)。
