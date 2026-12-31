# dsh-local-kit

> 源码仓库：<https://github.com/Sd-Kfz-181/dsh-local-kit>

一个 DeepSeek Harness（dsh）本地 bundle，把原先分开维护的两个自用插件**合成了一个**：

| 原插件 | 现在的形态 | 装在哪个位置 |
|---|---|---|
| `dsh-live-turn-stats` 1.2.3 | 功能一：输入框下方的「本步统计」胶囊 | `conversation.composer.dock`，入口 id `live-turn-stats`，order 1.5 |
| `dsh-workspace-default-model` 2.3.0 | 功能二：设置里的「按工作区默认模型」整页 | `settings.section`，入口 id `local-kit`，order 25 |

合并只改了**包、bundle、行**这三层身份，两个功能的代码、行为、自测都是原来的那一份：`client.js` 用两个立即执行作用域装下各自的原实现（各自的常量、词典、helper 互不共享），`index.js` 是原来的工作区策略，`match.js` 原样。装一次、管一个 bundle、刷新一次页面。

> 为什么必须合成一个包：dsh 的浏览器侧一个包只有一个客户端产物（`exports["./client"]`，模块 id 等于包名），同一个包名插两行会被 `distinct active Loader sources resolving to one package name are rejected` 拒绝；两个包各带一个客户端产物又会把同一批 slot 注册两份。合成一个 `client.js` 是唯一不重复注册的形态。

---

## 功能一：本步统计（原 `dsh-live-turn-stats`）

dsh 自带的「会话统计」是整个会话的平均值——它的 TTFT 是 `ttftMs / ttftSteps`（日志里每个 Step 的平均），TPS 是全会话所有 token 除以所有解码时间。这个胶囊补的是「**单步**怎么样」：一轮对话可以跑一百多个 Step（每次工具调用之后都是一步），把整轮加起来得到的是历史平均，看不出单次请求快慢。

胶囊排在自带统计之后（自带的 `activity` 是 order 0、`usage` 是 order 1，本插件是 1.5）：

| 状态 | 胶囊文字 | 含义 |
|---|---|---|
| 本轮还没有任何一步结算（一轮的第一答） | `第 1 步 等待首字 2.3秒` / `第 1 步 3.6秒 · 生成中 1.2秒` | 没有已结算的步可看，就实时描述这一步：从它的 `step/start`（还没有任何 Step 时从 `turn/start`）计时 |
| 已有结算过的步（常态） | `第 54 步 4.1秒 · 92 tok/s` | 上一步（最近的已结算步）的完整数字；当前步在跑也不切换，等它结算后再切过去 |

- **只看最近一个已结算的步**：token 数与解码用时只有等该步结算（provider 在流末尾报 usage）后才存在，而一轮几十步，最新一步几乎总是刚起步——描述它只会得到「等待首字 0秒」加三个「未记录」。所以胶囊跟的是最近的**已结算**步：当前步在跑时继续显示上一步的完整数字，它结算后立即切换；本轮还没有任何一步结算时，才实时描述当前步。轮次信息压成面板底部一行（第几轮、已跑多少步、整轮首字累计等待），不混进那一步的数字里。
- **什么时候每秒跳动**：只有还有东西在动时才计时——描述的步在等首 token 或在生成，或本轮正在等某一步的首 token（底部那行的累计等待在涨）。其余时间数字是定格的。
- **TTFT（本步）**：`该步首 token 时间 − 该步开始时间`。首 token 判定与 Host 的 `isTokenDelta` 一致（非空 text / reasoning delta，或带名字/参数的工具调用 delta）。
- **TPS（本步）**：只有同时有首 token、解码结束时间和 provider usage 的步才给速度——本步输出 token 除以本步解码时间；解码时间为 0 时不显示。
- **首字累计等待（整轮上下文）**：把**每一步各自的**首字等待加起来——`sum(首 token 时间 − 该步开始时间)`。它回答的是「这一轮为了说话一共等了多久」，所以留在底部那一行；某一步正在等首 token 时它会实时加上去并每秒跳动。
- **不编造**：不用「已收到的 delta 数」冒充 token 数，也不给进行中的步编造时长；没有记录到的项显示「未记录」。一轮结束后胶囊不再计数，即使最后一步没有报结算——已经结束的轮次没有人在等。
- **点一下弹窗**：和自带「会话统计」同款面板（固定定位、贴在上方、越界夹进视口、随滚动/窗口变化重新定位、点外面或 Esc 关闭），主体是本步的 TTFT、TPS、输出 token、解码用时，底部一行是整轮上下文：`第 1 轮 · 113 步 · 首字累计等待 13分11秒`。
- **数据来源**：`ctx.sessions.binding(sessionId).eventSource`——浏览器本来就有的会话事件窗口。流式期间用 `assistant/live-chunk`（transient 行）拿到首 token 的精确时刻；刷新页面后（transient 行已消失）靠 `assistant/message` 内嵌的 compact 计时流重建 TTFT；token 数来自 usage chunk 或 `assistant/message.usage`。折叠只保留最新一轮、按步分别记时序，走「revision 恰好 +1 且变更是 append」的快路径，不重扫也不重新物化整个窗口。

