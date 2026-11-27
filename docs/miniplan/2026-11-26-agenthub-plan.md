# AgentHub Phase 1 实施计划

日期：2026-11-26 | 规模：大型（计划阶段） | 状态：草稿（批准后改为：已批准（YYYY-MM-DD））
关联设计：`docs/miniplan/2026-11-26-agenthub-design.md`（已批准）
Issue：无（GitHub 远端 `https://github.com/biuayi/multi-agents`，未启用 GitLab Issue 池）

## 目标与范围

- **目标**：按已批准的设计稿完成 `agenthub`（Go 模块 `github.com/biuayi/multi-agents`）一期全部代码、嵌入 Web 控制台、测试套件、协作 Skill 与现行设计文档沉淀，交付可直接在 WSL2 运行的单二进制可执行文件。
- **做**：
  - 9 个按依赖推进的实施任务（T1–T9）：配置与 SQLite 存储 → 隔离 `tmux` 与 5 类适配器 → 会话管理与 CAS 两级状态机（含限流与事件中心）→ 跨 Agent 通信总线与四道护栏唤醒引擎 → PTY WebSocket Bridge → 安全 HTTP/WS 与 UDS 服务 → `mcp-stdio` 桥接（7 工具）→ 内嵌 Web 控制台（Focus `xterm.js` + Grid Peek 卡片 + 消息抽屉 + Web Notification）→ 完整 CLI、端到端集成测试与 `skills/agenthub-peers/SKILL.md`。
- **不做**：
  - Phase 2A（异构历史日志采集/FTS）与 Phase 2B（Skills/MCP 统一分发代理）；
  - Streamable HTTP `/mcp`、SSE、`Stop` hook 自动续跑、Git worktree 自动管理、远程访问与自动修改用户全局 Agent 配置；
  - 严禁自行 `git push` 或合并回 `main`（交付时保留在独立特性分支 `feat/agenthub-phase1`，由用户验收决定）。

## 方案与产出物

严格按照 [2026-11-26-agenthub-design.md](2026-11-26-agenthub-design.md) 落地。开发前在 `main` 上提交初始化基线，随后切出独立特性分支 `feat/agenthub-phase1` 按任务顺序测试先行（红 → 绿）推进；涉及浏览器前端（T8）开工前先读取 `modern-web-guidance` 技能遵循现代 Web 实践。

| 名称与位置 | 用途 / 变更说明 | 新增或复用 |
| :--- | :--- | :--- |
| `go.mod`, `go.sum`, `.gitignore`, `Makefile` | Go 1.26 模块 `github.com/biuayi/multi-agents`（依赖 `modernc.org/sqlite`、`creack/pty`、`gorilla/websocket`、`gopkg.in/yaml.v3`）与构建脚本 | 新增 |
| `internal/config/config.go` & `config_test.go` | 配置解析（`~/.config/agenthub/config.yaml`）、状态目录（`~/.local/state/agenthub/`）与默认值 | 新增 |
| `internal/store/sqlite.go` & `sqlite_test.go` | 纯 Go SQLite（WAL）迁移与 `sessions` / `messages` 原子存取 | 新增 |
| `internal/tmux/client.go`, `ansi.go` & `client_test.go` | `tmux -L agenthub -f /dev/null` 封装、`@agenthub_id` 读写、ANSI 剥离与归一化哈希 | 新增 |
| `internal/adapter/`（`adapter.go`, `claude.go`, `agy.go`, `codex.go`, `opencode.go`, `shell.go`, `*_test.go`） | 5 类适配器模板、Tier 1 Hook 解析（`claude`/`agy`）、Tier 2 权限/限流/草稿检测与 `hook-config` 模板 | 新增 |
| `internal/session/manager.go`, `events.go` & `manager_test.go` | 生命周期、`@agenthub_id` 重启对账、CAS 两级状态机、冷却/抑制窗、预览缓存、EventHub 与 `WaitForStatus` | 新增 |
| `internal/bus/bus.go`, `wake.go` & `*_test.go` | 消息路由、读取去重、`WaitForReply`、四道护栏唤醒引擎与三重限流熔断器 | 新增 |
| `internal/ptybridge/bridge.go` & `bridge_test.go` | `creack/pty` 桥接 `tmux attach` ↔ WS、心跳超时、子进程回收与有界背压 | 新增 |
| `internal/server/http.go`, `auth.go`, `uds.go`, `embed.go` & `*_test.go` | UDS（stale 清理与防双开）、HTTP 全量 `Host`/`Origin` 校验、30s nonce 换票、REST、`/ws/events`、`/ws/terminal/{id}`、嵌入 `webdist` | 新增 |
| `internal/mcp/stdio.go` & `stdio_test.go` | 标准 JSON-RPC 2.0 `mcp-stdio`（经 UDS）注册 7 个协作工具，无连接级身份串号 | 新增 |
| `web/`（`package.json`, `index.html`, `src/*`）→ `internal/server/webdist/` | `xterm.js` Focus 视图 + Grid Peek 卡片视图 + 消息抽屉 + 浏览器通知，由 `bun build` 产出并嵌入 Go 二进制 | 新增 |
| `cmd/agenthub/main.go`, `cli.go` & `e2e_test.go` | 全部 CLI 子命令（`serve/open/new/ls/attach/kill/peek/peers/send/inbox/wait/hook/hook-config/mcp-stdio`）与全链路 E2E 测试 | 新增 |
| `skills/agenthub-peers/SKILL.md` | 跨异构 Agent 通用协作 Skill 说明书 | 新增 |

