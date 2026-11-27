# AgentHub — WSL 异构多 Agent 统一控制平面与跨终端通信总线设计

日期：2026-11-26 | 规模：大型（设计阶段） | 状态：已批准（2026-11-26）
Issue：无（远端 `https://github.com/biuayi/multi-agents` 为 GitHub，非 GitLab Issue 池）

## 目标与范围

- **目标**：在 WSL2 环境下构建单二进制 Go 工具 `agenthub`（模块 `github.com/biuayi/multi-agents`），提供常驻 Daemon + 浏览器 Web 控制台（`xterm.js` 聚焦视图 + Grid 概览卡片视图）+ 隔离 `tmux` 会话承载 + 跨异构 Agent（Claude Code / Codex / OpenCode / agy / 通用 Shell）通信总线（MCP stdio + CLI），一期打透**多终端聚焦管理/完成通知（痛点 1）**与**跨 Agent 直接通信/安全唤醒/事件等待与窥屏（痛点 4）**，并在数据与配置目录层预留**统一会话归档（痛点 2）**与**统一 MCP/Skills 同步（痛点 3）**的二期扩展位。
- **一期做（Phase 1）**：
  1. **常驻 Daemon（`agenthub serve`）**：管理彻底隔离的 `tmux -L agenthub -f /dev/null` 会话生命周期、重启对账、两级状态机、SQLite 持久化、认证 HTTP/WebSocket API、Unix Domain Socket 本地 IPC。
  2. **浏览器 Web 控制台（内嵌于 Go 单二进制）**：左侧会话状态总览与优先级排序、中央 **Focus 单终端（`xterm.js`）↔ Grid Peek 卡片概览**一键切换、右侧跨 Agent 消息总线抽屉、浏览器 Web Notification 通知与快捷键切窗。
  3. **两级混合状态检测（含限流感知）**：Tier 1 精准 Hook 上报（一期精做 `claude` + `agy`，提供配置模板输出而不侵入改写用户全局配置）+ Tier 2 通用 `tmux` 归一化可见文本哈希 / 退出码 / 权限与限流（`rate_limited`）提示兜底（覆盖 `codex`、`opencode`、`shell` 与未配 Hook 的会话）。
  4. **跨 Agent 通信与协作原语（MCP stdio + CLI 双通道）**：支持 `list_peers` / `send_message` / `read_inbox` / `ack_message` / `wait_for_reply`，并借鉴 Herdr 新增事件驱动 **`wait_for_status`**（`wait --peer --status`）与安全只读 **`peek_peer`**（`peek <name>`）；包含防草稿劫持、防 Shell RCE、防限流打扰、防循环熔断的安全唤醒引擎。
  5. **即插即用协作 Skill**：随仓库交付 `skills/agenthub-peers/SKILL.md`，可直接放入各家 Agent skills 目录解锁跨终端协作。
  6. **精简命令行工具**：`agenthub serve / open / new / ls / attach / kill / peek / peers / send / inbox / wait / hook / hook-config / mcp-stdio`。
  7. **二期扩展预留**：保留 SQLite 表名前缀（`archive_*`、`registry_*`）与配置目录结构（`~/.config/agenthub/`），不做过早的空接口抽象。
- **一期不做（明确排除）**：
  - 不实现各家本地目录（`~/.claude`、`~/.codex`、`~/.local/share/opencode`、`~/.gemini/antigravity-cli`）的历史会话采集与全文检索（Phase 2A）。
  - 不实现全局 Skills 软链分发与第三方 MCP Server 统一代理网关（Phase 2B）。
  - 不实现 Streamable HTTP `/mcp` 端点（本机各 Agent 均支持 stdio MCP，避免协议会话状态机与明文 Token 落盘）。
  - 不实现 `Stop` hook 自动 `continue` 交付（避免与唤醒引擎产生双重投递竞态）。
  - 不实现 Git Worktree 自动管理、共享 Kanban 看板、跨机远程访问、或终端 TUI 面板（终端侧提供 `agenthub ls` / `agenthub attach`）。