## 功能二：按工作区默认模型（原 `dsh-workspace-default-model`）

**Sidebar → Settings → 「按工作区默认模型」**（`settings.section` 里 id 为 `local-kit` 的一页，排在官方 Models/Plugins 之后）。

- 页面顶部是**全局默认模型**卡片：provider/model 选择器（模型带思考强度时再给一个强度选择器）和「保存全局默认模型」。这是对 `agent-default-model` 那条 row 的**一次原子替换**（`set provider` + `set model` + `set|unset reasoningEffort`），写入走 Harness 自己的 settings 传输（`ctx.configForms`），和会话里的模型选择器同一个事实来源。
- 页面按**你实际的工作区**列出每一行，每行一个 provider/model 选择器；选「跟随全局默认模型」= 该工作区不写映射。
- **保存**写本 bundle 自己的 Config，落到 profile `cordis.patch.yml` 里 `local-kit` 这条覆盖的 `config.mappings`，运行中的 Loader 热应用，不用重启。
- 模型列表来自 Host 的 `remote.models.catalog()`（dsh 0.2.3 起；更早的 Host 回落到 `remote.session.modelCatalog()`，两个命名空间按可用性自动选择）；已保存但不在目录里的模型会标注「不在当前模型列表中」并保留。单个 provider 拉取失败列在 `ModelCatalog.failures` 里，页面会列出来。
- 写入带 revision 栅栏：编辑开始时读到的 revision 随写入一起发出，别处改过配置时 Host 拒绝并提示，而不是静默丢弃。
- 行按 **Host 自己的路径规则**归组：只有 Windows Host 折叠大小写，页面也只在那时折叠；两个只有大小写不同的目录在 macOS/Linux 上各占一行，保存不会合并或改写。

Host 侧的生效规则（`index.js`）不变：

1. 某个**新建的顶层会话**落在映射目录里时，用 `ctx.llm.resolveCallConfig` 解析并校验映射（与 Web 模型选择器同一套校验），把结果作为该会话自己的选择写入会话日志（`model/selection`）——选择器立刻显示，意图随会话持久化；
2. 让该会话**下一个步骤**真的走这个路由。dsh 0.2.2 起 Agent 自己持有选择（`agent.model.select(selection)`），步骤准备阶段会读回来，所以「记下来」就够了；0.2.2 之前没有这个接口，插件才额外用 **prepend** 的 `agent/request` 瀑布替换路由。两种 Host 都兼容（特性探测 `typeof agent.model?.select === 'function'`），新 Host 上那个瀑布只透传。

| 场景 | 是否套用映射 |
|---|---|
| Web/GUI 里在映射工作区新建会话 | 是 |
| `dsh headless` 在映射目录启动的新会话 | 是 |
| 恢复（resume）/ fork / 带 seed / 子代理会话 | 否 |
| 创建方显式指定了别的模型 | 否 |
| 创建方**什么都没指定**（ACP 调用方可能传 `{}`） | 是 |
| 创建方指定了同一条路由 + 自己的 `reasoningEffort` | 是（路由按映射，强度用创建方的） |

映射写错（provider/model 不存在或不可路由）时，该工作区的新会话首个请求会报模型错误；手动切换模型仍可用。

