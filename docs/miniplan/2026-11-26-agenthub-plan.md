# AgentHub Phase 1 实施计划（v2 超级会话架构）

日期：2026-11-26 | 规模：大型（计划阶段） | 状态：草稿（v2，待批准）
关联设计：`docs/miniplan/2026-11-26-agenthub-design.md`（v2 待确认）
Issue：无（GitHub 远端 `git@github.com:biuayi/multi-agents.git`，未启用 GitLab Issue 池）

## 目标与范围

- **目标**：按 v2 超级会话设计稿实现 `agenthub`（Go 模块 `github.com/biuayi/multi-agents`）一期单二进制交付物：超级会话管理入口（人工拉起/热挂载空闲会话 + Lead 自动派生下属会话）、5 项会话元信息展示（标题/Agent 工具/模型/思考强度/工作状态）、按超级会话严格隔离的底层静默消息总线、聚焦式 Web 控制台（Focus `xterm.js` + 群组 Grid Peek，无内部消息噪音）与 `skills/agenthub-peers/SKILL.md`。
- **做**：
  - 9 个按依赖推进的实施任务（T1–T9），测试先行（红 → 绿），在独立特性分支 `feat/agenthub-phase1` 上分阶段提交。
- **不做**：
  - Web UI 内部消息流抽屉与投递状态面板、跨超级会话通信、Phase 2A（异构历史归档/FTS）、Phase 2B（Skills/MCP 统一分发代理）、Streamable HTTP `/mcp`、SSE、Git worktree 自动管理与自动修改用户全局 Agent 配置；
  - 严禁未经允许自行 `git push` 或合并回 `main`。

## 方案与产出物

严格按照 [2026-11-26-agenthub-design.md](2026-11-26-agenthub-design.md)（v2）落地；前端任务（T8）开工前先读 `modern-web-guidance` 技能。

| 名称与位置 | 用途 / 变更说明 | 新增或复用 |
| :--- | :--- | :--- |
| `go.mod`, `go.sum`, `.gitignore`, `Makefile` | Go 1.26 模块 `github.com/biuayi/multi-agents`（`modernc.org/sqlite`、`creack/pty`、`gorilla/websocket`、`gopkg.in/yaml.v3`）与构建脚本 | 新增 |
| `internal/config/config.go` & `config_test.go` | 配置加载（`~/.config/agenthub/config.yaml`）、状态目录（`~/.local/state/agenthub/`）、默认 `max_workers` | 新增 |
| `internal/store/sqlite.go` & `sqlite_test.go` | 纯 Go SQLite（WAL）迁移与 `super_sessions` / `sessions`（含 `role`/`model`/`effort`/`title`/`super_session_id`）/ `messages`（按 `super_session_id` 索引）CRUD | 新增 |
| `internal/tmux/client.go`, `ansi.go` & `client_test.go` | `tmux -L agenthub -f /dev/null` 封装、`@agenthub_id`、ANSI 剥离与归一化可见文本哈希 | 新增 |
| `internal/adapter/`（`adapter.go`, `claude.go`, `agy.go`, `codex.go`, `opencode.go`, `shell.go`, `*_test.go`） | 5 类适配器：`model`/`effort` 启动参数映射、Tier 1 Hook 解析（`claude`/`agy`，含 `modelName` 同步）、Tier 2 权限/限流/草稿检测与 `hook-config` 模板 | 新增 |
| `internal/session/manager.go`, `events.go` & `manager_test.go` | 超级会话与子会话生命周期、热挂载/解绑、`lead` 自主派生配额控制、`@agenthub_id` 重启对账、CAS 两级状态机、预览缓存、EventHub 与 `WaitForStatus` | 新增 |
| `internal/bus/bus.go`, `wake.go` & `*_test.go` | 按 `super_session_id` 强隔离的静默消息总线、读取去重、`WaitForReply`、四道护栏唤醒引擎与按群隔离的三重限流熔断器 | 新增 |
| `internal/ptybridge/bridge.go` & `bridge_test.go` | `creack/pty` 桥接 `tmux attach` ↔ WS、心跳超时、子进程确定性回收与有界背压 | 新增 |
| `internal/server/http.go`, `auth.go`, `uds.go`, `embed.go` & `*_test.go` | UDS 本地服务（含总线与 `spawn/stop` 内部 API、stale 清理与防双开）；HTTP 超级会话/子会话 REST、全量 `Host`/`Origin`、30s nonce 换票、`/ws/events`（不含内部消息正文）、`/ws/terminal/{id}`、嵌入 `webdist` | 新增 |
| `internal/mcp/stdio.go` & `stdio_test.go` | 标准 JSON-RPC 2.0 `mcp-stdio`（经 UDS）注册 9 个群内协作工具（含主控 `spawn_worker` / `stop_worker`） | 新增 |
| `web/` → `internal/server/webdist/` | 浏览器控制台：超级会话树（每项清晰展示标题/工具/模型/思考强度/状态）+ 空闲会话池热挂载 + Focus `xterm.js` + 群组 Grid Peek + 静默通知（仅主控 `done` 与任意 `waiting_input`/`error`），无内部消息抽屉 | 新增 |
| `cmd/agenthub/main.go`, `cli.go` & `e2e_test.go` | 全套 CLI（含 `super / spawn / attach / peers / send / inbox / wait / peek / hook / hook-config / mcp-stdio / debug-messages`）与全链路 E2E 测试 | 新增 |
| `skills/agenthub-peers/SKILL.md` | 超级会话主控与 Worker 通用协作 Skill | 新增 |

