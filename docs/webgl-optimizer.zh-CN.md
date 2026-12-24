[English](webgl-optimizer.md) | [**简体中文**](webgl-optimizer.zh-CN.md)

# Unity WebGL Optimizer 工具使用指引

`WebGL Optimizer` 是随示例工程附带的一款 Unity 编辑器扩展工具（菜单位置：**`Tools -> WebGL Optimizer`**），用于一键检查和优化 WebGL 项目的构建配置、纹理压缩格式与音频导入设置，从而减小包体尺寸和运行时内存占用。

> **建议：在导入 JogosSDK 时一并导入本工具。**
> 它是纯编辑器工具（所有脚本都在 `Editor/` 目录下），只在你手动点击按钮时修改工程和资源的导入设置，不会打进 WebGL 包体，也不会影响 SDK 的正常运行。

---

## 一、导入工具与打开方式

1. **复制工具目录到工程 `Assets` 下**
   将本仓库中的目录：
   `examples/unity-demo/Assets/JogosOptimizer`
   完整复制到你的游戏工程目录：
   `Assets/JogosOptimizer`
   （注意：它是 C# 编辑器源码目录，必须放在 `Assets/` 下才会被 Unity 编译识别，不要放进工程的 `Tools/` 文件夹；也无需放进 `Assets/_JogosSDK` 或 `_EngineBase`。）
2. **等待编译完成**
   切回 Unity 编辑器，等待脚本编译和域重载完成（Console 无编译报错）。
3. **打开优化窗口**
   点击 Unity 顶部菜单：**`Tools` -> `WebGL Optimizer`**，打开 `OptimizerWindow` 窗口。

**使用前的安全须知：**
- 仅仅打开窗口**不会自动修改任何配置**，所有改动都需要你点击窗口里的 `Fix` / `SetAll...` 按钮才会执行。
- 建议在工程已提交 SVN / Git、工作区干净时进行优化，方便对比改动和按需回退。
- 面板里 `Gloabl` 页签的拼写是工具源码原本的标签写法，指的就是 Global（全局设置）页。

---

## 二、第一页：`Gloabl`（全局 WebGL 设置检查）

![Gloabl 页签](images/webgl-optimizer/global-tab.png)

**核心原则：显示绿色 `OK` 的设置项，就是建议项目开启的配置，保持 `OK` 即可。**
如果某项不是绿色 `OK`，且属于下方建议保持开启的项，可以点击该行右侧的 `Fix` 单独修复（不需要把所有非绿项都点一遍）。

| 检查项 | 建议状态 | 功能与说明 |
| --- | --- | --- |
| **Brotli compression** | 绿色 `OK`（建议开启） | 使用 Brotli 压缩 WebGL 的 `.wasm` / `.data` 产物，显著减小网络传输体积。 |
| **Name file as hashes** | 绿色 `OK`（建议开启） | 产物文件名带内容 Hash（`<hash>.js.br` 等），方便 CDN 缓存和区分版本。 |
| **Exception support** | 可忽略（常显示红色 `FAIL`） | 工具默认期望设为 `Explicitly thrown exceptions only`。**此项可以不用改、不用点 `Fix`**，保持工程现有异常设置即可（部分项目的打包脚本也会自行指定异常处理级别）。 |
| **Decompression Fallback** | 绿色 `OK`（建议关闭回退） | `OK` 表示 `decompressionFallback = false`（不在包里额外附带解压回退代码）。前提是部署服务器对 `.br` 正确返回 `Content-Encoding: br`（使用本仓库 `tools/serve.py` / `jogos_test.py` 测试已自动处理该响应头）。 |
| **Optimize Mesh Data** | 绿色 `OK`（建议开启） | 开启 `stripUnusedMeshComponents`，自动剔除模型网格中未被使用的顶点数据，减小包体。 |
| **Texture MipMap Stripping** | 绿色 `OK`（建议开启） | 开启 `mipStripping`，在打包时剔除未使用的 Mipmap 层级纹理数据。 |
| **Strip engine code** | 默认不开启（可忽略黄色 `WARN`） | 引擎代码裁剪（`stripEngineCode`）。**建议默认不开启、不点 `Fix`**，对反射调用较多或动态加载较多的项目，盲开有概率引发运行时类/方法被裁掉的问题。 |
| **Api Compatibility Level** | 绿色 `OK`（建议保持） | WebGL 平台的 .NET API 兼容级别为 `.NET Standard 2.0`。 |

**一句话总结：** 绿字 `OK` 的保持开启；`Exception support` 的 `FAIL` 和 `Strip engine code` 的 `WARN` 直接忽略，不用点 `Fix`。（若窗口下方还有 URP / Shader 预加载等 `INFO` 提示，仅作参考，不会自动改配置。）

---

## 三、第二页：`Texture`（纹理一键压缩，强烈建议）

![Texture 页签](images/webgl-optimizer/texture-tab.png)

**功能说明：**
对游戏**内存占用和包体尺寸都有非常好的优化效果**。它会把纹理在 WebGL 平台上的压缩格式统一收敛为 GPU 原生支持的 **ASTC 压缩纹理**（相比未压缩 RGBA 贴图，显存占用可大幅下降；相比默认自动压缩格式，在移动端和 WebGL 上解码开销与体积表现更稳定）。