---

## 整体架构

```mermaid
flowchart LR
    Browser["Windows 浏览器<br/>Web Console (Focus xterm.js + Grid Peek)"]
    CLI["WSL 本地 CLI / Hooks / mcp-stdio"]

    subgraph Daemon["agenthub serve (Go 单二进制 Daemon)"]
        HTTP["HTTP / WS Server<br/>127.0.0.1:18420 (Host+Origin+Cookie)"]
        UDS["Unix Socket IPC<br/>~/.local/state/agenthub/daemon.sock (0700/0600)"]
        SessMgr["Session Manager<br/>Adapter + 2-Tier Status (CAS) + EventHub"]
        PTY["PTY Bridge<br/>tmux attach <-> WS (Bounded+Heartbeat)"]
        Bus["Message Bus + Guarded Wakeup<br/>Queue + Whitelist + Circuit Breaker"]
        DB[("SQLite (WAL)<br/>sessions / messages")]
    end

    subgraph Tmux["隔离 tmux 服务 (-L agenthub -f /dev/null)"]
        A1["claude pane"]
        A2["codex pane"]
        A3["opencode pane"]
        A4["agy pane"]
    end

    Browser <-->|"WS /ws/terminal & /ws/events / REST"| HTTP
    CLI <-->|"HTTP over UDS"| UDS
    HTTP --> SessMgr & PTY & Bus
    UDS --> SessMgr & Bus
    SessMgr <-->|"new/list/capture/kill"| Tmux
    PTY <-->|"creack/pty attach"| Tmux
    Bus -->|"guarded ASCII send-keys"| Tmux
    SessMgr & Bus <--> DB
    A1 & A2 & A3 & A4 -.->|"mcp-stdio / CLI / Hooks"| UDS
```

### 核心设计取舍（已整合反证评审与开源借鉴）

1. **会话承载：真正隔离的 `tmux -L agenthub -f /dev/null` + 稳定对账锚点**
   - **配置隔离**：启动专用 server 时显式指定 `-f /dev/null`，避免加载用户个人 `~/.tmux.conf` 引起冲突；初始化后统一写入最小选项：`status off`、`history-limit 50000`、`set-clipboard on`、`window-size latest`、`remain-on-exit on`、`mouse on`（Web 工具栏提供 `Scroll / Select` 切换与 `Shift+拖拽` 选中提示）。
   - **重启对账与生命周期**：创建会话时写入 tmux user option `@agenthub_id <id>` 作为稳定锚点；Daemon 重启时按 `@agenthub_id` 将存活 pane 重新绑定到原 DB `id`，保证运行中 pane 内的 `$AGENTHUB_SESSION_ID` 持续有效。对 `remain-on-exit` 留下的 `exited` 会话提供明确的“重启 / 清除”操作。
   - **PTY Bridge 健壮性**：`/ws/terminal/{id}` 启用 WS Ping/Pong 心跳与 30s 读超时；断连时按序清理（关 PTY master fd → `SIGTERM` → 超时 `SIGKILL` → `cmd.Wait()` 回收子进程）；PTY→WS 采用有界缓冲防突发刷屏打爆内存；前端严格执行 `term.write(new Uint8Array(buf))`，杜绝 UTF-8 多字节截断。