## 验收标准

- **A1（单二进制构建与全量竞态测试）**：前端产物嵌入 Go 二进制且全量单测与竞态检测通过｜命令：`bun --cwd web run build && go build -o ./bin/agenthub ./cmd/agenthub && go test -race ./...`｜判据：退出码为 0，产出 `./bin/agenthub` 且全部包 PASS 无 data race。
- **A2（超级会话创建、热挂载、自主派生与 5 项元信息，追溯 D1）**：验证选 Agent/模型/思考强度/标题创建超级会话；验证独立空闲会话热挂载后即时加入该群总线；验证仅 `lead` 可调用 `spawn_worker` 且受 `max_workers` 配额拦截；验证 `agy`/`claude`/`codex` 启动参数准确映射 `model` 与 `effort`｜命令：`go test -v -race ./internal/adapter/... ./internal/session/... -run "TestSuperSession|TestAttachIdle|TestSpawnQuota|TestModelEffortArgs"`｜判据：全部 PASS。
- **A3（按超级会话隔离的静默消息总线与四道护栏唤醒，追溯 D2/D4）**：验证超级会话 A 与 B 的消息总线彻底隔离（`peers`/`send`/`peek`/`wait` 跨群均被拒）；验证 `mcp-stdio`（9 工具，含显式 `session` 并发不串号）与 CLI 双通道；验证 `shell`/退回 bash/`copy-mode`/10s 人工输入/草稿/限流下严格降级不注入；验证注入纯 ASCII 且三重熔断生效可重置｜命令：`go test -v -race ./internal/bus/... ./internal/mcp/...`｜判据：全部 PASS。
- **A4（隔离 `tmux`、重启对账与 PTY 零泄漏，追溯 D3）**：验证 `-L agenthub -f /dev/null` 与 `status off`；杀掉并重启 Daemon 后超级会话树与 `@agenthub_id` 完整恢复；验证 PTY Bridge UTF-8/resize 与断开 WS 后 2s 内子进程零泄漏｜命令：`go test -v -race ./internal/tmux/... ./internal/ptybridge/... ./internal/session/... -run "TestTmuxIsolation|TestReconcile|TestBridge"`｜判据：全部 PASS。
- **A5（抗抖动状态机与限流感知，追溯 D4）**：验证 `claude`/`agy` Hook 切态与 `modelName` 同步、状态栏刷新与 resize 不误报 `running`/通知风暴、`state_seq` CAS 防覆盖、命中限流进入 `waiting_input(rate_limited)`｜命令：`go test -v -race ./internal/adapter/... ./internal/session/... -run "TestStatus|TestRateLimit|TestCAS|TestCooldown"`｜判据：全部 PASS。
- **A6（安全边界、静默事件流与 Web 控制台完备，追溯 D2/D5）**：验证无 Cookie 返 `401`、非法 `Host`/`Origin` 被拒、30s nonce 单次生效与 `Referrer-Policy: no-referrer`、UDS stale 清理与防双开；验证 `/ws/events` 不泄露群内 `messages` 正文且嵌入前端含超级会话创建、5 项元信息展示、热挂载与 Focus/Grid 切换｜命令：`go test -v -race ./internal/server/...`｜判据：全部 PASS。
- **A7（Hook 离线零阻塞与 E2E 真机链路，追溯 D1–D5）**：验证 Daemon 离线时 `agenthub hook agy Stop` 200ms 内输出 `{}` 并退出 0；启动真实 `./bin/agenthub serve`（临时隔离目录与独立 tmux socket）跑通：创建超级会话 → 主控 `spawn` 子会话 → 挂载空闲会话 → 群内 `peers`/`send`/`inbox`/`wait --status`/`peek` → 跨群隔离校验 → `kill`｜命令：`go test -v -race ./cmd/agenthub/... -run TestE2E`｜判据：全部 PASS。

## 约束、风险与引用经验

- **约束 / 风险**：
  - 仅在 `go mod tidy` 与 `bun install` 阶段单步申请外网，后续编译与测试全部离线沙箱执行。
  - 所有真实 `tmux` 测试使用唯一临时 socket（`agenthub-test-<pid>-<rand>`）并在 `t.Cleanup` 清理，绝不污染正式环境。
  - 当前已在 `main` 分支，待用户批准后再切出 `feat/agenthub-phase1` 分支实施。
- **引用经验**：无（新仓库，尚无 `docs/lessons/`）。

## 实施清单

