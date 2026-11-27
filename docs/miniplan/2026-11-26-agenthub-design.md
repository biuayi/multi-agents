# AgentHub — 以超级会话为入口的 WSL 异构多 Agent 控制平面设计（v2）

日期：2026-11-26 | 规模：大型（设计阶段） | 状态：待确认（v2 超级会话架构修订）
Issue：无（远端 `git@github.com:biuayi/multi-agents.git` 为 GitHub，非 GitLab Issue 池）

## 目标与范围

- **目标**：在 WSL2 环境下构建单二进制 Go 工具 `agenthub`（模块 `github.com/biuayi/multi-agents`），以 **超级会话（Super Session，类 Super-agent 的 Lead/Router 入口）** 为一级管理单元，提供常驻 Daemon + 浏览器 Web 控制台（`xterm.js` 聚焦视图 + 群组 Grid Peek 视图）+ 隔离 `tmux` 会话承载 + **按超级会话隔离的静默消息总线**（MCP stdio + CLI）。用户只需面向少量超级会话下达目标，即可手动拉起/挂载空闲子会话，或由超级会话里的 Agent 自动创建下属异构 Worker（Claude Code / Codex / OpenCode / agy / Shell）；控制台清晰展示每个会话的 **Agent 工具类型、模型、思考强度、当前工作状态、会话标题**，而群内跨 Agent 通信完全在底层静默完成，不打扰用户。
- **一期做（Phase 1）**：
  1. **超级会话模型（Super Session + Worker Pool）**：
     - 控制台可选择 AI Agent 工具、模型、思考强度、工作目录与标题创建**超级会话**（启动 Lead 主控终端并自动创建专属隔离消息总线）。
     - 支持**两种扩充下属会话方式**：(a) 用户在超级会话下手动拉起新空闲会话，或将已有的独立空闲会话热挂载进该超级会话；(b) 超级会话的主控 Agent 通过 `spawn_worker`（`agenthub spawn`）自主创建下属会话（受单群配额与白名单保护）。
     - 所有超级会话与下属会话在控制台统一展示 5 项核心元信息：**会话标题、Agent 工具类型、选用模型、思考强度、当前工作状态**（支持编辑标题及从 Hook 同步最新模型）。
  2. **按超级会话隔离的静默消息总线（Scoped Silent Bus）**：
     - 一个超级会话对应一组独立消息总线（`super_session_id` 隔离），不同超级会话的会话群互不可见、互不干扰。
     - 群内支持 MCP stdio + CLI 双通道协作原语：`list_peers` / `send_message` / `read_inbox` / `ack_message` / `wait_for_reply` / `wait_for_status` / `peek_peer`，以及面向主控的 `spawn_worker` / `stop_worker`。
     - **面向人类静默**：Web 控制台**不展示** Agent 内部消息流和投递状态，仅在触发防死循环熔断异常时于对应超级会话顶部给出一行可重置告警。
     - 保留四道护栏安全唤醒引擎（防 Shell RCE、防 `copy-mode` 冲突、防人工草稿劫持、零不可信正文注入）与三重限流熔断。
  3. **常驻 Daemon（`agenthub serve`）与彻底隔离的 `tmux` 承载**：
     - 使用 `tmux -L agenthub -f /dev/null` 隔离运行、`@agenthub_id` 重启对账、SQLite（WAL）持久化、认证 HTTP/WS 与 `0600` UDS 本地 IPC。
  4. **聚焦式浏览器 Web 控制台（内嵌于 Go 单二进制）**：
     - 左侧按**超级会话树**分组（每个节点清晰呈现标题 / Agent 工具 / 模型 / 思考强度 / 工作状态）+ 底部独立空闲会话池（可一键挂载到任意超级会话）。
     - 中央支持 **Focus 交互终端（`xterm.js`）↔ 当前超级会话 Grid Peek 卡片概览**一键切换。
     - 零打扰浏览器桌面通知：默认仅在**超级会话主控完成（`done`）**或**任意会话需要人工介入（`waiting_input` / `error`）**时通知。
  5. **两级混合状态检测（含限流感知）**：Tier 1 精准 Hook（一期精做 `claude` + `agy`）+ Tier 2 通用 `tmux` 归一化可见文本哈希与限流检测（覆盖 `codex`、`opencode`、`shell` 与未配 Hook 会话）。
  6. **即插即用协作 Skill**：随仓库交付 `skills/agenthub-peers/SKILL.md`，教会超级会话主控如何自动创建下属 Worker、分配任务、等待与汇总结果，以及 Worker 如何回报。
  7. **二期扩展预留**：保留 SQLite 表名前缀（`archive_*`、`registry_*`）与配置目录结构（`~/.config/agenthub/`），不做过早空接口抽象。