**操作步骤（推荐一键设置）：**
1. 点击 **`Analyze Assets`** 按钮，扫描游戏内纹理并读取当前的纹理格式设置。
   - 扫描完成后，上方列表会显示每张贴图的类型（`Type`）、最大尺寸（`Max size`）、当前 WebGL 格式（`Format`）。
   - 未单独覆盖过 WebGL 格式的贴图，`Format` 列会显示黄色的 `AutomaticCompressed`（Unity 默认自动格式），这是正常的默认状态，等待一键转换即可。
2. 点击 **`SetAllTexture`** 按钮。
   - 默认会将扫描到、尚未使用 ASTC 的纹理全部转成 **`ASTC 8×8`** 格式，并触发贴图重新压缩导入（贴图较多时会显示进度条，请耐心等待跑完）。
   - **已经是其它 ASTC 规格**（如 `ASTC 6×6`、`ASTC 4×4` 等）的贴图**不会被覆盖或降级**，会保持原样。

**效果与兼容性说明：**
- **一般情况下游戏运行都不会有什么问题，建议直接使用 `SetAllTexture` 一键设置。**
- 极少情况下，个别材质贴图（例如细线条 UI、颜色渐变较细腻的贴图等）压缩后可能出现噪点、轻微色块。如果上线前抽查发现某张贴图有这种问题，可以在 Project 窗口选中该贴图，在 Inspector 中把它的 WebGL 格式单独改成更细腻的 `ASTC 6×6` 或 `ASTC 4×4`（工具同样判定为合规 ASTC），或单独恢复原格式。

**两个实用提醒：**
1. **注意扫描范围（尤其是使用 AssetBundle 的项目）：**
   `Analyze Assets` 实际扫描的范围 = Build Settings 已勾选场景的依赖资源 + `Assets` 下所有 `Resources` 目录依赖 + **`Analyze Assets Select` 列表中手动拖入的文件夹**（面板上的 `In Scene` / `In Resource Fold` 勾选框在当前版本不影响扫描范围）。
   - 如果你的游戏大量贴图是通过 **AssetBundle** 加载、并不直接被场景或 Resources 引用，请先展开 **`Analyze Assets Select`**，把存放贴图的源资源文件夹从 Project 窗口**拖进该列表**，再点 `Analyze Assets`。
   - 如果点击 `SetAllTexture` 后毫无反应、贴图格式没变化，通常是因为还没点 `Analyze Assets` 或列表为空，先确认列表里有数据再点。
2. **优化后必须重新打包：**
   `SetAllTexture` 修改的是源贴图的导入设置，**必须重新构建 AssetBundle（以及 Player）**，发布目录里的 AB 包体才会真正变小。如要同步提交 SVN/Git，记得把这些贴图的 `.meta`（或 `.asset`）导入设置变更一起提交。

---

## 四、第三页：`Audio`（音频压缩优化，按需选择）

![Audio 页签](images/webgl-optimizer/audio-tab.png)

**功能说明：**
音频优化同样能降低一部分内存占用和包体尺寸，但收益大小取决于游戏音效资源的数量。**是否处理由开发者自行决定：**
- **音效资源不多**：对整体包体和内存影响有限，**可以默认不处理**，跳过本页即可。
- **音效资源较多**：建议先点击 **`Analyze Assets`** 扫描音频，确认列表无误后，再点击 **`SetAllAudios`** 一键优化。

**一键按钮 `SetAllAudios` 实际改了什么（重要，建议一键前先了解）：**
- 会将本次扫描到的音频 **`Force To Mono`（强制单声道）设为开启**（列表中的 `Mono` 列变为 `True`）。
- 会将 WebGL 平台的采样 **Quality（音质/码率质量）设为最低档（0）**。
- **不会修改 `Load type`**（例如不会把 `Decompress on load` 自动改成压缩驻留内存模式）。

**听后验收建议：**
- 对**短音效**（按钮音、消除音、碰撞音等）来说，强制单声道和降低码率通常听感差异不大，但能明显减小文件体积和内存。
- 对**背景音乐（BGM）、人声对白、环境立体声**来说，拉到底的 Quality（0）和强制单声道有可能带来可察觉的音质损失或声像变化。
- 因此如果决定使用 `SetAllAudios`，建议执行后进游戏听一遍 BGM 和关键人声；若个别音频音质不理想，选中该音频文件在 Inspector 的 Audio Importer 中单独调高 Quality 或关闭 Force To Mono 即可（同样只对 WebGL 平台覆盖生效，方便精准回退）。

---

## 五、优化完成后的收尾检查

1. **配置复查**：`Gloabl` 页绿色 `OK` 项保持开启，`Exception support` / `Strip engine code` 未被误改。
2. **重打产物**：修改过纹理或音频导入设置后，重新执行完整的 **AssetBundle 构建 + WebGL Player 构建**，不要只增量替换部分文件。
3. **实机/浏览器验证**：部署或本地起服务（确保 `.br` 带 `Content-Encoding: br`）真跑一次，确认：
   - 游戏正常走完 Loading 进入主场景，无新增异常报错；
   - 抽查主界面、角色/场景材质、特效贴图无明显色块/噪点；
   - 若做了音频一键优化，听一遍 BGM 和主要音效确认听感可接受。