2. **安全边界：Host/Origin 全量校验 + 一次性换票登录 + UDS 隔离**
   - **浏览器鉴权（禁止长期主密钥进 URL）**：首次启动在 `~/.local/state/agenthub/`（目录 `0700`）生成 `auth.token`（`0600`）。支持 `/login` 粘贴 token 走 `POST /api/v1/auth/login`，或 `agenthub open` 经 UDS 申请 **30 秒一次性 nonce** 访问 `GET /auth/exchange?code=<nonce>`，立即消费并写入 `HttpOnly; SameSite=Strict` Cookie 后 `302 /`；全站响应加 `Referrer-Policy: no-referrer` 与 `Cache-Control: no-store`。
   - **抗 DNS Rebinding 与 CSRF**：所有 HTTP/WS 请求（含 `GET` 读接口）强制校验 `Host` 精确等于 `127.0.0.1:<port>` 或 `localhost:<port>`；写接口与 WS 升级解析 `Origin` URL 后精确比对 `scheme/hostname/port`。
   - **会话创建白名单**：`POST /api/v1/sessions` 仅接受已注册 `agent_type` 模板（`claude` / `codex` / `opencode` / `agy` / `shell`）+ 校验后的合法本地 `workdir`，不开放任意命令注入。
   - **UDS 启动与防残留**：启动先 `net.Dial("unix", sock)` 探测——连通则报错退出防双开；不通则清理残留 sock 后在 `0700` 目录创建 `0600` socket。
   - **统一 WebSocket 事件推送**：单一 `/ws/events` 替代 SSE，消除 HTTP/1.1 6 连接池耗尽问题；客户端连上/重连后自动拉取一次全量 `sessions/messages` snapshot 对齐状态。

3. **两级混合状态机（含限流感知）：归一化文本哈希 + CAS 防覆盖 + 宽限冷却**
   - **统一状态枚举**：`starting` → `running` ↔ `waiting_input`（可选 `status_reason`，如 `permission` / `rate_limited`）→ `done` / `idle` → `exited` / `error`。
   - **Tier 1（Hook 精准推送，一期精做 `claude` + `agy`）**：
     - `agenthub hook <adapter> <event>` 从 stdin 读 Hook JSON 经 UDS 上报；若 Daemon 离线，200ms 内静默退出 `0`（对 `agy` 输出 `{}`），绝不阻塞 Agent。
     - `agy`：`SessionStart` → `idle`，`PreInvocation`/`PreToolUse` → `running`，`Stop` → `done`。
     - `claude`：`UserPromptSubmit`/`PreToolUse` → `running`，`Notification` → `waiting_input`，`Stop` → `done`。
     - `agenthub hook-config <claude|agy>` 打印标准配置片段供用户确认接入，不侵入修改用户全局配置。
   - **Tier 2（通用 `tmux` 归一化文本检测，兜底全部会话）**：
     - Daemon 每 1s 单命令扫描 `list-panes -a` 获取 `pane_dead`、`pane_dead_status`、`pane_in_mode`、`pane_current_command`、`window_bell_flag`。
     - 对活跃/待检 pane 执行 `capture-pane -p -S -30`，剥离 ANSI 并忽略底部状态栏/spinner 抖动后计算可见文本哈希，同时缓存最近 8 行脱敏预览供 **Grid Peek 概览卡片** 展示；并检测权限确认或限流提示（`rate limit` / `usage limit` / `429` → `waiting_input` + `reason=rate_limited`）。
     - 实质输出静默超防抖阈值（默认 4s）且此前为 `running` 时转为 `done`（`shell` 仅在持续运行 > 10s 后结束才触发桌面通知）。
   - **竞态与仲裁**：每会话维护单调递增 `state_seq` 与互斥锁；轮询回写执行 CAS 校验防覆盖 Hook；Tier 1 `done` 后 3s 冷却窗、resize 后 2s 抑制窗忽略 Tier 2 `running` 回推；`waiting_input` 下可见文本变化且提示消失时恢复 `running`。