- **一期不做（明确排除）**：
  - Web UI 不做跨 Agent 消息聊天记录抽屉、消息状态监控面板或人工消息总线编辑器（仅保留本地排障 CLI `agenthub debug-messages`）。
  - 不做跨超级会话的全局跨群通信（保持严格隔离）。
  - 不做各家本地目录历史会话采集/FTS（Phase 2A）与全局 Skills/MCP 统一代理同步（Phase 2B）。
  - 不做 Streamable HTTP `/mcp`、SSE、`Stop` hook 自动续跑、Git worktree 自动管理、远程访问、自动侵入改写用户全局 Agent 配置。

---

## 整体架构

```mermaid
flowchart LR
    Browser["Windows 浏览器<br/>Web Console (超级会话树 + Focus xterm.js + Grid Peek)"]
    CLI["WSL 本地 CLI / Hooks / mcp-stdio"]

    subgraph Daemon["agenthub serve (Go 单二进制 Daemon)"]
        HTTP["HTTP / WS Server<br/>127.0.0.1:18420 (Host+Origin+Cookie)"]
        UDS["Unix Socket IPC<br/>~/.local/state/agenthub/daemon.sock (0700/0600)"]
        SuperMgr["SuperSession & Session Manager<br/>树状编排 / 热挂载 / Adapter / CAS 状态机"]
        PTY["PTY Bridge<br/>tmux attach <-> WS (Bounded+Heartbeat)"]
        Bus["Scoped Silent Bus + Guarded Wakeup<br/>按 super_session_id 隔离 / 熔断保护"]
        DB[("SQLite (WAL)<br/>super_sessions / sessions / messages")]
    end

    subgraph Tmux["隔离 tmux 服务 (-L agenthub -f /dev/null)"]
        subgraph SS1["超级会话 #1（独立总线）"]
            L1["Lead: agy (gemini-4, high)"]
            W1["Worker: claude (opus, max)"]
            W2["Worker: codex (o3, high)"]
        end
        subgraph Pool["独立空闲会话池"]
            S0["Idle: opencode"]
        end
    end

    Browser <-->|"WS /ws/terminal & /ws/events / REST"| HTTP
    CLI <-->|"HTTP over UDS"| UDS
    HTTP --> SuperMgr & PTY
    UDS --> SuperMgr & Bus
    SuperMgr <-->|"new/list/capture/kill"| Tmux
    PTY <-->|"creack/pty attach"| Tmux
    Bus -->|"guarded ASCII send-keys (scoped)"| Tmux
    SuperMgr & Bus <--> DB
    L1 & W1 & W2 -.->|"spawn / peers / send / inbox / wait / peek"| UDS
```

### 核心设计决策