```mermaid
flowchart LR
    T1["T1 配置与SQLite(超级会话)"] --> T2["T2 Tmux与适配器(模型/强度)"]
    T2 --> T3["T3 超级会话树与CAS状态机"]
    T3 --> T4["T4 群隔离静默总线与唤醒"]
    T3 --> T5["T5 PTY Bridge"]
    T4 & T5 --> T6["T6 安全HTTP/WS与UDS"]
    T6 --> T7["T7 MCP stdio(9工具)"]
    T6 --> T8["T8 超级会话Web控制台"]
    T7 & T8 --> T9["T9 CLI/Skill/E2E"]
```

- [ ] **T1：切特性分支、配置加载与 SQLite WAL 存储（含 `super_sessions`）** — 切出 `feat/agenthub-phase1`，初始化 `go.mod` 并拉取依赖；实现 `internal/config/` 与 `internal/store/sqlite.go`（`super_sessions`/`sessions`/`messages` 迁移与按 `super_session_id` 索引）；验证：`go test -race ./internal/config/... ./internal/store/...`（追溯：A1, A2）
- [ ] **T2：隔离 `tmux` 客户端与 5 类适配器（含模型与思考强度映射）** — 实现 `internal/tmux/` 与 `internal/adapter/`（`claude`/`agy`/`codex`/`opencode`/`shell` 的 `model`/`effort` 启动参数映射、Tier 1 Hook 解析与 `modelName` 同步、Tier 2 权限/限流/草稿检测与 `hook-config`）；验证：`go test -race ./internal/tmux/... ./internal/adapter/...`（追溯：A2, A4, A5）
- [ ] **T3：超级会话编排、热挂载空闲会话与 CAS 两级状态机** — 实现 `internal/session/`（创建超级会话、人工拉起与热挂载空闲会话、主控 `spawn_worker` 权限与 `max_workers` 配额、`@agenthub_id` 重启对账、`state_seq` CAS、冷却与抑制窗、预览缓存、EventHub 与 `WaitForStatus`）；验证：`go test -race ./internal/session/...`（追溯：A2, A4, A5）
- [ ] **T4：按超级会话隔离的静默消息总线与四道护栏唤醒引擎** — 实现 `internal/bus/`（`super_session_id` 强隔离、动态按 DB 解析热挂载归属、读取去重、`WaitForReply`、四道护栏唤醒、按群隔离的三重限流熔断与重置）；验证：`go test -race ./internal/bus/...`（追溯：A3）
- [ ] **T5：PTY Bridge（`tmux attach` ↔ WebSocket）** — 实现 `internal/ptybridge/bridge.go`（`creack/pty` 桥接、WS Ping/Pong 30s 超时、子进程确定性回收、有界缓冲背压、人工输入计时与 resize 抑制联动）；验证：`go test -race ./internal/ptybridge/...`（追溯：A4）
- [ ] **T6：安全 HTTP/WS 服务与 UDS 本地服务** — 实现 `internal/server/`（UDS 内部总线/派生/Hook API、stale 探测清理与防双开；HTTP 超级会话/子会话/热挂载 REST、全量 `Host`/`Origin`、30s nonce 换票、静默 `/ws/events` 不透传内部消息正文、`/ws/terminal/{id}` 与 `embed`）；验证：`go test -race ./internal/server/...`（追溯：A6）
- [ ] **T7：`agenthub mcp-stdio` 桥接服务（9 个群内工具）** — 实现 `internal/mcp/stdio.go`（JSON-RPC 2.0 stdio ↔ UDS，注册 `spawn_worker` / `stop_worker` / `list_peers` / `send_message` / `read_inbox` / `ack_message` / `wait_for_reply` / `wait_for_status` / `peek_peer`，自动归属当前 `super_session_id`）；验证：`go test -race ./internal/mcp/...`（追溯：A3）
- [ ] **T8：内嵌超级会话 Web 控制台（无内部消息噪音）** — 先读 `modern-web-guidance` 技能；搭建 `web/` 实现登录页、左侧超级会话树（每节点展示标题/Agent 工具/模型/思考强度/状态）+ 新建超级会话/拉起子会话/热挂载空闲会话弹窗、中央 Focus `xterm.js` ↔ 群组 Grid Peek 切换、异常熔断横幅、零打扰桌面通知（仅主控 `done` 与任意 `waiting_input`/`error`）；`bun build` 产出至 `internal/server/webdist/` 嵌入二进制；验证：`bun --cwd web run build && go test -race ./internal/server/...`（追溯：A1, A6）
- [ ] **T9：完整 CLI、`agenthub-peers` Skill 与全链路 E2E 测试** — 实现 `cmd/agenthub/` 全套子命令（含 `super`/`spawn`/`debug-messages` 与 `hook` 离线 200ms 退出 0），编写 `skills/agenthub-peers/SKILL.md`（主控调度 + Worker 汇报规范），完成 `cmd/agenthub/e2e_test.go`；验证：`go build -o ./bin/agenthub ./cmd/agenthub && go test -race ./...`（追溯：A1, A7）

## 裁决与记录

（开工后按顺序追加，不删改旧行）

## 复盘

（Step 3 收尾时填写）