---

## 目录结构与安装形态

装进 profile 后，**行 id 是 `local-kit`**——它同时也是设置页读写的 Config 命名空间（`ctx.configForms.get('local-kit')`）。本 bundle 由原先分开维护的 `dsh-live-turn-stats` 与 `dsh-workspace-default-model` 合并而来，两者应从 profile 移除，只保留这一行。

| 文件 | 作用 |
|---|---|
| `index.js` | Host 半：工作区映射策略 + `Config.mappings`（`volatile`）+ 一次 `settings.configure({ auto: false })` |
| `client.js` | 客户端半：一个 factory，`apply` 里先后挂载两个功能（**必须**这个顺序：探针按最后一次 `slots.register` 取页面） |
| `match.js` | 纯路径匹配（最长前缀、大小写、尾分隔符），可单测 |
| `cordis.patch.yml` | 只负责插入 `local-kit` 这一行 |
| `locale/{en,zh}.json` | 插件卡片文案（不参与运行时词典） |
| `test/*.mjs` | 离线自测与探针（见「验证」） |

客户端半只 `require('react')`（弹窗 portal 另用 `require('react-dom')`），不 import 任何 Harness 包；`slots` / `sessions` / `locale` / `configForms` / `remote.session` 全部运行时从 Cordis 服务取。`@deepseek-ai/schemastery` 用 `createRequire` 现找（`link:` 安装时模块按本目录解析 import，裸 import 会加载失败），找不到时 `Config` 为 `undefined`：映射策略照常工作，只是设置页无法读写并会说明原因。

## 安装 / 卸载

```powershell
# 本地目录（改代码时用；link: 安装后刷新页面即可）
dsh plugin --profile web add link:<本仓库目录>
# 或者 GUI：侧边栏 → 插件 → 添加插件，粘贴目录绝对路径

# tarball（快照副本；npm pack 按 package.json 的 files 生成）
npm pack
dsh plugin --profile web add file:<本仓库目录>\dsh-local-kit-<version>.tgz

# 卸载
dsh plugin --profile web remove dsh-local-kit   # 并从 dsh.profile.bundles 去掉同名条目
```

- 装好后 profile 的 `package.json` 里出现 `dsh-local-kit`，`dsh.profile.bundles` 里多一条同名条目。
- **`link:` 安装**：改 `client.js` 刷新页面即可（client-modules 的 bundle watch 会重建），改 `index.js`（Host 半）要重启 `dsh web`；重新对本目录执行 `install_bundle` 会报 `ambiguous-install`（依赖已在，这是管理器限制），改完重启即可。
- **`file:` tarball**：装的是快照副本，改完源码要重新打包并重装。
- 已装同一个包时再 `install_bundle` 会报 `already-installed`，要先 `remove_bundle`（新包名不受此限）。

### 在其他电脑上安装 / 跟进新版本

不用拷源码，安装对话框（侧边栏 → 插件 → 添加插件）里直接粘来源即可。**建议钉 tag**：

| 来源 | 地址 | 说明 |
|---|---|---|
| 固定版本（推荐） | `github:Sd-Kfz-181/dsh-local-kit#v3.3.1` | 钉住某个 tag。pnpm 把**同一个字符串**写回 profile 的 `package.json`，所以重装、换 tag 都能被插件管理器认出来 |
| 跟 main | `github:Sd-Kfz-181/dsh-local-kit#main` | 首次可用，但**重装同一条 `#main` 是空操作**：pnpm 记着 lockfile 里那个 commit，会打印 `Lockfile is up to date, resolution step is skipped`，不会跟到新提交。要跟进用「更新」（`dsh plugin --profile web update dsh-local-kit`） |
| Release 里的 tgz | `https://github.com/Sd-Kfz-181/dsh-local-kit/releases/latest/download/dsh-local-kit.tgz` | 永远指向最新 Release；本机 HTTPS 到 github.com 受限时用第一行 |