1. **超级会话（Super Session）与热挂载机制**
   - **一级入口**：用户创建超级会话时指定 `title`、`agent_type`、`model`、`effort`、`workdir`，Daemon 同步创建 `super_sessions` 记录与主控会话（`role = lead`），并自动绑定独立消息总线空间（以 `super_session_id` 标识）。
   - **热挂载空闲会话（无需重启终端）**：每个运行中的 tmux pane 持有不可变环境变量 `AGENTHUB_SESSION_ID=<session_id>`。每次调用总线或协作工具时，Daemon **实时从 SQLite 查询该 `session_id` 当前所属的 `super_session_id`**。因此，用户在控制台将任意独立空闲会话一键挂载进某超级会话（或解绑/转移）时，立刻生效、零中断加入目标消息总线。
   - **主控自主派生（`spawn_worker`）**：默认仅 `role == "lead"` 会话允许调用 `spawn_worker` / `stop_worker`（防止 Worker 套娃无限派生），并受单超级会话上限 `max_workers`（默认 8）与注册 `agent_type` 白名单约束；新建 Worker 自动继承超级会话的 `super_session_id` 与默认 `workdir`（也可指定子目录），并立刻出现在控制台对应的超级会话树下。

2. **各家 Agent 的模型（`model`）与思考强度（`effort`）适配映射**
   创建会话时将统一的 `model` 与 `effort`（`default | low | medium | high | xhigh | max`）映射到各家真实 CLI 启动参数（已基于本机 CLI 核验），同时持久化在 `sessions` 表供控制台展示：

   | Agent 工具 | 启动模型参数 | 启动思考强度参数 | 运行期同步 |
   | :--- | :--- | :--- | :--- |
   | `agy` | `--model <model>` | `--effort <level>` | Hook payload `modelName` 自动回写同步 |
   | `claude` | `--model <model>` | `--effort <level>` | 控制台展示创建值，支持手动修正 |
   | `codex` | `--model <model>` | `-c model_reasoning_effort="<level>"` | 控制台展示创建值，支持手动修正 |
   | `opencode` | `-m <provider/model>`（兼容 `#variant`） | 拼接 `#<level>` 变体或透传配置 | 控制台展示创建值，支持手动修正 |
   | `shell` | 不适用（显示 `—`） | 不适用（显示 `—`） | — |

3. **按超级会话隔离的静默消息总线（Scoped Silent Bus）**
   - **强隔离**：所有总线操作（`list_peers`、`send_message`、`read_inbox`、`wait_for_reply`、`wait_for_status`、`peek_peer`）强制限定在调用方当前所属的 `super_session_id` 范围内；未挂载的 `standalone` 会话无权访问任何超级会话总线。
   - **UI 静默**：前端不渲染消息列表、不展示 Agent 互发内容与投递状态、不因内部消息弹出桌面通知；会话双方自行通过 `mcp-stdio` 或 CLI 完成收发、等待与确认。仅当某超级会话触发防死循环熔断器时，在该超级会话头部显示一条异常提示与 `[重置熔断]` 按钮。
   - **协作闭环**：同时提供 `send_message` / `read_inbox` / `wait_for_reply` 与借鉴 Herdr 的事件驱动 `wait_for_status` + 只读 `peek_peer`，即便异构 Worker 忘了调回复工具，主控仍可通过 `spawn_worker` → `wait_for_status(done)` → `peek_peer` 完成闭环。
   - **安全唤醒四道护栏 + 三重熔断**：
     1. 严禁唤醒 `shell`、退回 bash/zsh/sh/fish 的 pane、或 `rate_limited` 会话；
     2. 校验 `#{pane_in_mode} == 0`；
     3. 10s 内有人工键盘输入或适配器检测到输入框非空草稿时暂缓自动唤醒；
     4. 仅注入纯 ASCII 白名单 `[a-zA-Z0-9 _#.:-]` 固定触发指令（`Check agenthub inbox for message #<id> from <safe_peer_name>`），绝不拼接不可信正文；
     5. 禁止 `from == to`；按超级会话/单会话/会话对三重限流（每超级会话 20 次/分、单会话 10 次/分、会话对 3s 冷却、同 `thread_id` 最多 12 跳）。