4. **跨 Agent 协作原语（MCP stdio + CLI + Skill）：解决“忘了回复”与共享进程串号**
   - **无连接级身份绑定**：独占进程 Agent（Claude Code / Codex / standalone OpenCode）通过 `agenthub mcp-stdio` 继承 `$AGENTHUB_SESSION_ID`；共享后台进程 Agent（`agy` / 共享 `opencode`）走 CLI（pane shell 中 `$AGENTHUB_SESSION_ID` 100% 隔离）或在每次 MCP 调用显式传 `session` 参数。
   - **借鉴 Herdr 的事件等待 + 只读窥屏闭环**：
     - `wait_for_status`（`agenthub wait --peer <name> --status done,waiting_input --timeout 120s`）：直接订阅 Daemon 内存事件流阻塞等待目标状态变化，零轮询。
     - `peek_peer`（`agenthub peek <name> [--lines 40]`）：返回目标 pane 剥离 ANSI 后的最近 N 行纯文本输出，即使目标未配置 MCP 或忘了调用 `send_message`，主控 Agent 也能通过 `send` → `wait --status done` → `peek` 完成闭环。
   - **单源投递去重**：消息被 `wait_for_reply` 或 `read_inbox` 读取即置 `delivered`/`acked`；唤醒出队前二次原子校验。
   - **随库交付 `skills/agenthub-peers/SKILL.md`**：统一教会各家 Agent 使用 `peers / send / wait / peek / inbox` 协作规范。

5. **安全唤醒引擎（防草稿劫持 + 防 Shell RCE + 防限流打扰 + 三重熔断）**
   - **四道硬护栏（任一不满足即降级为 `notify_only`，消息保持 `queued` 并通知前端）**：
     1. **严禁唤醒 Shell 或限流会话**：目标 `agent_type == "shell"`、`pane_current_command` 为 `bash`/`zsh`/`sh`/`fish`/`dash`、或 `status_reason == "rate_limited"` 时绝对禁止 `send-keys`。
     2. **检查 tmux 模式**：`#{pane_in_mode} == 0`。
     3. **防覆盖人工草稿**：10s 内收到过 WebSocket 人工键盘输入，或适配器检测到输入行有未提交草稿时暂缓自动唤醒。
     4. **零不可信文本注入**：只注入经纯 ASCII 白名单 `[a-zA-Z0-9 _#.:-]` 校验的固定指令 `Check agenthub inbox for message #<id> from <safe_peer_name>`，`send-keys -l` 后延迟 100ms 发 `Enter`。
   - **防死循环熔断器**：禁止 `from == to`；三重限流（全局 20 次/分钟、单会话 10 次/分钟、会话对冷却 3s + 同 `thread_id` 最大 12 跳），触发后降级 `notify_only` 并在 Web UI 告警，支持人工重置。

6. **Web 控制台体验（Focus + Grid Peek 双视图）**：
   - 前端采用 `@xterm/xterm` + `@xterm/addon-fit` + `@xterm/addon-web-links` + 轻量 TypeScript/CSS（`bun build` 打包，`//go:embed` 进 Go 单二进制）。
   - 支持 **Focus 视图**（左侧 Fleet 列表 + 中央全屏 `xterm.js` + 右侧可折叠消息抽屉）与 **Grid Peek 视图**（借鉴 `mixpeek/amux`，十几个会话卡片网格平铺展示状态灯、最近 6 行预览与未读消息数，点击卡片秒切 Focus 终端）。

---

## 模块与产出物规划