- **发版由 CI 完成**：推 `v*` tag 会触发 `.github/workflows/release.yml`——校验 tag 与 `package.json` 版本一致 → `npm test` → `npm pack` → 建 Release 并上传 `dsh-local-kit-<version>.tgz`、稳定名 `dsh-local-kit.tgz` 与 `SHA256SUMS`。正文取**附注 tag** 的信息（`git tag -a … -m` 写什么就发布什么），所以变更说明跟着提交走。job 跑在 `windows-latest`：`test/match.mjs` 断言的是 Windows 路径语义，Linux runner 会误判。维护机只 `git push`，不在本机打包上传。
- **升级 = 换 tag 再加一次**（`#v3.3.0` → `#v3.4.0`）。pnpm 看到 spec 变了会重新解析，插件管理器也能从「依赖变更」里认出装的是哪个包；装完刷新页面即可，不用先 `remove`（本机 pnpm 12.14 实测：`#v3.2.0` → `#v3.3.0` 装到的版本与 `package.json` 里的 ref 都跟着变）。
- **别用 HTTPS 的 `.git` 地址重装**：pnpm 会把它规范成 `github:Sd-Kfz-181/dsh-local-kit` 存进 profile；如果这个依赖已经存在，pnpm 什么都不做，而插件管理器在「依赖没有变化」时的兜底是拿**你输入的 spec** 去和保存的值比对——两种形式对不上，就会报 `无法从依赖变更中确定安装了哪一个包`。那不是装失败，是被判成「说不清装了哪个包」，原来那个（可能是被兼容门拒掉的）版本也就原地不动。
- 任何情况下的兜底：`dsh plugin --profile web remove dsh-local-kit`，再按上面的来源 `add`。
- **校验**：`sha256sum dsh-local-kit.tgz` 与 Release 里的 `SHA256SUMS` 比对。

## 支持的 dsh 版本

```json
"engines": { "dsh": ">=0.2.0-rc.2 <0.5.0-0" }
```

顶层 `engines.dsh` 是 dsh 0.2.1 起真正被读的那一份（`evaluatePluginCompatibility` 见到它就返回，不再看 `peerDependencies`），`dsh.engines.dsh` 保留为同一范围的徽标副本，`test/manifest.mjs` 断言两者一致。

**manifest 里不声明 `peerDependencies`**：只要存在 peer 块，pnpm 每次 `link:` 安装都会打印「the linked in dependency will not resolve the peer dependencies」的警告，而兼容门在有 `engines.dsh` 时根本不读 peer；全部标成 `peerDependenciesMeta.optional` 也照旧告警（实测 pnpm 12.14.0）。客户端半真正依赖的六个包仍列在 `dsh.client.inject` 里，由 `dsh-client-modules` 在加载时逐个校验，某个包改名或拆包会在页面加载阶段直接报错，不会静默失效。

- 合并前两个插件分别在 **dsh 0.2.0-rc.2 / 0.2.1-rc.1 / 0.2.1-rc.2 / 0.2.2-rc.1** 上实测；
- 合并后在 **dsh 0.2.2-rc.5** 上重跑了全部自测，其中包括**真实**的 `evaluatePluginCompatibility`（断言当前运行时通过，且 0.1.0 被拒）；
- 3.2.0 适配 **dsh 0.3.0-rc.1**，上界因此抬到 `<0.4.0-0`。`0.2.2-rc.5 → 0.3.0-rc.1` 之间的升级指南逐条核对过，只有两处触及本 bundle 的表面：
  - 模型目录从 `remote.session.modelCatalog()` 移到 `remote.models.catalog()`（0.2.3-alpha.3 的 `models-remote`）。两个命名空间都探测，`models` 优先，旧 Host 仍走旧方法；
  - 投影热读 `sessionProjections.snapshot()` 更名为 `getProjections()`（0.2.3-alpha.4 的 `session-state-map`）。`snapshot` 仍作弃用别名解析，所以读取按 `getProjections` → `snapshot` → `stateOf` 三级回落。

  其余变更（`agent/created` 载荷与 `agent.model.select`、`modelSelection` 视图形状、`settings.configure`、`slots` 注册签名与 `settings.section` / `conversation.composer.dock` 两个插槽、事件窗口协议与 `step/start` 等事件名、React 19 客户端运行时）都到 0.3.0-rc.1 的包里逐项核对过，未变。