4. **会话承载、两级状态机与本地安全边界（沿用反证评审加固结论）**
   - **隔离 `tmux`**：`tmux -L agenthub -f /dev/null`，设 `status off`、`history-limit 50000`、`set-clipboard on`、`window-size latest`、`remain-on-exit on`、`mouse on`；以 `@agenthub_id` 锚点保证 Daemon 重启无损接管运行中会话。
   - **PTY Bridge**：WS Ping/Pong 30s 超时、断连确定性回收子进程与 PTY fd、有界背压、前端 `term.write(new Uint8Array(buf))`。
   - **CAS 两级状态机**：Tier 1（`claude`/`agy` Hook，离线 200ms 静默退出 0）+ Tier 2（剥离 ANSI 归一化可见文本哈希 + 限流检测 + `state_seq` CAS + 3s Hook 冷却 / 2s resize 抑制）。
   - **本地安全**：`127.0.0.1:18420` 全量 `Host`/`Origin` 校验 + 30s 一次性 nonce 换 `HttpOnly; SameSite=Strict` Cookie（`Referrer-Policy: no-referrer`）+ `0700`/`0600` UDS 防双开与 stale 清理 + 白名单 `agent_type` 创建。
   - **统一 `/ws/events`**：仅推送面向人类展示的超级会话/子会话元信息、状态、预览摘要与熔断告警（不推送内部消息正文）。

---

## 模块与产出物规划

| 模块 / 路径 | 职责说明 | 新增或复用 |
| :--- | :--- | :--- |
| `cmd/agenthub/main.go` | CLI 入口（`serve / open / super / spawn / new / ls / attach / kill / peek / peers / send / inbox / wait / hook / hook-config / mcp-stdio / debug-messages`） | 新增 |
| `internal/config/config.go` | 配置加载（`~/.config/agenthub/config.yaml`）、目录权限与默认值（含 `max_workers`） | 新增 |
| `internal/store/sqlite.go` | 纯 Go SQLite（`modernc.org/sqlite`，WAL）、Schema 迁移、`super_sessions` / `sessions` / `messages` CRUD | 新增 |
| `internal/tmux/client.go` | 封装 `tmux -L agenthub -f /dev/null` 操作、`@agenthub_id`、ANSI 剥离与归一化哈希 | 新增 |
| `internal/adapter/` | `AgentAdapter` 与 5 类适配器：`claude`、`agy`、`codex`、`opencode`、`shell`（含 `model`/`effort` 参数构建、Tier 1 Hook 解析、Tier 2 权限/限流/草稿检测与 `hook-config`） | 新增 |
| `internal/session/manager.go` | 超级会话与子会话生命周期、热挂载/解绑、`@agenthub_id` 重启对账、CAS 两级状态机、预览缓存、EventHub 与 `WaitForStatus` | 新增 |
| `internal/ptybridge/bridge.go` | `creack/pty` 桥接 `tmux attach` ↔ WS、心跳超时、子进程确定性回收、有界背压 | 新增 |
| `internal/bus/bus.go` | 按 `super_session_id` 强隔离的静默消息总线、读取去重、`WaitForReply` | 新增 |
| `internal/bus/wake.go` | 四道护栏唤醒引擎、纯 ASCII 固定触发串、按超级会话隔离的三重限流与熔断器 | 新增 |
| `internal/mcp/stdio.go` | `agenthub mcp-stdio`（经 UDS）注册 9 个群内协作工具（含主控专用 `spawn_worker` / `stop_worker`） | 新增 |
| `internal/server/http.go` | HTTP REST（超级会话/子会话/热挂载）、Nonce 换票与 Cookie 登录、全量 `Host`/`Origin` 校验、`/ws/events`、`/ws/terminal/{id}`、嵌入前端 | 新增 |
| `internal/server/uds.go` | UDS 本地服务（stale 清理与防双开、`0700`/`0600` 权限）、本地总线/派生/Hook 内部 API | 新增 |
| `web/` | 浏览器控制台（超级会话树 + 5 项元信息徽标 + 空闲会话挂载 + Focus `xterm.js` + 群组 Grid Peek，无内部消息噪音） | 新增 |
| `skills/agenthub-peers/SKILL.md` | 超级会话主控与下属 Worker 通用协作 Skill（含 `spawn / peers / send / wait / peek / inbox` 规范） | 新增 |