| 模块 / 路径 | 职责说明 | 新增或复用 |
| :--- | :--- | :--- |
| `cmd/agenthub/main.go` | CLI 入口（`serve / open / new / ls / attach / kill / peek / peers / send / inbox / wait / hook / hook-config / mcp-stdio`） | 新增 |
| `internal/config/config.go` | 配置加载（`~/.config/agenthub/config.yaml`）、目录与权限约定、默认值 | 新增 |
| `internal/store/sqlite.go` | 纯 Go SQLite（`modernc.org/sqlite`，WAL 模式）、Schema 迁移、`sessions` / `messages` CRUD | 新增 |
| `internal/tmux/client.go` | 封装 `tmux -L agenthub -f /dev/null` 操作、ANSI 剥离与归一化哈希，带可测接口抽象 | 新增 |
| `internal/adapter/` | `AgentAdapter` 接口与内置适配器：`claude`、`agy`、`codex`、`opencode`、`shell`（含限流与草稿检测、`hook-config` 模板） | 新增 |
| `internal/session/manager.go` | 会话生命周期管理、`@agenthub_id` 重启对账、CAS 两级状态机、最近行预览缓存、内存 EventHub（支持 `WaitForStatus`） | 新增 |
| `internal/ptybridge/bridge.go` | `creack/pty` 桥接 `tmux attach` 与 WS、心跳超时、子进程确定性回收、有界背压 | 新增 |
| `internal/bus/bus.go` | 跨 Agent 消息路由、线程管理、读取即去重、`WaitForReply` 长轮询 | 新增 |
| `internal/bus/wake.go` | 四道护栏唤醒引擎、纯 ASCII 固定触发串、三重限流与熔断器 | 新增 |
| `internal/mcp/stdio.go` | `agenthub mcp-stdio` 桥接服务（stdio MCP ↔ UDS Daemon），注册 7 个核心工具 | 新增 |
| `internal/server/http.go` | HTTP REST、Nonce 换票与 Cookie 登录、全量 `Host`/`Origin` 校验、`/ws/events`、`/ws/terminal/{id}`、嵌入静态资源 | 新增 |
| `internal/server/uds.go` | UDS 本地服务（stale socket 探测与清理、`0700`/`0600` 权限）、本地免密 API | 新增 |
| `web/` | 浏览器控制台源码（TypeScript + CSS + `xterm.js`，含 Focus + Grid Peek 双视图）与 `bun` 构建配置 | 新增 |
| `skills/agenthub-peers/SKILL.md` | 通用多 Agent 协作 Skill，适配 Claude Code / agy / Codex / OpenCode | 新增 |

---

## 核心契约定义

### 1. 数据模型（SQLite，位于 `~/.local/state/agenthub/agenthub.db`）

- **`sessions` 表**：
  `id (PK)`, `name (UNIQUE)`, `agent_type`, `workdir`, `tmux_session`, `status`, `status_reason`, `unread_done`, `wake_policy`, `exit_code`, `last_hook_at`, `last_content_hash`, `last_preview`, `last_activity_at`, `created_at`, `updated_at`
- **`messages` 表**：
  `id (INTEGER PK AUTOINCREMENT)`, `thread_id`, `from_session_id`, `from_name`, `to_session_id`, `to_name`, `kind`, `body`, `status`, `delivery_method`, `hop_count`, `error`, `created_at`, `delivered_at`, `acked_at`
- **二期保留命名空间**：`archive_*`（痛点 2 统一归档与 FTS5）、`registry_*`（痛点 3 MCP/Skills 同步），配置目录预留 `~/.config/agenthub/registry/`。

### 2. HTTP / UDS API（核心端点）

- 认证：`POST /api/v1/auth/login`、`GET /auth/exchange?code=<nonce>`（30s 一次性，写 `HttpOnly; SameSite=Strict` Cookie 后 `302 /`）；UDS 内部 `POST /internal/v1/auth/nonce`
- 会话：`GET /api/v1/sessions`、`POST /api/v1/sessions`（白名单 `agent_type`）、`DELETE /api/v1/sessions/{id}`、`POST /api/v1/sessions/{id}/restart`、`PATCH /api/v1/sessions/{id}`、`GET /api/v1/sessions/{id}/peek?lines=40`、`GET /api/v1/sessions/{id}/wait?status=done,waiting_input&timeout=60`
- 实时通道：`GET /ws/terminal/{id}`（二进制帧 PTY I/O + 文本帧 resize）、`GET /ws/events`（状态变更/预览更新/消息/熔断事件，连上后前端自动全量 snapshot 同步）
- 消息总线：`GET /api/v1/messages`、`POST /api/v1/messages`、`POST /api/v1/messages/{id}/ack`、`GET /api/v1/messages/wait`、`POST /api/v1/bus/circuit/reset`
- Hook 接收（UDS）：`POST /internal/v1/hooks/{adapter}/{event}`