- 3.3.1 适配 **dsh 0.4.0-rc.2**，上界因此抬到 `<0.5.0-0`。`0.3.x → 0.4.0-rc.2` 之间的升级指南（v0.3.0-alpha.1 … v0.4.0-rc.2 各目录）逐条核对过，没有触及本 bundle 表面的破坏性变更：
  - 宿主侧用到的 `ctx.llm.resolveCallConfig`、`sessionProjections.getProjections`、`ctx.agentDefaultModel.currentSelection`、`agent/created` / `agent/request` 事件，以及 `{ prepend: true }` 监听写法，在 0.4.0-rc.2 的包里逐项存在；
  - 客户端的 `remote.models` / `remote.session` 点号关联键在 0.4.0-rc.2 仍靠兼容层（补丁 P19）解析；迁到 `:` 反而断 0.3 Host，故保持点号，上界停在兼容层有效期内；
  - 设置页工作区行读的 `WorkspaceView.path` / `title` 在 0.4 仍保留（环境化改造只动了 Host 存储域与 follow 流）。
- 3.3.1 之前（上界 `<0.4.0-0`）在 0.4.x 上被拒时可临时走豁免：`plugin_manager` 的 `set_version_exemption`（风险自负）；3.3.1 起直接升级即可。

## 配置

映射是本 bundle 的 Config（`Config.mappings`，`volatile`），写成 profile `cordis.patch.yml` 里对 `local-kit` 这一行的覆盖（匹配的覆盖会整体替换 `config`）：

```yaml
- id: local-kit
  name: dsh-local-kit
  config:
    mappings:
      - path: C:\work\my-project
        provider: dsh-opencode-go
        model: deepseek-v4-pro
        reasoningEffort: high
      - path: C:\work
        provider: strata
        model: qwen3.8-flash-next-iq3_s
```

- `path`：工作区目录（会话记录的 `cwd`）。最长匹配：会话目录等于该路径或在其之下，父目录覆盖一组工作区；Windows 不区分大小写。
- `provider` / `model`：必须是当前 profile 已注册且可路由的组合。缺 `path`/`provider`/`model` 的条目运行时**被丢弃并 warn**，不会让整行失效。
- `reasoningEffort`：可选；写了一个该模型不支持的强度时，插件会**退回「不要这个强度」再解析一次**（丢掉的是强度，不是路由）。
- `name:` 必须与行名完全一致（覆盖层只做校验，不负责改名），否则这条覆盖被跳过并 warn。

**全局默认模型**不在本 bundle 的 Config 里，它就是 `agent-default-model` 那条 row 自己的 `provider` / `model` / `reasoningEffort`（`volatile`），设置页的「保存全局默认模型」与手写等价。清空强度 = 把 `reasoningEffort` 从覆盖里**删掉**，而不是写空字符串。改全局默认只影响**之后新建**、且**没有映射**的会话。

## 从两个旧插件迁移

| 项目 | 旧 | 新 |
|---|---|---|
| bundle | `dsh-live-turn-stats` + `dsh-workspace-default-model` | `dsh-local-kit` |
| Loader 行 | `live-turn-stats` + `workspace-default-model` | `local-kit`（只有一行） |
| Config 命名空间 | `workspace-default-model` | **`local-kit`** |
| 设置页 section id | `workspace-default-model` | **`local-kit`** |
| 胶囊入口 id | `live-turn-stats` | `live-turn-stats`（未变） |
| 运行时 locale 命名空间 | `live-turn-stats` / `workspace-default-model` | `live-turn-stats`（统计半未变）/ `local-kit`（设置页半） |

- 旧的两个 bundle 需要从 profile 移除；升级前把它们的 tarball 留作回滚。
- **手写覆盖要改行 id**：如果你之前在 `cordis.patch.yml` 里写过 `- id: workspace-default-model` 的 `mappings`，把它改成 `- id: local-kit` 并核对 `name: dsh-local-kit`。
- 全局默认模型的覆盖（`- id: agent-default-model`）不受影响，原样有效。

## 验证