## 验收标准

- **A1（单二进制构建与全量竞态测试）**：前端产物成功嵌入 Go 二进制且全量单测/竞态检测通过｜命令：`bun --cwd web run build && go build -o ./bin/agenthub ./cmd/agenthub && go test -race ./...`｜判据：退出码为 0，产出单一可执行文件 `./bin/agenthub` 且所有包测试通过无 data race。
- **A2（隔离 `tmux` 与重启对账，追溯 D1）**：确认专用 server 使用 `-f /dev/null` 与 `status off`，杀掉并重启 Daemon 后存活会话按 `@agenthub_id` 完整恢复且 `$AGENTHUB_SESSION_ID` 保持一致｜命令：`go test -v -race ./internal/tmux/... ./internal/session/... -run "TestTmuxIsolation|TestReconcileAfterRestart"`｜判据：所有子用例 PASS。
- **A3（PTY Bridge 健壮性与无子进程泄漏，追溯 D2）**：WS 双向 I/O、多字节 UTF-8 中文不乱码、resize 正常，断开 WS 后关联 `tmux attach` 子进程与 PTY fd 在 2s 内彻底回收｜命令：`go test -v -race ./internal/ptybridge/...`｜判据：全部 PASS 且泄漏检查为 0。
- **A4（抗抖动状态机与限流感知，追溯 D3）**：验证 `claude`/`agy` Hook 精准切态、状态栏定时刷新与 resize 重绘不误触发 `running` / 重复通知、`state_seq` CAS 阻止旧轮询覆盖 Hook、命中限流提示进入 `waiting_input(rate_limited)`｜命令：`go test -v -race ./internal/adapter/... ./internal/session/... -run "TestStatus|TestRateLimit|TestCAS|TestCooldown"`｜判据：全部 PASS。
- **A5（跨 Agent 通信、四道护栏唤醒与事件等待/窥屏闭环，追溯 D4）**：验证 `mcp-stdio`（7 工具，含显式 `session` 并发不串号）与 CLI 双通道；验证 `shell`/退回 bash/`copy-mode`/10s 人工输入/草稿/限流下严格降级 `notify_only` 不注入按键；验证注入文本纯 ASCII 无正文；验证 `wait_for_status` + `peek_peer` 闭环及三重限流熔断与重置｜命令：`go test -v -race ./internal/bus/... ./internal/mcp/...`｜判据：全部 PASS。
- **A6（安全边界与 UDS 健壮性，追溯 D5）**：验证无 Cookie 访问所有 HTTP/WS 返回 `401`、非法 `Host` 与 `Origin` 被拒、30s nonce 仅生效一次且响应含 `Referrer-Policy: no-referrer` 与 `Cache-Control: no-store`、UDS 残留自动清理且重复启动报错｜命令：`go test -v -race ./internal/server/...`｜判据：全部 PASS。
- **A7（Hook 离线零阻塞与 E2E 真机链路，追溯 D1–D5）**：验证 Daemon 离线时 `agenthub hook agy Stop` 200ms 内输出 `{}` 并退出 0；完整启动真实 `./bin/agenthub serve`（临时隔离目录与独立 tmux socket）跑通创建会话 → `peers` → `send` → `inbox` → `wait --status` → `peek` → `kill` 闭环｜命令：`go test -v -race ./cmd/agenthub/... -run TestE2E`｜判据：全部 PASS。
- **A8（Web 控制台静态嵌入与核心界面完备，追溯 D2/D3）**：验证内嵌首页、登录页、Focus/Grid 切换元素、`xterm.js` bundle 与 `/ws/events` snapshot 对齐在真实 HTTP 服务下正常返回｜命令：`go test -v -race ./internal/server/... -run TestWebAssetsAndAuthFlow`｜判据：PASS 且返回完整 JS/CSS 资源。

## 约束、风险与引用经验

- **约束 / 风险**：
  - 沙箱默认无外网，仅在 `go mod tidy` 和 `bun install` 拉取依赖时单步申请放行网络；后续所有 `go build`、`go test`、`bun build` 全部在沙箱内离线运行。
  - 测试中所有真实 `tmux` 用例必须使用唯一临时 socket（如 `agenthub-test-<pid>-<rand>`）并在 `t.Cleanup` 中 `kill-server`，绝不污染用户或开发机上的 `agenthub` 正式 socket。
  - 当前目录为全新空仓库，初始化 `main` 基线提交后立即切至 `feat/agenthub-phase1` 分支开发，避免直接污染 `main`。
- **引用经验**：无（新仓库，尚无 `docs/lessons/`）。

## 实施清单