---

## 核心契约定义

### 1. 数据模型（SQLite，位于 `~/.local/state/agenthub/agenthub.db`）

- **`super_sessions` 表**：
  `id (PK)`, `title`, `lead_session_id`, `workdir`, `max_workers`, `bus_circuit_open`, `bus_circuit_reason`, `created_at`, `updated_at`
- **`sessions` 表**：
  `id (PK)`, `super_session_id (NULLABLE, INDEX)`, `role (lead|worker|standalone)`, `name`, `title`, `agent_type`, `model`, `effort`, `workdir`, `tmux_session`, `status`, `status_reason`, `unread_done`, `wake_policy`, `exit_code`, `last_hook_at`, `last_content_hash`, `last_preview`, `last_activity_at`, `created_at`, `updated_at`（群内 `(super_session_id, name)` 唯一）
- **`messages` 表（底层静默总线）**：
  `id (INTEGER PK AUTOINCREMENT)`, `super_session_id (NOT NULL, INDEX)`, `thread_id`, `from_session_id`, `from_name`, `to_session_id`, `to_name`, `kind`, `body`, `status`, `delivery_method`, `hop_count`, `error`, `created_at`, `delivered_at`, `acked_at`
- **二期保留命名空间**：`archive_*`（痛点 2 统一归档与 FTS5）、`registry_*`（痛点 3 MCP/Skills 同步），配置目录预留 `~/.config/agenthub/registry/`。

### 2. HTTP / UDS API（核心端点）

- 认证：`POST /api/v1/auth/login`、`GET /auth/exchange?code=<nonce>`；UDS `POST /internal/v1/auth/nonce`
- 超级会话（HTTP + UDS）：
  - `GET /api/v1/super-sessions`（返回所有超级会话及其下属 Worker 树、各会话的 `title/agent_type/model/effort/status/status_reason/last_preview`，以及独立空闲会话池）
  - `POST /api/v1/super-sessions`（选 `agent_type`、`model`、`effort`、`workdir`、`title` 创建超级会话与主控终端）
  - `PATCH /api/v1/super-sessions/{id}`（改标题/配额）、`DELETE /api/v1/super-sessions/{id}`（关闭超级会话及可选清理下属）
  - `POST /api/v1/super-sessions/{id}/workers`（人工拉起新空闲子会话或挂载已有空闲会话 `attach_session_id`）
  - `POST /api/v1/super-sessions/{id}/circuit/reset`（重置该超级会话的底层总线熔断）
- 单会话（HTTP + UDS）：
  - `POST /api/v1/sessions`（在独立空闲池新建会话）、`PATCH /api/v1/sessions/{id}`（改标题/模型标签/思考强度标签/挂载或解绑 `super_session_id`/清 `unread_done`）、`POST /api/v1/sessions/{id}/restart`、`DELETE /api/v1/sessions/{id}`
- 实时通道：`GET /ws/terminal/{id}`、`GET /ws/events`（仅推会话树/元信息/状态/预览/熔断告警）
- 底层静默总线与自主派生（**仅走 UDS 本地通道**，不暴露给浏览器 UI 干扰用户）：
  - `POST /internal/v1/bus/spawn`、`POST /internal/v1/bus/stop`
  - `GET /internal/v1/bus/peers`、`POST /internal/v1/bus/send`、`GET /internal/v1/bus/inbox`、`POST /internal/v1/bus/ack`、`GET /internal/v1/bus/wait-reply`、`GET /internal/v1/bus/wait-status`、`GET /internal/v1/bus/peek`
  - `POST /internal/v1/hooks/{adapter}/{event}`

### 3. MCP 工具契约（`agenthub mcp-stdio` 与 CLI 一一对应，全部自动限定于当前 `super_session_id`）

