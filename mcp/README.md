# AgentHub MCP (`mcp/`)

Dedicated top-level workspace for the AgentHub Model Context Protocol layer:

- `mcp/schemas/tools.json`: Canonical JSON Schema contracts for the 7 AgentHub peer tools (`list_peers`, `send_message`, `read_inbox`, `ack_message`, `wait_for_reply`, `wait_for_status`, `peek_peer`).
- `mcp/templates/`: Ready-to-copy client MCP registration templates for Claude Code, Codex, OpenCode, and agy.
- `mcp/server/`: Go stdio MCP bridge package linked via `go.work` into `agenthub mcp-stdio` to preserve single-binary distribution while keeping MCP cleanly isolated from core backend internals.
