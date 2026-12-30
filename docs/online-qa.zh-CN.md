[English](online-qa.md) | [**简体中文**](online-qa.zh-CN.md)

# 首次提交：在线 QA 检测操作手册

MCP 发布流程负责创建草稿、保存设置、上传物料和游戏包。**最后一道关卡是在线 QA 检测**，并且它是
**手动步骤**：Jogos MCP server 无法代办。只要当前版本还没有保存 QA 结果，`publish_game` 就会拒绝
提交（`GAME_VERSION_QA_ERROR`）。

本手册是**首次提交**（版本 `V1.0.0`）的逐步操作说明，同时定义了 MCP 最后一步完成后，agent 必须
输出的「信息卡」以及直达 QA 页面的链接。

官方参考：[QA 质量测试教程](https://docs.jogos.com/zh-cn/guide/qa_introduction.html) ·
[游戏发布流程](https://docs.jogos.com/zh-cn/guide/game-publishing-process.html) ·
MCP 自测关卡：[publish-mcp.md](publish-mcp.md) §4 ·
Agent 技能：[`jogos-online-qa`](../.agents/skills/jogos-online-qa/SKILL.md)。

---

## 一、Agent 交接：什么时候输出、输出什么

触发条件 —— MCP 流程一旦到达 QA 关卡：

- `get_publish_status(gameId).qa.checks` 存在 `passed: false` 的项（见 `qa.missing`），或
- `publish_game` 返回 `GAME_VERSION_QA_ERROR`。

此时 agent **必须停止继续提审，并输出下面的交接信息卡 + 直达 QA 链接**。在 QA 结果保存、`qa.checks`
全部通过之前，不要再调用 `publish_game`，也不要告诉开发者「已提交审核」。

写信息卡前，先通过 MCP 解析以下值（禁止猜测）：

| 占位符 | 取值 | MCP 来源 |
|---|---|---|
| `{gid}` | 游戏 ID（`gameId`） | `get_game(gameId)` / `list_games(...)` / `create_game` 的返回 |
| `{tid}` | 开发者账号 ID（`userId`） | `whoami` / `get_user_info` |
| 版本 | 首次通过 MCP 提交为 `V1.0.0` | `get_game(gameId).version` / `get_publish_status(gameId)` |
| 项目 | `reserveProject`（Reserve Version Game Project） | 该后台页面固定参数 |

### 交接信息卡（复制并填入实际值）

```markdown
> ### 最后一步 —— 提审前完成在线 QA 检测
>
> MCP 发布流程已处理完所有能自动完成的部分。**最后一道关卡是在线 QA 检测**，需要你在
> Jogos Developer Portal 手动完成，MCP 无法代办。
>
> - **游戏：** {gameName}
> - **gid**（gameId）：`{gid}`
> - **tid**（开发者 userId）：`{tid}`
> - **版本：** `V1.0.0`
> - **项目：** `reserveProject`
>
> **打开在线 QA：** https://developer.jogos.com/qa?gid={gid}&version=V1.0.0&project=reserveProject&tid={tid}
>
> **需要登录：** 请在已登录 Jogos 开发者账号的浏览器中打开该链接（之前已登录且 cookie 未过期时可直接进入）。
>
> 1. 打开链接，点击 **Preview with QATool**。
> 2. **Tools → Options**：设置屏幕方向和兼容的屏幕比例，然后点击 **Save**。
> 3. **Tools → Side columns**：运行游戏，完成所有带 `*` 的必检项，然后点击 **Save**。
> 4. 在 QA 工具中点击 **Submit**。
> 5. 完成后回复我 —— 我会重新检查 `get_publish_status` 并提交版本审核。
>
> 操作手册：docs/online-qa.zh-CN.md（Jogos SDK Agent Kit）。
```

信息卡规则：

- 链接保持单行可点击，`gid` / `tid` 必须填成实际值。
- 要提醒用户：打开链接需要已登录 Jogos 开发者账号（若浏览器之前已登录且 cookie 未过期则可直接进入）。
- 用户使用其它语言时，可以本地化卡片正文，但字段名、后台界面标签（`Preview with QATool`、
  `Options`、`Side columns`、`Save`、`Submit`）以及链接保持不变。
- 不要在信息卡里索要或写入开发者的密码 / token。
- 后续新版本复用同一张信息卡，只替换 `version=` 参数。

---

## 二、QA 后台链接

```text
https://developer.jogos.com/qa?gid={gid}&version=V1.0.0&project=reserveProject&tid={tid}
```

| 查询参数 | 取值 | 说明 |
|---|---|---|
| `gid` | 游戏 ID | 来自 MCP 游戏接口的 `gameId` |
| `version` | `V1.0.0` | 当前提交的版本；首次通过 MCP 提交使用 `V1.0.0`，后续版本替换为实际版本号 |
| `project` | `reserveProject` | 打开 **Reserve Version Game Project**；保留该参数 |
| `tid` | 开发者账号 ID | 来自 `whoami` / `get_user_info` 的 `userId` |

同一页面也可以从开发者后台的 **Editing Suite → QA & Controls** 进入；后台自身 URL 形如
`developer.jogos.com/manage/game-detail/qa?gid=...&tid=...`。

**需要登录：** QA 页面属于开发者后台，打开链接的浏览器必须先登录拥有该游戏的 Jogos 开发者账号。
如果该浏览器之前已登录且 cookie 未过期，可以直接进入；否则会先要求登录。

---

## 三、首次提交逐步操作

### 步骤 1 —— 打开 QA & Controls 页面

打开 §二 的链接，进入游戏的 **QA & Controls** 页面：

![QA & Controls 页面](images/online-qa/qa-controls.png)

- **Reserve Version Game Project** —— 当前提交的项目。
- **Version** —— 首次提交显示 `V1.0.0`。
- **Version State**、**Game Type**（例如 `HTML5`）、**Compression Format**（例如 `Zip`）—— 当前版本信息。
- **Self QA Test** —— 平台为该版本记录的自测项（`SAVE_SDK`、`SAVE_OPTION`，买断制游戏还有 demo
  两项）。对应 QA 结果保存后，该项会变成绿色对勾。
- **Preview with QATool** —— 进入在线 QA 工具的入口。点击它。

### 步骤 2 —— 进入 QA 工具

点击 **Preview with QATool** 后进入 QA 工具：

![QA 工具 —— Options 页签](images/online-qa/qa-tool-options.png)

- **左侧**：游戏模拟运行视窗（顶部可切换模拟 PC / 移动端；左下角显示 SDK 运行日志）。
- **底部操作栏**：**Submit**、**Real machine Run**（显示二维码，用手机扫码真机运行）、
  **Quit QA Tool**、**RePlay**。
- **右侧**：**Tools** 页签 —— **Options**（必填）、**Side columns**（必检），以及可选的
  Simulate User、Controller 等工具；旁边是当前页签的 **Inspector** 面板。

### 步骤 3 —— Tools → Options（必填，必须保存）

**Options** 页签是必填项：*"The current tab is a required field. Configuring and synchronizing
the game version submission is crucial for the running experience."*

1. **Game Options**
   - **Screen Orientation** —— 按游戏实际支持的屏幕方向选择：`LANDSCAPE`、`PORTRAIT` 或 `BOTH`
     （桌面端默认横屏）。上面截图中为 `LANDSCAPE`。
   - **Compatible with mainstream screen aspect ratios** —— 可选 `Auto`（默认）、`16:9`、`21:9`、
     `4:3`。官方建议：`16:9` 推荐作为默认；`21:9` 只适合本来就按该比例设计的游戏（否则两侧会出现
     黑边）；`4:3` 适合老 PC / 怀旧 TV-Game；若 UI 锚点能从 `4:3` 自适应到 `21:9`，选 `Auto`
     体验最好。
   - **This game hopes to automatically play interstitial ads** —— 只有游戏确实需要自动播放插屏广告
     时才勾选，否则保持不勾选。该选项必须与游戏实际实现以及 `isAdService` 设置一致。
2. 点击 **Save**。

版本提交前，Options 面板必须要有已保存的结果。

### 步骤 4 —— Tools → Side columns（必检项，必须保存）

切换到 **Tools → Side columns**：

![QA 工具 —— Side columns 页签](images/online-qa/qa-tool-side-columns.png)

注意页面提示：*"The current tab dynamically detects and enables services. Items marked with `*`
must pass the detection, otherwise, version submission for review will not be possible!"*

1. 在左侧视窗启动游戏（**RePlay** / **Play Now**），完整走一遍基础流程。
2. **Requirements** —— 确认：
   - `* The game loads correctly`
   - `The game displays correctly` → 选 `Yes` / `No`（平台不一定能判断画面是否正确；确认画面确实
     正常时选 `Yes`）
   - `The game language initializes correctly` → 选 `Yes` / `No`
3. **Requirements (SDK)** —— 在游戏里逐个触发对应接口；例如游戏接入了广告，就在游戏里点击广告入口，
   让平台检测到调用：
   - `* SDK has been initialized`
   - `* A gameplay start event has been triggered`
   - `* A gameplay stop event has been triggered`
   - `* Ad services has been requested`
   - `* A rewarded ad has been requested`
   - `* A midgame ad has been requested`
   - `* A banner has been requested`

   列表会按该版本启用的服务动态生成 —— 以页面实际显示的条目为准，**所有带 `*` 的项都必须通过**。
   不要勾选游戏并未真正实现的项：该页签检测的是真实调用；即使游戏不接广告，也必须完成 SDK 生命周期
   （`init` → gameplay start / stop 事件）。
4. 点击 **Save**。

> QA 预览环境里广告可能不会真正填充（这是预期行为，见 [pitfalls.md](pitfalls.md) §27）。正常在游戏内
> 触发 SDK 请求，让对应的检测项通过即可。

> **更新例外——新增广告接入：** 如果这是已上线游戏的版本更新，且 QA / Side columns 检测（或检查构建）
> 发现更新版本进行了广告接入请求，而该游戏之前的上架配置没有开启广告服务，请停止并明确询问用户是否
> 开启广告服务——仅询问，不自行判定。构建使用了广告却未开启广告服务会导致审核被拒。

### 步骤 5 —— 提交 QA 结果

点击 QA 工具底部操作栏的 **Submit**。这会把 QA 结果保存到当前版本；记录成功后，QA & Controls 页面
上的 **Self QA Test** 项会变成绿色对勾。

其它可选按钮：**Real machine Run** 显示二维码用于真机测试；**Quit QA Tool** 退出 QA 工具；
**RePlay** 重新开始游戏预览。

### 步骤 6 —— 回到 MCP：确认并提交审核

1. 调用 `get_publish_status(gameId)` → `qa.checks[].passed` 必须全部为 `true`（且 `qa.missing`
   为空）。
2. 调用 `publish_game(gameId, versionInfo)` → 版本进入审核（`versionStatus = 0`）。
3. 如果 `publish_game` 仍返回 `GAME_VERSION_QA_ERROR`：读取 `qa.checks` / `qa.missing`，回到对应页签
   （**Options** 或 **Side columns**）重新 **Save**、重新 **Submit**，然后再检查。不要盲目重试
   `publish_game`。

---

## 四、MCP QA 状态码 → 后台操作对照

| 代码 | 适用条件 | 后台操作 |
|---|---|---|
| `SAVE_OPTION` | 始终需要 | 完成 Options 页签并点击 **Save** |
| `SAVE_SDK` | 接入广告的付费/零售游戏 | Side columns 的 SDK 检测项通过，**Save** 并 **Submit** |
| `SAVE_OPTION_DEMO` | 买断制（`gameMonentization = 2`） | 保存 Demo 设置 |
| `SAVE_SDK_DEMO` | 买断制 | 保存 Demo SDK 自测数据 |

只读取 `code` 和 `passed`；服务端返回的文本字段已本地化。

---

## 五、常见问题

| 现象 | 原因 | 处理方式 |
|---|---|---|
| 链接打开的不是目标游戏 | `gid` / `tid` 不对 | 重新读取 `gid` = `gameId`（MCP 游戏接口）、`tid` = `userId`（`whoami` / `get_user_info`）；禁止猜测 |
| 页面显示的版本不对 | `version=` 与当前提交版本不一致 | 使用 `get_game(gameId).version`（首次通过 MCP 提交为 `V1.0.0`）；每个版本都要各自完成 QA |
| `publish_game` 返回 `GAME_VERSION_QA_ERROR` | 必检项尚未保存 | 读取 `qa.checks` / `qa.missing`，补做对应项，**Save** 后 **Submit** |
| Side columns 的 `*` 项一直不通过 | 游戏运行期间没有调用对应接口 | 在游戏内触发该接口（例如点击广告按钮），观察左下角 SDK 日志；检查 SDK 接入 |
| QA 完成后仍然无法提交 | Options 没保存，或 QA 结果没提交 | 重新打开 **Options** → **Save**；**Side columns** → **Save**；然后 **Submit** |
| 更新版本请求广告但广告服务未开启 | 原有上架配置未开启广告服务 | 停止并询问用户是否开启广告服务——仅询问不自行判定；不开启会导致审核被拒 |

---

## 六、说明

- 在线 QA 是**手动且按版本**的：MCP 无法代做，QA 结果绑定在当前提交的版本上；每个新版本都要重新走一遍。
- Options 里的选项（`isAdService`、屏幕方向、屏幕比例、插屏广告）必须与游戏实际实现保持一致。
- **更新版本新增广告接入：** 如果更新版本请求广告而原上架配置未开启广告服务，agent 必须明确询问用户
  是否开启广告服务——仅询问，不自行判定（见 §三 步骤 4）。
- 手动 QA 通过后，agent 再调用 `publish_game` 完成提审；官方审核是异步的。
- 本手册截图来自 Jogos Developer Portal，界面标签保持英文原文。