```mermaid
flowchart LR
    T1["T1 配置与SQLite"] --> T2["T2 Tmux与适配器"]
    T2 --> T3["T3 会话与状态机"]
    T3 --> T4["T4 消息总线与唤醒"]
    T3 --> T5["T5 PTY Bridge"]
    T4 & T5 --> T6["T6 HTTP/WS与UDS"]
    T6 --> T7["T7 MCP stdio"]
    T6 --> T8["T8 Web控制台"]
    T7 & T8 --> T9["T9 CLI/Skill/E2E"]
```

- [ ] **T1：初始化基线、配置加载与 SQLite WAL 存储** — 提交 `main` 基线并切 `feat/agenthub-phase1` 分支；拉取 Go 依赖；实现 `internal/config/config.go` 与 `internal/store/sqlite.go`（`sessions`/`messages` 表及二期命名空间预留）；先写单测再实现；验证：`go test -race ./internal/config/... ./internal/store/...`（追溯：A1）
- [ ] **T2：隔离 `tmux` 客户端与 5 类 Agent 适配器** — 实现 `internal/tmux/`（`-L agenthub -f /dev/null`、`@agenthub_id`、ANSI 剥离与归一化文本哈希）与 `internal/adapter/`（`claude`/`agy`/`codex`/`opencode`/`shell` 模板、Tier 1 Hook 解析、Tier 2 权限/限流/草稿检测与 `hook-config` 输出）；验证：`go test -race ./internal/tmux/... ./internal/adapter/...`（追溯：A2, A4）
- [ ] **T3：会话生命周期管理、重启对账与 CAS 两级状态机** — 实现 `internal/session/`（生命周期、`@agenthub_id` 启动对账、`state_seq` CAS 防覆盖、3s Hook 冷却与 2s resize 抑制、`shell` 长耗时通知阈值、最近 8 行预览缓存、EventHub 与 `WaitForStatus`）；验证：`go test -race ./internal/session/...`（追溯：A2, A4）
- [ ] **T4：跨 Agent 消息总线与四道护栏唤醒引擎** — 实现 `internal/bus/`（`Send`/`ReadInbox` 自动去重/`Ack`/`WaitForReply`、禁止自发自醒、四道护栏禁 Shell/禁 copy-mode/10s 人工输入与草稿避让/纯 ASCII 白名单固定提示、三重限流与熔断重置）；验证：`go test -race ./internal/bus/...`（追溯：A5）
- [ ] **T5：PTY Bridge（`tmux attach` ↔ WebSocket）** — 实现 `internal/ptybridge/bridge.go`（`creack/pty` 桥接、WS Ping/Pong 30s 超时、子进程确定性回收、有界缓冲背压、输入计时与 resize 抑制联动）；验证：`go test -race ./internal/ptybridge/...`（追溯：A3）
- [ ] **T6：安全 HTTP/WS 服务与 UDS 本地服务** — 实现 `internal/server/`（UDS `0700`/`0600` 与 stale 探测清理、全量 `Host`/`Origin` 校验、30s 一次性 nonce 换票、`HttpOnly; SameSite=Strict` Cookie、`Referrer-Policy: no-referrer`、REST API、`/ws/events`、`/ws/terminal/{id}` 与 `embed` 占位）；验证：`go test -race ./internal/server/...`（追溯：A6, A8）
- [ ] **T7：`agenthub mcp-stdio` 桥接服务** — 实现 `internal/mcp/stdio.go`（标准 JSON-RPC 2.0 stdio 服务经 UDS 转发，暴露 `list_peers` / `send_message` / `read_inbox` / `ack_message` / `wait_for_reply` / `wait_for_status` / `peek_peer`，支持环境变量默认与显式 `session` 参数）；验证：`go test -race ./internal/mcp/...`（追溯：A5）
- [ ] **T8：内嵌浏览器 Web 控制台（Focus `xterm.js` + Grid Peek + 消息抽屉）** — 先读 `modern-web-guidance` 技能；搭建 `web/`（`@xterm/xterm` + `addon-fit` + `addon-web-links` + TypeScript/CSS），实现登录页、优先级排序侧栏、Focus 终端（`Uint8Array` 写入 + Scroll/Select 模式）、Grid Peek 概览卡片、可折叠消息抽屉与熔断条、`/ws/events` 重连快照对齐、浏览器桌面通知与快捷键；`bun build` 产出至 `internal/server/webdist/` 嵌入二进制；验证：`bun --cwd web run build && go test -race ./internal/server/...`（追溯：A1, A8）
- [ ] **T9：完整 CLI、`agenthub-peers` Skill 与全链路 E2E 测试** — 实现 `cmd/agenthub/` 全部 13 个子命令（含 `hook` 离线 200ms 静默退出 0、`open` 生成一次性 nonce 链接），编写 `skills/agenthub-peers/SKILL.md`，补齐真机 `cmd/agenthub/e2e_test.go`；验证：`go build -o ./bin/agenthub ./cmd/agenthub && go test -race ./...`（追溯：A1, A7）

## 裁决与记录

（开工后按顺序追加，不删改旧行）

## 复盘

（Step 3 收尾时填写）