| MCP 工具名 | 等价 CLI | 权限范围 | 核心参数 |
| :--- | :--- | :--- | :--- |
| `spawn_worker` | `agenthub spawn` | 仅 `lead` | `agent_type, title, model?, effort?, workdir?, name?, initial_prompt?, session?` |
| `stop_worker` | `agenthub kill <peer>` | 仅 `lead` | `peer, session?` |
| `list_peers` | `agenthub peers` | 同超级会话 | `include_exited?, session?` |
| `send_message` | `agenthub send <to> <body>` | 同超级会话 | `to, body, thread_id?, wake?, session?` |
| `read_inbox` | `agenthub inbox [--ack <id>]` | 同超级会话 | `unread_only?, limit?, ack?, session?` |
| `ack_message` | `agenthub inbox --ack <id>` | 同超级会话 | `message_id, session?` |
| `wait_for_reply` | `agenthub wait --thread <id>` | 同超级会话 | `thread_id, timeout_sec?, session?` |
| `wait_for_status` | `agenthub wait --peer <name> --status <list>` | 同超级会话 | `peer, statuses[], timeout_sec?, session?` |
| `peek_peer` | `agenthub peek <name> [--lines 40]` | 同超级会话 | `peer, lines?, session?` |

---

## 阶段性验收目标（细化命令见 `2026-11-26-agenthub-plan.md`）

- **D1（超级会话入口与 5 项元信息）**：可在控制台选 Agent/模型/思考强度/标题创建超级会话，支持人工拉起新子会话、热挂载独立空闲会话，以及由主控 Agent 自动 `spawn_worker`，界面准确呈现每个会话的标题、工具类型、模型、思考强度与工作状态。
- **D2（按超级会话隔离的静默消息总线）**：两个超级会话的消息总线严格隔离互不可见；群内 Lead ↔ Worker 可通过 MCP/CLI 完成 `spawn → send → wait_for_status/wait_for_reply → peek/inbox` 全链路协作；Web UI 保持静默不展示内部聊天流，仅在熔断异常时提示。
- **D3（隔离 `tmux`、重启对账与 PTY 健壮性）**：`tmux -L agenthub -f /dev/null` 与 `@agenthub_id` 重启恢复、WS `xterm.js` UTF-8/resize/资源无泄漏、Focus ↔ Grid Peek 视图切换。
- **D4（抗抖动状态检测、限流感知与安全唤醒）**：Tier 1/Tier 2 CAS 状态机、四道护栏防 Shell RCE/草稿劫持、三重熔断与零打扰桌面通知（仅主控 `done` 或任意 `waiting_input`/`error` 触发）。
- **D5（安全与零副作用）**：全量 `Host`/`Origin` + 30s nonce Cookie 鉴权、UDS 恢复/防双开、Hook 离线 200ms 静默退出 0、主控派生配额防失控。

---

## 约束、风险与引用经验

- **约束 / 风险**：
  1. **各家 CLI 参数演进**：`agy`/`claude`/`codex` 的 `--model`/`--effort` 已核实；`opencode` 交互态模型/变体参数以 `opencode --help` 实际版本为准，适配器支持可配置参数模板兜底。
  2. **热挂载的环境变量一致性**：pane 内 `$AGENTHUB_SESSION_ID` 恒定不变，Daemon 每次请求动态按 DB 解析 `super_session_id`，确保热挂载/解绑即时生效。
  3. **自主派生防失控**：强制仅 `lead` 可派生 + `max_workers` 上限 + `agent_type` 白名单，杜绝 Agent 死循环开几十个终端。
- **版本修订记录（2026-11-26）**：
  - v2 重大产品收敛：从扁平多会话 + 全局可见消息抽屉，升级为 **超级会话（Super Session）一级管理入口 + 人工/自主双轨拉起子会话 + 5 项元信息呈现（标题/工具/模型/思考强度/状态）+ 按超级会话隔离的底层静默消息总线**。
- **引用经验**：无（新项目，尚无 `docs/lessons/`）。