1. `npm test`（离线，不需要 Harness 在跑）——五套断言全部通过：
   - `test/fold.mjs`（31 项）：流式 TTFT、usage chunk、结算后从 compact 流重建 TTFT、多 Step 轮次、重试保留更早的首 token、空轮次不上屏、窗口从中间开始、畸形 usage、陈旧 turn 事件、读缓存增量与 settle 重算、同批 settle+append 整体重算、追加路径不重新物化窗口、没有 `step/start` 的 Step 处理、格式化函数、弹出窗口每一行文字，以及**按步统计**（只看最近已结算的步、正在飞的步不顶掉它、本轮还没结算时实时描述当前步、整轮首字累计等待落在底部一行并随等待增加、结束的轮次不再计数）。
   - `test/manifest.mjs`（12 项）：包名/版本/协议、patch 里**恰好一行**且 id 与包名一致、exports、`dsh.client`（含 6 项 prefetch 列表）、发布文件集（含 `match.js`）、`engines.dsh` 与 `dsh.engines.dsh`、locale 文件，以及能自发现本机 dsh 时跑的**真实**兼容门（0.2 线、0.3 线与 0.4 线都必须通过，0.1.0 与 0.5.0 必须被拒）。
   - `test/match.mjs`：路径匹配规则（最长前缀/大小写/尾分隔符）。
   - `test/host-probe.mjs`（39 项）：用最小 Cordis 上下文跑真实 `apply`——设置页策略、映射命中、首个请求改路由、不支持的 effort 退回（只有 `UNSUPPORTED_REASONING_EFFORT` 才退回）、创建方没指定路由时映射仍生效、创建方自己的 effort 优先、resume/fork/子代理不干预、活引用 Config、`getProjections` → `snapshot` → `stateOf` 三级读取回落（三种注册表各跑一遍）。
   - `test/client-global-probe.mjs`（54 项）：桩模块加载器 + 极小 React + 桩服务**挂载真正的设置页组件**，断言全局默认卡片的一次 `mutate`（三个 op + revision 栅栏）、脏状态与已保存、被拒写提示、命名空间缺失时只读降级、映射行独立、大小写与 Windows 折叠规则、模型目录优先走 `remote.models` 且旧 Host 回落 `remote.session`、Host 三个字段确实是 `volatile`。
2. `dsh --profile web --dump-config` 里应看到：
   ```yaml
   # == dsh-local-kit
   - id: local-kit
     name: dsh-local-kit
     config:
       mappings: []
   ```
3. 页面侧（刷新一次后）：输入框下方应出现「第 N 步」胶囊，排在自带两条统计之后；设置里应有「按工作区默认模型」一页，卡片与工作区行都能保存。
4. `npm run probe:sessions -- 8`：按写入时间列出最近会话的 `cwd`、首个 `model/selection` 与首个 `request/header` 路由，用来核对映射是否真的生效。

## 局限

- 统计胶囊只在最新一轮**已经产生过 token** 或**正在进行中**时显示；最新一轮直接失败/取消且没有任何输出时胶囊隐藏（不会把上一轮数字冒充成「本轮」）。
- **首字累计等待只覆盖本轮**：它累加的是本轮的各个 Step，不做整个会话的累计。会话级累计需要一个跨轮累加器，而客户端只有会话事件窗口的一个连续切片（窗口之前的 turn 已经被丢掉），重算时会静默变少，所以本插件不做这种会撒谎的数字。只记录到「有 `step/start` 且有首 token」的 Step：一次完全没有输出的失败尝试没有可用的结束边界，不参与累加。
- 窗口从某个 `step/start` **之后**开始载入时，那个 Step 没有起点，TTFT 显示「未记录」，但仍显示 token 数与速度。
- tick 用浏览器时钟与 Host 事件时刻的差；Host 在远端时这个差值会带上时钟偏差。
- 不支持把统计行**插进**自带「会话统计」对话框（那个对话框不是插槽）；本插件是并排的独立胶囊。
- 设置页的「保存」写的是 profile 的 `cordis.patch.yml`，所以 profile 目录必须可写；非 loopback 页面不能写 Host 文档，页面会说明。
- 统计半的 locale 命名空间仍是 `live-turn-stats`、胶囊入口 id 也未改：这两个是自包含的 UI 标识，改名没有收益，保留可以少改测试与依赖它们的检查。