### 3. MCP 工具契约（`agenthub mcp-stdio` 与 CLI 一一对应）

| MCP 工具名 | 等价 CLI | 核心参数 | 返回 |
| :--- | :--- | :--- | :--- |
| `list_peers` | `agenthub peers` | `include_exited?` | 活跃会话列表（`id, name, agent_type, workdir, status, status_reason, unread_msgs`） |
| `send_message` | `agenthub send <to> <body>` | `to, body, thread_id?, wake?, session?` | `{message_id, thread_id, status, delivery_method}` |
| `read_inbox` | `agenthub inbox [--ack <id>]` | `unread_only?, limit?, ack?, session?` | 收件箱消息数组 |
| `ack_message` | `agenthub inbox --ack <id>` | `message_id, session?` | `{ok: true}` |
| `wait_for_reply` | `agenthub wait --thread <id>` | `thread_id, timeout_sec?, session?` | 匹配线程的新消息或超时状态 |
| `wait_for_status` | `agenthub wait --peer <name> --status <list>` | `peer, statuses[], timeout_sec?` | `{peer, status, status_reason, timed_out}` |
| `peek_peer` | `agenthub peek <name> [--lines 40]` | `peer, lines?` | `{peer, status, lines: string[]}` |

---

## 阶段性验收目标（细化命令已固化于 `2026-11-26-agenthub-plan.md`）

- **D1（隔离会话与重启对账）**：验证 `tmux -L agenthub -f /dev/null` 与 `@agenthub_id` 重启接管。
- **D2（Web 终端健壮性与 Grid Peek 双视图）**：验证 nonce 登录、`xterm.js` UTF-8/resize/资源回收、`agenthub attach` 同步与 Grid Peek 概览卡片。
- **D3（抗抖动状态检测、限流感知与通知）**：验证 Tier 1 + Tier 2 CAS、限流识别与防通知风暴。
- **D4（异构协作闭环与安全唤醒）**：验证 `mcp-stdio`/CLI、四道护栏唤醒、`wait_for_status` + `peek_peer` 闭环、三重熔断与 `agenthub-peers` Skill。
- **D5（安全与零副作用）**：验证 401/`Host`/`Origin`/nonce 单次生效、UDS 恢复/防双开、Hook 离线 200ms 静默退出 0。

---

## 约束、风险与引用经验

- **约束 / 风险**：
  1. **各家 TUI 差异**：输入框草稿与限流提示特征按真实终端输出校准，无法确认输入框为空时宁可降级 `notify_only` 也不冒进注入。
  2. **WSL2 浏览器通知权限**：`http://127.0.0.1` / `http://localhost` 属于 Secure Context，首次需用户在界面点击授权通知。
  3. **无 CGO 编译**：采用 `modernc.org/sqlite`，纯 Go 编译无 CGO 依赖。
- **评审与借鉴修订记录（2026-11-26）**：
  - 反证评审修订：补齐 `tmux -f /dev/null`、归一化文本哈希 + CAS、唤醒四道护栏、去除连接级 `register_identity`、废除 URL 长期 token 改用 30s 一次性 nonce + 全量 `Host`/`Origin` 校验。
  - 开源借鉴吸收（AoE / Claude Squad / `mixpeek/amux` / Herdr）：新增事件驱动 `wait_for_status` + 安全只读 `peek_peer`、Web 端 Grid Peek 概览卡片、限流感知（`rate_limited`）暂停自动唤醒、随库交付 `skills/agenthub-peers/SKILL.md`。
- **引用经验**：无（新项目，尚无 `docs/lessons/`）。
