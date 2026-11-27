# AgentHub Backend (`backend/`)

Go Daemon & CLI (`github.com/biuayi/multi-agents/backend`) planned per `docs/miniplan/2026-11-26-agenthub-design.md`.

## Planned Module Layout

```text
backend/
├── cmd/agenthub/            # CLI entrypoint (serve, open, new, ls, attach, kill, peek, peers, send, inbox, wait, hook, hook-config, mcp-stdio)
├── internal/
│   ├── config/              # ~/.config/agenthub/config.yaml loader & state dir permissions
│   ├── store/               # Pure Go SQLite (WAL) sessions/messages + reserved archive_* / registry_* namespaces
│   ├── tmux/                # Isolated tmux (-L agenthub -f /dev/null), @agenthub_id anchor, ANSI strip & normalized hash
│   ├── adapter/             # claude, agy, codex, opencode, shell adapters + rate-limit/draft detection
│   ├── session/             # Lifecycle, restart reconciliation, CAS 2-tier state machine, EventHub
│   ├── ptybridge/           # creack/pty <-> WS bridge with heartbeat, bounded backpressure & cleanup
│   ├── bus/                 # Cross-agent router, guarded wakeup engine (4 guardrails), triple circuit breaker
│   └── server/              # HTTP/WS (Host/Origin/Nonce Cookie), UDS IPC, //go:embed webdist
└── go.mod
```

Frontend build assets for single-binary embedding are emitted to `backend/internal/server/webdist/` via `npm run build:embed`.
